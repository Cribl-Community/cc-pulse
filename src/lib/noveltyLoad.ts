/* Spec 082 D7/D10: what the novelty hook writes. Pure: no React, no api, no fetch.
 * planLoad decides the on-load writes (only the D7 cases); planAck/planUndo build the acknowledge and Undo writes. */
import {
  absorbRenames, acknowledge, knownSendersKey, knownSourcesKey, packKnownSenders, seed, sourceKeyOf,
  type ConfiguredSource, type KnownSenders, type KnownSource, type KnownSources, type NewItem,
} from './novelty';

export const UNDO_WINDOW_S = 10;

export type Ent = { group: string; input: string; asset: string };
export type SenderWrite = { group: string; input: string; rec: KnownSenders };
export type Write = { sources?: KnownSources; senders: Record<string, SenderWrite> };
export type Known = { sources: KnownSources | undefined; senders: Record<string, KnownSenders> };

const sameNames = (a: string[], b: string[]) => a.length === b.length && a.every((n, i) => n === b[i]);

/** D7 first install: `keyChangedAtS` plus every source the final Deploy marked known (`deployedAtS`), keyed by
 *  knownSendersKey (the later time wins). keys-remember records only the keys that changed, so a chosen source left
 *  on `auto` would otherwise get no grace, and every sender slower than the first state rows would show as new.
 *  findNew and planLoad both take this map. Never mutates its arguments. */
export function withDeployGrace(
  sources: KnownSources | undefined, keyChangedAtS: Record<string, number>,
): Record<string, number> {
  const out = { ...keyChangedAtS };
  for (const it of sources?.items ?? []) {
    if (typeof it.deployedAtS !== 'number') continue;
    const k = knownSendersKey(it.group, sourceKeyOf(it.input));
    if (out[k] === undefined || out[k] < it.deployedAtS) out[k] = it.deployedAtS;
  }
  return out;
}

/** The on-load writes, or undefined when nothing is to be written. A known source with no record is seeded only once
 *  it has heartbeats (an empty record would turn every later sender into a new one); inside the grace (a key change,
 *  or the final Deploy: withDeployGrace) the names seen since are absorbed at every load. */
export function planLoad(
  entities: Ent[], configured: ConfiguredSource[], known: Known, keyChangedAtS: Record<string, number>, nowS: number,
): Write | undefined {
  if (!known.sources) {
    const s = seed(entities, configured, nowS);
    const senders: Record<string, SenderWrite> = {};
    for (const src of s.sources.items) {
      const k = knownSendersKey(src.group, src.input);
      senders[k] = { group: src.group, input: src.input, rec: s.senders[k] };
    }
    return { sources: s.sources, senders };
  }
  const grace = withDeployGrace(known.sources, keyChangedAtS);
  const senders: Record<string, SenderWrite> = {};
  const seenKeys = new Set<string>();
  for (const it of known.sources.items) {
    const input = sourceKeyOf(it.input);
    const k = knownSendersKey(it.group, input);
    if (seenKeys.has(k)) continue;
    seenKeys.add(k);
    const mine = entities.filter((e) => e.group === it.group && sourceKeyOf(e.input) === input);
    const rec = known.senders[k];
    if (!rec) {
      if (!mine.length) continue; // no heartbeats yet: no record (R3: no sender rows), seeded at its first rows
      const r = seed(mine, [{ group: it.group, input, watched: true }], nowS).senders[k];
      if (r) senders[k] = { group: it.group, input, rec: r };
      continue;
    }
    const at = grace[k];
    if (at === undefined) continue;
    const next = absorbRenames(rec, mine, at, nowS);
    if (!sameNames(next.names, [...rec.names].sort())) senders[k] = { group: it.group, input, rec: next };
  }
  return Object.keys(senders).length ? { senders } : undefined;
}

export type AckPlan = { write: Write; next: Known; prev: Known; keys: string[] };

/** Acknowledge: ackedBy is the signed-in username. Only known/* keys are touched. */
export function planAck(items: NewItem[], known: Known, entities: Ent[], user: string, nowS: number): AckPlan | undefined {
  if (!known.sources || !items.length) return undefined;
  const r = acknowledge(items, known.sources, known.senders, entities, user, nowS);
  const senders: Record<string, SenderWrite> = {};
  const keys: string[] = [];
  const prevSenders: Record<string, KnownSenders> = {};
  for (const it of items) {
    const input = sourceKeyOf(it.input);
    const k = knownSendersKey(it.group, input);
    if (k in senders) continue;
    senders[k] = { group: it.group, input, rec: r.senders[k] };
    keys.push(k);
    if (known.senders[k]) prevSenders[k] = known.senders[k];
  }
  return {
    write: { sources: r.sources, senders },
    next: { sources: r.sources, senders: { ...known.senders, ...r.senders } },
    prev: { sources: known.sources, senders: prevSenders },
    keys,
  };
}

export type RawPut = { key: string; value: unknown };

/** What one acknowledge added, and nothing else, so Undo removes only that (D10, T0-2: the store is shared and last
 *  write wins, so Undo never writes back the in-memory `prev`; it re-reads each key and takes these out of it).
 *  - sources: an item this acknowledge pushed (`created`), or the ackedAtS/ackedBy it set on an existing item.
 *  - senders: the names it added to a record that existed before, and `off` if it set it. A record the
 *    acknowledge created belongs to a source that was not known, or one D7 seeds anyway: it is left alone. */
export type UndoRemoval = {
  sources: { group: string; input: string; created: boolean; ackedAtS: number; ackedBy?: string }[];
  /** seededAtS / keySpec: the record as this acknowledge wrote it. A record found with others was replaced since
   *  (a key applied, markKeyApplied): its names are not this acknowledge's to take out, and it is left alone. */
  senders: Record<string, { group: string; input: string; names: string[]; off: boolean; seededAtS: number; keySpec: string }>;
};

const srcKey = (i: { group: string; input: string }) => `${i.group}\u0000${sourceKeyOf(i.input)}`;

/** The removal for one acknowledge, or undefined past UNDO_WINDOW_S (Undo is then a no-op). */
export function undoRemoval(plan: AckPlan | undefined, ackedAtS: number, nowS: number): UndoRemoval | undefined {
  if (!plan || nowS - ackedAtS > UNDO_WINDOW_S) return undefined;
  const prevSrc = new Map((plan.prev.sources?.items ?? []).map((i) => [srcKey(i), i]));
  const sources: UndoRemoval['sources'] = [];
  for (const it of plan.write.sources?.items ?? []) {
    if (it.ackedAtS === undefined) continue;
    const before = prevSrc.get(srcKey(it));
    if (before && before.ackedAtS !== undefined) continue; // already acknowledged: this acknowledge changed nothing
    const e: UndoRemoval['sources'][number] = { group: it.group, input: sourceKeyOf(it.input), created: !before, ackedAtS: it.ackedAtS };
    if (it.ackedBy !== undefined) e.ackedBy = it.ackedBy;
    sources.push(e);
  }
  const senders: UndoRemoval['senders'] = {};
  for (const k of plan.keys) {
    const before = plan.prev.senders[k];
    const w = plan.write.senders[k];
    if (!before || !w) continue;
    const had = new Set(before.names);
    const names = w.rec.names.filter((n) => !had.has(n));
    const off = !!w.rec.off && !before.off;
    if (names.length || off) senders[k] = { group: w.group, input: w.input, names, off, seededAtS: w.rec.seededAtS, keySpec: w.rec.keySpec };
  }
  return { sources, senders };
}

/** One known/sources value (or the merged set) with this acknowledge's items taken out. Items added since by anyone
 *  else stay. An item someone else knew earlier, or acknowledged as someone else, keeps that. */
export function removeSources(cur: KnownSources, r: UndoRemoval): KnownSources {
  const by = new Map(r.sources.map((s) => [srcKey(s), s]));
  const items: KnownSource[] = [];
  for (const it of cur.items) {
    const s = by.get(srcKey(it));
    const mine = s && it.ackedAtS === s.ackedAtS && it.ackedBy === s.ackedBy;
    if (!s || !mine) { items.push({ ...it }); continue; }
    if (s.created && it.knownAtS >= s.ackedAtS) continue; // pushed by this acknowledge: removed
    const rest: KnownSource = { ...it };
    delete rest.ackedAtS;
    delete rest.ackedBy;
    items.push(rest);
  }
  return { ...cur, items };
}

/** One sender record with this acknowledge's names (and `off`) taken out. Names anyone else added stay; a record
 *  replaced since the acknowledge (another keySpec or seededAtS) is returned as it is. */
export function removeSenders(cur: KnownSenders, e: UndoRemoval['senders'][string]): KnownSenders {
  if (cur.seededAtS !== e.seededAtS || cur.keySpec !== e.keySpec) return { ...cur, names: [...cur.names] };
  const drop = new Set(e.names);
  const out: KnownSenders = { ...cur, names: cur.names.filter((n) => !drop.has(n)) };
  if (e.off) delete out.off;
  return out;
}

/** The in-memory known sets after an Undo: the removal applied to whatever is shown now. */
export function applyUndo(known: Known, r: UndoRemoval): Known {
  const senders = { ...known.senders };
  for (const [k, e] of Object.entries(r.senders)) if (senders[k]) senders[k] = removeSenders(senders[k], e);
  return { sources: known.sources && removeSources(known.sources, r), senders };
}

/** Undo within UNDO_WINDOW_S of one acknowledge: the writes that take this acknowledge's items out of `current`
 *  (the values as re-read right before the write; defaults to the state right after the acknowledge). Only keys
 *  that change are written; sender parts 1… first, part 0 last. */
export function planUndo(plan: AckPlan | undefined, ackedAtS: number, nowS: number, current?: Known): RawPut[] {
  const r = undoRemoval(plan, ackedAtS, nowS);
  if (!r || !plan) return [];
  const cur = current ?? plan.next;
  const out: RawPut[] = [];
  for (const [k, e] of Object.entries(r.senders)) {
    const rec = cur.senders[k];
    if (!rec) continue;
    const next = removeSenders(rec, e);
    if (next.names.length === rec.names.length && !!next.off === !!rec.off) continue;
    const parts = packKnownSenders(next);
    for (let i = 1; i < parts.length; i++) out.push({ key: `${k}/${i}`, value: parts[i] });
    out.push({ key: `${k}/0`, value: parts[0] });
  }
  if (cur.sources) {
    for (const g of new Set(r.sources.map((s) => s.group))) {
      const items = cur.sources.items.filter((i) => i.group === g);
      const next = removeSources({ ...cur.sources, items }, r);
      if (JSON.stringify(next.items) === JSON.stringify(items)) continue;
      out.push({ key: knownSourcesKey(g), value: { v: 1, seededAtS: cur.sources.seededAtS, items: next.items } });
    }
  }
  return out;
}
