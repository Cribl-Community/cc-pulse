// Drift between what this Pulse version would write and what is in Cribl (spec 043 §3). Pure.

export type ObjKind = 'saved' | 'notification' | 'lookup';
export type DriftStatus = 'same' | 'upgrade' | 'edited' | 'edited+upgrade' | 'new' | 'off' | 'missing' | 'unknown';

export interface ManifestObject { kind: ObjKind; id: string; hash: string }
/** The `deployments/search` record (only the part drift needs). */
export interface SearchManifest { objects: ManifestObject[]; [k: string]: unknown }

export interface DriftObject { kind: ObjKind; id: string; body: unknown; off?: boolean }
export interface DriftField { name: string; now: string; after: string }
export interface DriftRow { kind: ObjKind; id: string; status: DriftStatus; fields: DriftField[] }

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === 'object' ? (v as Rec) : {});
const normQuery = (q: unknown): string | undefined =>
  typeof q === 'string' ? q.split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').replace(/\s+$/, '') : undefined;

/** The compared fields of an object, flat and named; undefined values are left out. */
function compared(kind: ObjKind, body: unknown): Record<string, unknown> {
  let out: Record<string, unknown>;
  if (kind === 'lookup') out = { csv: typeof body === 'string' ? body : undefined };
  else if (kind === 'saved') {
    const b = rec(body), s = rec(b.schedule);
    out = {
      query: normQuery(b.query), 'schedule.cronSchedule': s.cronSchedule, 'schedule.enabled': s.enabled, 'schedule.tz': s.tz,
      earliest: b.earliest, latest: b.latest, description: b.description,
    };
  } else {
    const b = rec(body);
    out = { targets: b.targets, condition: b.condition, disabled: b.disabled, message: rec(b.conf).message ?? b.message };
  }
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Rec;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

/** FNV-1a 64 of the canonical JSON of the compared fields, as 16 hex digits. */
export function hashOf(kind: ObjKind, body: unknown): string {
  const s = canon(compared(kind, body));
  const bytes = new TextEncoder().encode(s);
  let h = 0xcbf29ce484222325n;
  for (const b of bytes) { h ^= BigInt(b); h = (h * 0x100000001b3n) & 0xffffffffffffffffn; }
  return h.toString(16).padStart(16, '0');
}

const show = (v: unknown): string => (v === undefined ? '' : typeof v === 'string' ? v : canon(v));
const isEnabled = (kind: ObjKind, body: unknown): boolean => {
  if (kind === 'saved') return rec(rec(body).schedule).enabled === true;
  if (kind === 'notification') return rec(body).disabled !== true;
  return false;
};

function fieldsDiff(kind: ObjKind, now: unknown, after: unknown, hasNow = true): DriftField[] {
  const a = hasNow ? compared(kind, now) : {}, b = compared(kind, after);
  const out: DriftField[] = [];
  for (const name of [...new Set([...Object.keys(a), ...Object.keys(b)])]) {
    if (canon(a[name]) !== canon(b[name])) out.push({ name, now: show(a[name]), after: show(b[name]) });
  }
  return out;
}

export function classify(desired: DriftObject[], installed: DriftObject[], manifest: SearchManifest | null): DriftRow[] {
  const key = (k: string, id: string) => `${k}\u0000${id}`;
  const dm = new Map(desired.map((o) => [key(o.kind, o.id), o]));
  const im = new Map(installed.map((o) => [key(o.kind, o.id), o]));
  const mm = new Map((manifest?.objects ?? []).map((o) => [key(o.kind, o.id), o.hash]));
  const keys = [...new Set([...dm.keys(), ...mm.keys()])];
  const rows: DriftRow[] = [];
  for (const k of keys) {
    const d = dm.get(k), i = im.get(k), mh = mm.get(k);
    const who: { kind: ObjKind; id: string } = d ?? i ?? manifest!.objects.find((o) => key(o.kind, o.id) === k)!;
    const { kind, id } = who;
    const row = (status: DriftStatus, fields: DriftField[] = []) => rows.push({ kind, id, status, fields });
    if (!i) {
      if (mh !== undefined) row('missing', d ? fieldsDiff(kind, null, d.body, false) : []);
      else if (d && !d.off) row('new', fieldsDiff(kind, null, d.body, false));
      else row('same');
      continue;
    }
    if (d?.off) {
      if (isEnabled(kind, i.body)) row('off', [{ name: 'schedule.enabled', now: 'on', after: 'off' }]);
      else row('same');
      continue;
    }
    if (!d) continue;
    const hi = hashOf(kind, i.body), hd = hashOf(kind, d.body);
    if (hi === hd) { row('same'); continue; }
    const fields = fieldsDiff(kind, i.body, d.body);
    if (!manifest || mh === undefined) { row('unknown', fields); continue; }
    const edited = hi !== mh, upgraded = hd !== mh;
    row(edited && upgraded ? 'edited+upgrade' : edited ? 'edited' : 'upgrade', fields);
  }
  return rows;
}

export interface DiffLine { op: ' ' | '+' | '-'; line: string }

/** LCS line diff of two texts. */
export function lineDiff(a: string, b: string): DiffLine[] {
  const x = a === '' ? [] : a.split('\n'), y = b === '' ? [] : b.split('\n');
  const n = x.length, m = y.length;
  const t: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = x[i] === y[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) { out.push({ op: ' ', line: x[i] }); i++; j++; }
    else if (t[i + 1][j] >= t[i][j + 1]) out.push({ op: '-', line: x[i++] });
    else out.push({ op: '+', line: y[j++] });
  }
  while (i < n) out.push({ op: '-', line: x[i++] });
  while (j < m) out.push({ op: '+', line: y[j++] });
  return out;
}
