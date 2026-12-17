/* Spec 082 D6/D10: the app KV `known/*` store, read and written in parts with a re-read merge.
 *  - known/sources/<group>: one KnownSources value per group (sourcesByGroup); loading merges them all.
 *  - known/senders/<group>/<hex(input)>/<n>: the parts of one KnownSenders (packKnownSenders), part 0 last.
 * Every write re-reads the current value right before each PUT and merges add-only (T0-2: last write wins,
 * no ETag), so two users merge instead of overwriting. A failed re-read (anything but a missing key) aborts
 * the write before its PUT. Only keys under `known/` are ever written. api.ts reads window at import time,
 * so it is imported lazily. */
import {
  knownSendersKey, knownSourcesKey, packKnownSenders, sourcesByGroup, unpackKnownSenders,
  type KnownSenders, type KnownSource, type KnownSources,
} from './novelty';
import { removeSenders, removeSources, type UndoRemoval } from './noveltyLoad';

export type KnownStoreDeps = {
  /** The value at `key`, `null` when the key is missing. Throws on any other failure. */
  get: (key: string) => Promise<unknown>;
  put: (key: string, value: unknown) => Promise<void>;
  /** Keys under a prefix. Throws on failure. */
  keys: (prefix: string) => Promise<string[]>;
};

const SOURCES_PREFIX = 'known/sources/';
/** Re-packs allowed when re-reads keep finding new names; after that the write goes ahead with what it has. */
const MAX_RESTARTS = 5;

/** A strict app KV read: `null` only when the key is missing (404). Any other failure (an HTTP error, a network
 *  error) is recorded and thrown, so a write never mistakes a failed re-read for "absent" and overwrites. */
async function strictGet(key: string): Promise<unknown> {
  const [api, host, errs] = await Promise.all([import('./api'), import('./host'), import('./clientErrors')]);
  const path = `/kvstore/${key}`;
  const res = await fetch(`${host.apiBase()}${path}`).catch((e: unknown) => {
    errs.recordApiError('GET', path, 0, `KV GET kvstore/${key} failed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300));
    throw e;
  });
  if (res.status === 404) return null;
  const text = await res.text();
  if (!res.ok) {
    errs.recordApiError('GET', path, res.status, `KV GET kvstore/${key} failed (${res.status}): ${text.slice(0, 300)}`);
    throw new api.ApiError(res.status, path, `KV read failed (${res.status})`, 'GET', text);
  }
  return api.kvParse(text) ?? null;
}

async function resolveDeps(deps?: Partial<KnownStoreDeps>): Promise<KnownStoreDeps> {
  if (deps?.get && deps.put && deps.keys) return deps as KnownStoreDeps;
  const api = await import('./api');
  return {
    get: strictGet,
    put: (k, v) => api.kvPut(k, v),
    keys: (p) => api.kvKeys(p),
    ...deps,
  };
}

function guardedPut(d: KnownStoreDeps) {
  return (key: string, value: unknown) => {
    if (!key.startsWith('known/')) throw new Error(`knownStore writes only known/* keys, not ${key}`);
    return d.put(key, value);
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isSources = (v: unknown): v is KnownSources => isObj(v) && Array.isArray(v.items);

/* ---------- merging (add-only) ---------- */

const ik = (i: { group: string; input: string }) => `${i.group}\u0000${i.input}`;

export function mergeSources(a: KnownSources | undefined, b: KnownSources | undefined): KnownSources | undefined {
  if (!a) return b && { ...b, items: b.items.map((i) => ({ ...i })) };
  if (!b) return { ...a, items: a.items.map((i) => ({ ...i })) };
  const by = new Map<string, KnownSource>();
  for (const it of [...a.items, ...b.items]) {
    const k = ik(it);
    const prev = by.get(k);
    if (!prev) { by.set(k, { ...it }); continue; }
    const next: KnownSource = { ...prev, knownAtS: Math.min(prev.knownAtS, it.knownAtS) };
    if (prev.ackedAtS === undefined && it.ackedAtS !== undefined) {
      next.ackedAtS = it.ackedAtS;
      if (it.ackedBy !== undefined) next.ackedBy = it.ackedBy;
    }
    by.set(k, next);
  }
  return { v: 1, seededAtS: Math.min(a.seededAtS, b.seededAtS), items: [...by.values()] };
}

export function mergeSenders(a: KnownSenders | undefined, b: KnownSenders | undefined): KnownSenders | undefined {
  if (!a) return b && { ...b, names: [...new Set(b.names)].sort() };
  if (!b) return { ...a, names: [...new Set(a.names)].sort() };
  const out: KnownSenders = {
    ...a,
    v: 1,
    names: [...new Set([...a.names, ...b.names])].sort(),
    seededAtS: Math.min(a.seededAtS, b.seededAtS),
    keySpec: a.keySpec || b.keySpec,
  };
  if (a.off || b.off) out.off = true; else delete out.off;
  return out;
}

const sameSenders = (a: KnownSenders, b: KnownSenders) =>
  a.names.length === b.names.length && a.names.every((n, i) => n === b.names[i]) && !!a.off === !!b.off
  && a.seededAtS === b.seededAtS && a.keySpec === b.keySpec;

/* ---------- reading ---------- */

/** Loading: the record through unpackKnownSenders; a record with a missing part is absent. */
async function readSendersStrict(base: string, d: KnownStoreDeps): Promise<KnownSenders | undefined> {
  const p0 = await d.get(`${base}/0`);
  if (!isObj(p0)) return undefined;
  const count = typeof p0.parts === 'number' && p0.parts >= 1 ? Math.floor(p0.parts) : 1;
  const parts: unknown[] = [p0];
  for (let i = 1; i < count; i++) parts.push(await d.get(`${base}/${i}`));
  return unpackKnownSenders(parts);
}

/** Writing: every readable part is merged. A part 0 that exists with a later part missing is never treated
 *  as "no record" (that would overwrite it); its readable names are kept. Read failures throw. */
async function readSendersForWrite(base: string, d: KnownStoreDeps): Promise<KnownSenders | undefined> {
  const p0 = await d.get(`${base}/0`);
  if (!isObj(p0)) return undefined;
  const count = typeof p0.parts === 'number' && p0.parts >= 1 ? Math.floor(p0.parts) : 1;
  let names: string[] = Array.isArray(p0.names) ? p0.names.filter((n): n is string => typeof n === 'string') : [];
  for (let i = 1; i < count; i++) {
    const p = await d.get(`${base}/${i}`);
    if (isObj(p) && Array.isArray(p.names)) names = names.concat(p.names.filter((n): n is string => typeof n === 'string'));
  }
  const rec: KnownSenders = {
    v: 1,
    names: [...new Set(names)].sort(),
    seededAtS: typeof p0.seededAtS === 'number' ? p0.seededAtS : Number.MAX_SAFE_INTEGER,
    keySpec: typeof p0.keySpec === 'string' ? p0.keySpec : '',
  };
  if (p0.off === true) rec.off = true;
  return rec;
}

async function readAllSources(d: KnownStoreDeps): Promise<KnownSources | undefined> {
  const keys = (await d.keys(SOURCES_PREFIX)).filter((k) => k.startsWith(SOURCES_PREFIX)).sort();
  let out: KnownSources | undefined;
  for (const k of keys) {
    const v = await d.get(k);
    if (isSources(v)) out = mergeSources(out, v);
  }
  return out;
}

export type KnownState = { sources: KnownSources | undefined; senders: Record<string, KnownSenders> };

/** Every known/sources/<group> merged into one KnownSources (undefined when there is none yet), plus the
 *  known/senders record of each needed source, keyed by knownSendersKey. Read failures throw.
 *  `needed` may repeat a source (one entry per entity row): each source's record is read once, found or not
 *  (on upgrade no record exists, and a fleet of 10,000 senders must not cost 10,000 GETs).
 *  `opts.sources: false` skips the known/sources read (sources is then undefined). */
export async function loadKnown(
  needed: readonly { group: string; input: string }[], deps?: Partial<KnownStoreDeps>, opts?: { sources?: boolean },
): Promise<KnownState> {
  const d = await resolveDeps(deps);
  const sources = opts?.sources === false ? undefined : await readAllSources(d);
  const senders: Record<string, KnownSenders> = {};
  const seen = new Set<string>();
  for (const n of needed) {
    const base = knownSendersKey(n.group, n.input);
    if (seen.has(base)) continue;
    seen.add(base);
    const rec = await readSendersStrict(base, d);
    if (rec) senders[base] = rec;
  }
  return { sources, senders };
}

/* ---------- writing ---------- */

/** Writes one sender record add-only: right before every PUT the whole record is re-read and merged; when that
 *  adds anything, the record is re-packed and the parts are written again. Parts 1… first, part 0 last.
 *  Returns the record as written. A re-read that fails throws before its PUT. */
export async function saveKnownSenders(
  group: string, input: string, rec: KnownSenders, deps?: Partial<KnownStoreDeps>,
): Promise<KnownSenders> {
  const d = await resolveDeps(deps);
  const put = guardedPut(d);
  const base = knownSendersKey(group, input);
  let merged = mergeSenders(rec, undefined) as KnownSenders;
  let restarts = 0;
  restart: for (;;) {
    const parts = packKnownSenders(merged);
    const order = [...parts.keys()].slice(1).concat(0);
    for (const i of order) {
      const cur = await readSendersForWrite(base, d);
      const next = mergeSenders(merged, cur) as KnownSenders;
      if (!sameSenders(next, merged) && restarts < MAX_RESTARTS) {
        merged = next;
        restarts++;
        continue restart;
      }
      // Past the restart limit the parts packed so far are written as they are, so the write completes.
      await put(`${base}/${i}`, parts[i]);
    }
    return merged;
  }
}

/** Writes known/sources one key per group (sourcesByGroup), each merged add-only with a re-read right before
 *  its PUT. Every group is read first, so a failed read writes nothing. Returns the merged values by key. */
export async function saveKnownSources(
  next: KnownSources, deps?: Partial<KnownStoreDeps>,
): Promise<Record<string, KnownSources>> {
  const d = await resolveDeps(deps);
  const put = guardedPut(d);
  const byKey = sourcesByGroup(next);
  for (const k of Object.keys(byKey)) await d.get(k); // a failure here aborts before any PUT
  const out: Record<string, KnownSources> = {};
  for (const [k, val] of Object.entries(byKey)) {
    const raw = await d.get(k);
    const merged = mergeSources(isSources(raw) ? raw : undefined, val) as KnownSources;
    await put(k, merged);
    out[k] = merged;
  }
  return out;
}

/** Undo of one acknowledge (D10, T0-2): never writes back a value held in memory. Each key is re-read right before
 *  its PUT and only this acknowledge's items are taken out of what is there now, so sources and names added since
 *  (another user, the final Deploy, a key applied) stay. Sources first (the source is new again), then the sender
 *  records. Every sources key is read first, so a failed read writes nothing; a re-read that fails throws before
 *  its PUT. A key with nothing of this acknowledge left in it is not written. */
export async function saveUndo(r: UndoRemoval, deps?: Partial<KnownStoreDeps>): Promise<void> {
  const d = await resolveDeps(deps);
  const put = guardedPut(d);
  const groups = [...new Set(r.sources.map((s) => s.group))];
  for (const g of groups) await d.get(knownSourcesKey(g));
  for (const g of groups) {
    const k = knownSourcesKey(g);
    const raw = await d.get(k);
    if (!isSources(raw)) continue;
    const next = removeSources(raw, r);
    if (JSON.stringify(next.items) === JSON.stringify(raw.items)) continue;
    await put(k, next);
  }
  for (const e of Object.values(r.senders)) {
    const base = knownSendersKey(e.group, e.input);
    let restarts = 0;
    restart: for (;;) {
      const cur = await readSendersForWrite(base, d);
      if (!cur) break;
      const next = removeSenders(cur, e);
      if (sameSenders(next, cur)) break;
      const parts = packKnownSenders(next);
      const order = [...parts.keys()].slice(1).concat(0);
      for (const i of order) {
        const again = await readSendersForWrite(base, d);
        if (again && !sameSenders(removeSenders(again, e), next) && restarts < MAX_RESTARTS) { restarts++; continue restart; }
        await put(`${base}/${i}`, parts[i]);
      }
      break;
    }
  }
}

/** Writes a sources record and sender records (seeding, acknowledging): senders first, sources last, so a
 *  known source never points at a sender record that was not written. */
export async function saveKnown(
  state: { sources: KnownSources; senders: Record<string, { group: string; input: string; rec: KnownSenders }> },
  deps?: Partial<KnownStoreDeps>,
): Promise<void> {
  const d = await resolveDeps(deps);
  for (const s of Object.values(state.senders)) await saveKnownSenders(s.group, s.input, s.rec, d);
  await saveKnownSources(state.sources, d);
}
