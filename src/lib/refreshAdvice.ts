// Spec 081 F8: the census advice shown on Settings → Alerts → Refresh period and in the standalone picker Modal.
// Advice only: a Tag on the recommended tile and a why line. Nothing here picks or saves a period.
import { EXPERIMENTAL_LOADS, OFFERED_LOADS, RECOMMENDED_LOAD, discoveryFromCensus, recommendRefresh, type Discovery, type SearchLoad } from './cadence';
import type { CensusRow, SourceCensus } from './census';

/** What useCensus returns, as far as the advice needs it. */
export type CensusState = { sources: SourceCensus[]; rows: CensusRow[]; loading?: boolean; error?: string };

export type CensusAdvice =
  | { kind: 'advice'; discovery: Discovery; period?: SearchLoad; basis: number; why: string }
  | { kind: 'error' }
  | { kind: 'none' };

const fmtN = (n: number): string => Math.round(n).toLocaleString('en-US');

/** The 078 census of the last hour → a Discovery and recommendRefresh. A census error is { kind: 'error' }: no Tag, no banner. */
export function censusAdvice(c: CensusState | undefined): CensusAdvice {
  if (!c) return { kind: 'none' };
  if (c.error) return { kind: 'error' };
  if (c.loading || !c.sources?.length) return { kind: 'none' };
  const discovery = discoveryFromCensus(c.sources, c.rows ?? []);
  if (discovery.senders <= 0) return { kind: 'none' };
  const r = recommendRefresh(discovery);
  return { kind: 'advice', discovery, period: r.period, basis: r.basis, why: r.why };
}

/** The tile that carries the Recommended Tag and its text. undefined = no Tag at all (a census error, or beyond every period). */
export function recommendedTag(a: CensusAdvice): { period: SearchLoad; text: string } | undefined {
  if (a.kind === 'error') return undefined;
  if (a.kind === 'none') return { period: RECOMMENDED_LOAD, text: 'Recommended' };
  if (!a.period) return undefined;
  return { period: a.period, text: `Recommended for about ${fmtN(a.basis)} senders` };
}

/** The Tag on each tile of the Settings → Alerts picker. The selection is not part of this: the saved period stays checked. */
export function refreshTileTags(a: CensusAdvice): Record<SearchLoad, string | undefined> {
  const rec = recommendedTag(a);
  return Object.fromEntries(OFFERED_LOADS.map((id) => [id,
    rec && id === rec.period ? rec.text : EXPERIMENTAL_LOADS.includes(id) ? 'Experimental' : undefined])) as Record<SearchLoad, string | undefined>;
}
