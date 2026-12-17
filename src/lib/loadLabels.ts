// Spec 033: helper wording that follows the refresh period. Pure.
// Spec 046: every load name comes from cadence.ts's LOAD_LABEL, every period from cadenceOf.
import { alertDelayMaxS, cadenceOf, LOAD_LABEL, LOADS, normalizeLoad, searchesVsRecommended, type SearchLoad } from './cadence';

export const LOAD_ITEMS: { id: SearchLoad; label: string }[] = LOADS.map((id) => ({ id, label: LOAD_LABEL[id] }));

/** The label of a stored load (an unknown value reads as the load normalizeLoad gives it). */
export const loadLabel = (load: unknown): string => LOAD_LABEL[normalizeLoad(load)];

const pad = (h: number) => String(h).padStart(2, '0');

/** `5 min`, `15 min`, `70 min`, `25 h`: a duration in seconds, short. */
export const shortDur = (s: number): string => (s < 2 * 3600 ? `${Math.round(s / 60)} min` : `${Math.round(s / 3600)} h`);

/** How often the snapshot is computed, from the cadence: `every 15 min`, `every hour`, `once a day`. */
export function snapshotEvery(load: SearchLoad): string {
  const s = cadenceOf(load).everyS;
  return s >= 86400 ? 'once a day' : s === 3600 ? 'every hour' : `every ${shortDur(s)}`;
}

/** The oldest the snapshot is allowed to be (cadenceOf().snapshotMaxAgeS): `at most 25 min old` for fast. */
export const snapshotAtMost = (load: SearchLoad): string => `at most ${shortDur(cadenceOf(load).snapshotMaxAgeS)} old`;

export function refreshHelper(load: SearchLoad, rollCall?: { hour: number; minute?: number; tz: string }): string {
  const when = load === 'daily'
    ? `once a day at ${pad(rollCall?.hour ?? 6)}:${pad(rollCall?.minute ?? 0)} (${rollCall?.tz ?? 'UTC'})`
    : `computed ${snapshotEvery(load)}, ${snapshotAtMost(load)}`;
  return `Each refresh reads the Pulse snapshot (${when}). Refresh on a page runs the full live query.`;
}

export function rollupLine(load: SearchLoad): string | null {
  return load === 'daily' ? 'Rollup: off when Pulse runs once a day' : null;
}

/** Spec 046 D8 step 4: the warning shown when every 5 minutes is chosen. Every number comes from the cadences. */
export function experimentalWarning(): string {
  const std = cadenceOf('standard').runsPerDay;
  return `Experimental. Every 5 minutes runs ${std.toLocaleString('en-US')} searches a day, about ${searchesVsRecommended('standard')}× every 15 minutes. Cribl Search is shared by everyone on this org; when it is busy, Pulse's searches start late and alerts arrive later than the schedule says. Every 15 minutes is recommended.`;
}

/** D8 step 2: the Search line of the experimental tile, next to the recommended load. */
export const experimentalCostLine = (load: SearchLoad): string =>
  `about ${searchesVsRecommended(load)}× every 15 minutes`;

/** D8 step 3: the gain, stated as plainly as the cost: `about 10 minutes sooner than every 15 minutes`. */
export const experimentalGainLine = (load: SearchLoad): string =>
  `about ${Math.round((alertDelayMaxS('fast') - alertDelayMaxS(load)) / 60)} minutes sooner than every 15 minutes`;
