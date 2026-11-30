// Spec 043 §2: what you are changing — saved settings that are not deployed yet. Pure: no fetch, no KV.
import { LOAD_LABEL, normalizeLoad } from './cadence';
import type { Route } from './routes';
import type { AppSettings } from './settings';

export type PendingArea = 'Search load' | 'Roll call' | 'Notify' | 'Route' | 'Dataset' | 'Threshold';
export type PendingRow = { area: PendingArea; label: string; now: string; after: string };
/** Target id → kind label ('Slack', 'PagerDuty', …), from the Cribl targets when known. */
export type KindMap = Record<string, string>;
type Deployed = Partial<AppSettings> | { settings?: Partial<AppSettings> | null } | null | undefined;

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const NONE = '—';

/** The deployed settings: `deployments/search`'s `settings`, or a plain settings object. Null when not recorded. */
function deployedSettings(d: Deployed): Partial<AppSettings> | null {
  if (!isObj(d)) return null;
  const rec = d as Record<string, unknown>;
  if ('settings' in rec || 'objects' in rec) return isObj(rec.settings) ? (rec.settings as Partial<AppSettings>) : null;
  return d as Partial<AppSettings>;
}

/** A best-effort kind for a target id when Cribl's targets are not at hand. */
export function guessKind(id: string): string {
  const s = id.toLowerCase();
  if (s === 'system_notifications') return 'Cribl notifications';
  if (s === 'system_email' || s.includes('@')) return 'Email';
  if (s.includes('slack')) return 'Slack';
  if (s.includes('teams')) return 'Teams';
  if (/(^|_)pd($|_)|pager/.test(s)) return 'PagerDuty';
  if (s.includes('webhook')) return 'Webhook';
  return 'Target';
}
const kindOf = (id: string, kinds?: KindMap) => kinds?.[id] ?? guessKind(id);
const withKind = (id: string, kinds?: KindMap) => `${id} (${kindOf(id, kinds)})`;

const hh = (h: unknown) => `${String(typeof h === 'number' ? h : Number(h)).padStart(2, '0')}:00`;
const emails = (v: unknown) => (typeof v === 'string' ? v.split(',').map((x) => x.trim()).filter(Boolean) : []);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
const fmtVal = (v: unknown) => (v == null || v === '' ? NONE : typeof v === 'object' ? JSON.stringify(v) : String(v));
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const sortKeys = (o: unknown) => (isObj(o) ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]])) : o);

/** `criticality = high · team = noc`, from a route's `when`. */
export function whenText(when: unknown): string {
  if (!isObj(when)) return 'any alert';
  const parts = Object.keys(when).sort().flatMap((k) => {
    const v = when[k];
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) return [];
    if (k === 'maxCriticality') return [`criticality ≤ P${v}`];
    return [`${k} = ${Array.isArray(v) ? v.join(', ') : String(v)}`];
  });
  return parts.length ? parts.join(' · ') : 'any alert';
}
const routeText = (r: Partial<Route>, kinds?: KindMap) =>
  `${whenText(r.when)} → ${strs(r.targets).map((t) => withKind(t, kinds)).join(', ') || 'no target'}`;

/**
 * One row per saved setting that differs from what the last deploy recorded. `null` when nothing is recorded
 * (no `deployments/search`: installed before 043, or never deployed): pending changes are then not computed.
 * Areas the deployed record lacks (an older, partial record) are skipped rather than guessed.
 */
export function pendingChanges(deployed: Deployed, current: AppSettings, kinds?: KindMap): PendingRow[] | null {
  const d = deployedSettings(deployed);
  if (!d) return null;
  const c = current;
  const rows: PendingRow[] = [];

  // Search load (the deploy records it normalized: a missing one was 'standard').
  const dl = normalizeLoad(d.searchLoad), cl = normalizeLoad(c.searchLoad);
  if (dl !== cl) rows.push({ area: 'Search load', label: 'Search load', now: LOAD_LABEL[dl], after: LOAD_LABEL[cl] });

  // Roll call: time and time zone, then the all-clear option.
  if (isObj(d.rollCall) && isObj(c.rollCall)) {
    const a = d.rollCall, b = c.rollCall;
    if (a.hour !== b.hour || a.tz !== b.tz)
      rows.push({ area: 'Roll call', label: 'Roll call', now: `${hh(a.hour)} ${a.tz ?? ''}`.trim(), after: `${hh(b.hour)} ${b.tz ?? ''}`.trim() });
    if (!!a.allClear !== !!b.allClear)
      rows.push({ area: 'Roll call', label: 'Roll call when every sender reports', now: a.allClear ? 'sent' : 'not sent', after: b.allClear ? 'sent' : 'not sent' });
  }

  // Notify: targets and email recipients added/removed, reminders, quiet period, recoveries.
  if (isObj(d.notify) && isObj(c.notify)) {
    const dn = d.notify, cn = c.notify;
    const dt = strs(dn.targets), ct = strs(cn.targets);
    for (const t of ct) if (!dt.includes(t)) rows.push({ area: 'Notify', label: `Notify + ${t}`, now: NONE, after: `+ ${withKind(t, kinds)}` });
    for (const t of dt) if (!ct.includes(t)) rows.push({ area: 'Notify', label: `Notify − ${t}`, now: withKind(t, kinds), after: `− ${withKind(t, kinds)}` });
    const de = emails(dn.email), ce = emails(cn.email);
    for (const e of ce) if (!de.includes(e)) rows.push({ area: 'Notify', label: `Notify + ${e}`, now: NONE, after: `+ ${e} (Email)` });
    for (const e of de) if (!ce.includes(e)) rows.push({ area: 'Notify', label: `Notify − ${e}`, now: `${e} (Email)`, after: `− ${e} (Email)` });
    if ('remindH' in dn && (dn.remindH ?? 0) !== (cn.remindH ?? 0))
      rows.push({ area: 'Notify', label: 'Remind every', now: dn.remindH ? `${dn.remindH} h` : 'off', after: cn.remindH ? `${cn.remindH} h` : 'off' });
    // Spec 049: a deploy from before the quiet period has no quietM, which is the same as off.
    const dq = Number(dn.quietM) || 0, cq = Number(cn.quietM) || 0;
    if (dq !== cq) rows.push({ area: 'Notify', label: 'Quiet period', now: dq ? `${dq} min` : 'off', after: cq ? `${cq} min` : 'off' });
    if ('recovery' in dn && (dn.recovery !== false) !== (cn.recovery !== false))
      rows.push({ area: 'Notify', label: 'Recovery notifications', now: dn.recovery !== false ? 'sent' : 'not sent', after: cn.recovery !== false ? 'sent' : 'not sent' });

    // Routes, by id: added, removed, changed (which parts).
    const dr = (Array.isArray(dn.routes) ? dn.routes : []).filter(isObj) as Partial<Route>[];
    const cr = (Array.isArray(cn.routes) ? cn.routes : []).filter(isObj) as Partial<Route>[];
    const byId = (rs: Partial<Route>[]) => new Map(rs.map((r) => [String(r.id), r]));
    const dm = byId(dr), cm = byId(cr);
    for (const r of cr) {
      const id = String(r.id), old = dm.get(id);
      if (!old) { rows.push({ area: 'Route', label: `Route ${id}`, now: NONE, after: `added · ${routeText(r, kinds)}` }); continue; }
      const parts: string[] = [];
      if (!same([...strs(old.targets)].sort(), [...strs(r.targets)].sort())) parts.push('targets');
      if (!same(sortKeys(old.when), sortKeys(r.when))) parts.push('conditions');
      if (!!old.final !== !!r.final) parts.push('final');
      if ((old.severity ?? null) !== (r.severity ?? null)) parts.push('severity');
      if ((old.name ?? '') !== (r.name ?? '')) parts.push('name');
      if (parts.length) rows.push({ area: 'Route', label: `Route ${id}`, now: routeText(old, kinds), after: `changed (${parts.join(', ')}) · ${routeText(r, kinds)}` });
    }
    for (const r of dr) {
      const id = String(r.id);
      if (!cm.has(id)) rows.push({ area: 'Route', label: `Route ${id}`, now: routeText(r, kinds), after: 'removed' });
    }
  }

  // Dataset.
  if (typeof d.dataset === 'string' && d.dataset !== c.dataset)
    rows.push({ area: 'Dataset', label: 'Dataset', now: d.dataset, after: c.dataset });

  // Every learning.* threshold is inlined into the KQL (kql.ts), by name.
  if (isObj(d.learning) && isObj(c.learning)) {
    const dlr = d.learning as Record<string, unknown>, clr = c.learning as Record<string, unknown>;
    for (const k of Object.keys(clr)) {
      if (!(k in dlr)) continue;
      if (!same(dlr[k], clr[k])) rows.push({ area: 'Threshold', label: `learning.${k}`, now: fmtVal(dlr[k]), after: fmtVal(clr[k]) });
    }
  }
  return rows;
}

/** The short text for the Alerts line: `Search load Every 5 minutes (experimental) → Every 15 minutes`, `route r2 added`, `Notify + pulse_slack`. */
export function pendingPhrase(r: PendingRow): string {
  if (r.area === 'Route') {
    const verb = r.after.startsWith('added') ? 'added' : r.after === 'removed' ? 'removed' : (/^changed \([^)]*\)/.exec(r.after)?.[0] ?? 'changed');
    return `${r.label.replace(/^Route/, 'route')} ${verb}`;
  }
  if (r.area === 'Notify' && /^Notify [+−]/.test(r.label)) return r.label;
  return `${r.label} ${r.now} → ${r.after}`;
}

/** `<k> changes not deployed yet: a, b, c, +N more` (the first three, then the count of the rest). */
export function pendingLine(rows: PendingRow[]): string {
  const k = rows.length;
  return `${k} ${k === 1 ? 'change' : 'changes'} not deployed yet: ${pendingList(rows)}`;
}
/** `a, b, c, +N more`: the first three phrases, then the count of the rest. */
export function pendingList(rows: PendingRow[]): string {
  const more = rows.length > 3 ? `, +${rows.length - 3} more` : '';
  return rows.slice(0, 3).map(pendingPhrase).join(', ') + more;
}
