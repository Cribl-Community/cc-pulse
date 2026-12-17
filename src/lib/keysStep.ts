// Spec 080 D6, step 3 (Sender keys): pure helpers, so the step's wording and choices are testable.
import { sourceId, type SourceKeys } from './keyProbe';

export { sourceId };

/** Fewer slots than this: the verdict is not steady yet (spec 080 D8). */
export const STEADY_SLOTS = 10;
export const LISTEN_LONGER = 'Listen longer for a steadier verdict';
export const NOT_SEEN = 'not in the events Pulse sees';

/** The summary line of the step, from sendersAfter. */
export const keysSummary = (before: number, after: number): string =>
  `Senders after your choice: about ${after.toLocaleString('en-US')} (today's keys: ${before.toLocaleString('en-US')})`;

/** Only the rows of the given worker groups (spec 080 D7: the Measure keys results show the measured groups only).
    No groups: every row. */
export function inGroups<T extends { worker_group: string }>(rows: readonly T[], groups: readonly string[]): T[] {
  return groups.length ? rows.filter((r) => groups.includes(r.worker_group)) : [...rows];
}

/** A Setup target's `final` (spec 080 D6 step 5): only in the first-run guide, once the Sender keys step has read its
 *  table. It carries only the keys chosen for this group's sources; the plan merges them over keys/<group> at run time
 *  (loadKeys), so nothing here stands in for the saved keys. Outside the guide (an existing install, after Measure keys
 *  D7) it is undefined: a later Deploy keeps its unchanged / route-only checks and never writes PULSE_KEYS. */
export function finalTarget(guided: boolean, sources: readonly SourceKeys[] | null | undefined, chosen: Record<string, string>,
  group: string): { keys: Record<string, string> } | undefined {
  if (!guided || !sources) return undefined;
  const keys: Record<string, string> = {};
  for (const s of sources) {
    const c = s.worker_group === group ? chosen[sourceId(s)] : undefined;
    if (c) keys[s.input] = c;
  }
  return { keys };
}

/** The effective choice: the user's pick, else the recommendation. A source with neither has nothing selected.
 *  Picks and the result are keyed by sourceId (`<group>/<input>`): the same input id on two worker groups is two
 *  sources, and one group's pick or recommendation never lands on the other. */
export function chosenKeys(sources: SourceKeys[], picks: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of sources) {
    const id = sourceId(s);
    const c = picks[id] ?? s.recommended;
    if (c) out[id] = c;
  }
  return out;
}

/** Today's rules for the step's table: keys/<group> per group, flattened to sourceId (`<group>/<input>`) so that
 *  sourceKeys reads each group's own rule for a shared input id. */
export function currentBySource(current: Record<string, Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [g, m] of Object.entries(current)) for (const [input, rule] of Object.entries(m ?? {})) out[sourceId({ worker_group: g, input })] = rule;
  return out;
}
