/* Spec 082 D7: what the setup final Deploy and a Sender keys apply write to the known/* store.
 * The plans are pure (no React, no api, no fetch); the writers import the store and api lazily and only ever
 * write keys under known/. They run only after a user action (the final Deploy, Apply in the Sender keys table). */
import {
  KNOWN_MAX, knownSendersKey, packKnownSenders, sourceKeyOf,
  type KnownSenders, type KnownSources,
} from './novelty';
import { knownChanged } from './noveltyRefresh';

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The chosen sources of a final Deploy: the route's inputs and the sources the Sender keys step chose a key for,
 *  as source keys (sourceKeyOf), sorted, without duplicates. */
export function chosenSources(inputs: readonly string[], keys: Record<string, string>): string[] {
  return Array.from(new Set([...inputs, ...Object.keys(keys)].map(sourceKeyOf).filter(Boolean))).sort(cmp);
}

/** D7 first install: known/sources/<group> with the chosen sources (knownAtS = deployedAtS = now). No sender
 *  records: those are seeded at the first state load after the deploy (planLoad), and `deployedAtS` keeps every
 *  chosen source inside the key-change grace for KEY_CHANGE_GRACE_S (withDeployGrace), not only the ones whose key
 *  changed: the first state rows hold only the senders heard in the first minutes. The store's merge keeps what a
 *  stored item already has, so a later Deploy does not reopen the grace of a source known before it. */
export function deployKnownSources(group: string, chosen: readonly string[], nowS: number): KnownSources {
  const inputs = Array.from(new Set(chosen.map(sourceKeyOf).filter(Boolean))).sort(cmp);
  return { v: 1, seededAtS: nowS, items: inputs.map((input) => ({ group, input, knownAtS: nowS, deployedAtS: nowS })) };
}

export type KeyApplyPlan = {
  group: string;
  input: string;
  /** knownSendersKey(group, input): the record's parts are at `/<n>`. */
  key: string;
  /** The fresh record that replaces the old one: the new keySpec, today's names, no `off`. */
  rec: KnownSenders;
  /** Set only when known/sources exists and does not list the source: it is acknowledged (ackedAtS/ackedBy).
   *  Undefined when the source is already known, or when there is no known/sources yet (the first-load seed
   *  writes it; writing one source here would skip that seed and flood every other source as new). */
  sources?: KnownSources;
};

/** D7 key change: the source's known names are replaced by the names in the current entities. */
export function keyApplyPlan(
  group: string, input: string, keySpec: string, known: KnownSources | undefined,
  entities: readonly { group: string; input: string; asset: string }[], user: string, nowS: number,
): KeyApplyPlan {
  const src = sourceKeyOf(input);
  const names = Array.from(new Set(entities.filter((e) => e.group === group && sourceKeyOf(e.input) === src && e.asset)
    .map((e) => e.asset))).sort(cmp).slice(0, KNOWN_MAX);
  const rec: KnownSenders = { v: 1, names, seededAtS: nowS, keySpec: keySpec || 'auto' };
  const plan: KeyApplyPlan = { group, input: src, key: knownSendersKey(group, src), rec };
  if (known && !known.items.some((i) => i.group === group && sourceKeyOf(i.input) === src)) {
    plan.sources = { v: 1, seededAtS: known.seededAtS, items: [{ group, input: src, knownAtS: nowS, ackedAtS: nowS, ackedBy: user }] };
  }
  return plan;
}

/** The raw PUTs that replace a sender record: parts 1… first, part 0 last. Only known/* keys. */
export function replacePuts(plan: KeyApplyPlan): { key: string; value: unknown }[] {
  const parts = packKnownSenders(plan.rec);
  const out: { key: string; value: unknown }[] = [];
  for (let i = 1; i < parts.length; i++) out.push({ key: `${plan.key}/${i}`, value: parts[i] });
  out.push({ key: `${plan.key}/0`, value: parts[0] });
  return out;
}

/** Writes the final Deploy's known/sources/<group> (add-only merge after a re-read). */
export async function markDeployedKnown(group: string, chosen: readonly string[], nowS = Math.floor(Date.now() / 1000)): Promise<number> {
  const next = deployKnownSources(group, chosen, nowS);
  if (!next.items.length) return 0;
  const { saveKnownSources } = await import('./knownStore');
  await saveKnownSources(next);
  // The deploy changed the group's chosen sources: its cached config listing (Watched / Not watched) is stale.
  (await import('./configSources')).clearConfigCache(group);
  knownChanged();
  return next.items.length;
}

/** After Apply in the Sender keys table: replaces the source's known/senders record and acknowledges the source
 *  when known/sources lists other sources but not this one. The record is written with direct PUTs: the store's
 *  merge only adds, and would bring the old names back. Errors are reported to the caller. */
export async function markKeyApplied(
  group: string, input: string, keySpec: string,
  entities: readonly { group: string; input: string; asset: string }[], nowS = Math.floor(Date.now() / 1000),
): Promise<KeyApplyPlan> {
  const [store, api] = await Promise.all([import('./knownStore'), import('./api')]);
  let user = '';
  try { user = (await window.getCriblUser?.())?.username ?? ''; } catch { /* no user: ackedBy stays empty */ }
  const { sources } = await store.loadKnown([]);
  const plan = keyApplyPlan(group, input, keySpec, sources, entities, user, nowS);
  for (const p of replacePuts(plan)) {
    if (!p.key.startsWith('known/')) throw new Error(`only known/* keys are written, not ${p.key}`);
    await api.kvPut(p.key, p.value);
  }
  if (plan.sources) await store.saveKnownSources(plan.sources);
  // The open novelty pass reads known/* and keychanges/* again at once: the replaced names, the grace, the acknowledged source.
  knownChanged();
  return plan;
}
