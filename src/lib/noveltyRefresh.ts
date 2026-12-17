/* Spec 082 D7/D9: one read of the novelty state (configured sources, key changes, the known/* sets), with the D7
 * seed and rename absorption written on the way. useNovelty runs it on every refresh of the entities and whenever
 * Pulse itself writes known/* (knownChanged), so a source added to config, a key change, an absorbed rename or another
 * user's acknowledgement shows within one refresh. The stores are imported lazily (api.ts reads window at import). */
import { knownSendersKey, sourceKeyOf, type ConfiguredSource } from './novelty';
import { planLoad, withDeployGrace, type Ent, type Known, type Write } from './noveltyLoad';

/** changed: the grace map for findNew, keyed by knownSendersKey (key changes and the final Deploy's sources). */
export type NoveltyState = { known: Known; configured: ConfiguredSource[]; changed: Record<string, number> };

/** The reads and the one write a refresh makes. Tests pass stubs. */
export type RefreshDeps = {
  /** Config listing, cached per group for CONFIG_TTL_S by configSources. */
  configured: (groups: readonly string[]) => Promise<ConfiguredSource[]>;
  /** keychanges/<group>: input -> { atS }. */
  keyChanges: (group: string) => Promise<Record<string, { input: string; atS: number }>>;
  /** Called with one entry per source. `opts.sources: false`: only the sender records are needed. */
  load: (needed: readonly { group: string; input: string }[], opts?: { sources?: boolean }) => Promise<Known>;
  save: (state: { sources: NonNullable<Known['sources']>; senders: Write['senders'] }) => Promise<void>;
};

async function defaultDeps(): Promise<RefreshDeps> {
  const [cfg, store, kc] = await Promise.all([import('./configSources'), import('./knownStore'), import('./keyChange')]);
  return {
    configured: (g) => cfg.loadConfigured(g),
    keyChanges: (g) => kc.loadKeyChanges(g),
    load: (n, o) => store.loadKnown(n, undefined, o),
    save: (s) => store.saveKnown(s),
  };
}

/** The distinct (group, source key) pairs of the rows, in first-seen order. */
function uniqueSources(rows: readonly { group: string; input: string }[]): { group: string; input: string }[] {
  const out = new Map<string, { group: string; input: string }>();
  for (const r of rows) {
    const n = { group: r.group, input: sourceKeyOf(r.input) };
    const k = knownSendersKey(n.group, n.input);
    if (!out.has(k)) out.set(k, n);
  }
  return [...out.values()];
}

/** Reads the whole novelty state again and writes planLoad's seed / absorbed renames. A failed known/* read throws
 *  (the caller keeps what it shows and writes nothing). */
export async function readNovelty(
  groups: readonly string[], ents: readonly Ent[], nowS: number, deps?: Partial<RefreshDeps>,
): Promise<NoveltyState> {
  const all = deps?.configured && deps.keyChanges && deps.load && deps.save;
  const d: RefreshDeps = { ...(all ? {} : await defaultDeps()), ...deps } as RefreshDeps;
  const configured = await d.configured(groups);
  const changed: Record<string, number> = {};
  for (const g of groups) {
    const m = await d.keyChanges(g).catch(() => ({}));
    for (const c of Object.values(m)) changed[knownSendersKey(g, sourceKeyOf(c.input))] = c.atS;
  }
  // One entry per source, not per entity row: each sender record is read once per refresh, found or not.
  const needed = uniqueSources([...ents, ...configured]);
  const first = await d.load(needed);
  // Known sources with no entity row and no config entry: only their records are read, and only once.
  const have = new Set(needed.map((n) => knownSendersKey(n.group, n.input)));
  const more = uniqueSources(first.sources?.items ?? []).filter((n) => !have.has(knownSendersKey(n.group, n.input)));
  let known: Known = first;
  if (more.length) {
    const extra = await d.load(more, { sources: false });
    known = { sources: first.sources, senders: { ...first.senders, ...extra.senders } };
  }
  const w = planLoad([...ents], configured, known, changed, nowS);
  if (w) {
    await d.save({ sources: w.sources ?? known.sources!, senders: w.senders });
    known = {
      sources: w.sources ?? known.sources,
      senders: { ...known.senders, ...Object.fromEntries(Object.entries(w.senders).map(([key, s]) => [key, s.rec])) },
    };
  }
  // The grace findNew applies: the key changes plus the sources the final Deploy marked known (D7 first install).
  return { known, configured, changed: withDeployGrace(known.sources, changed) };
}

/* ---------- the "known/* changed" signal (in memory, this window only) ---------- */

const subs = new Set<() => void>();

/** Subscribe to Pulse's own known/* writes outside the hook (a key applied, the final Deploy). Returns the teardown. */
export function onKnownChanged(fn: () => void): () => void {
  subs.add(fn);
  return () => { subs.delete(fn); };
}

/** Called after a known/* write outside the hook, so the novelty state is read again at once. */
export function knownChanged(): void {
  for (const fn of [...subs]) { try { fn(); } catch { /* one subscriber does not stop the others */ } }
}
