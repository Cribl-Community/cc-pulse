/* Spec 083 D6/D13 (pure, no React, no I/O): the Accuracy control's options per worker group, and the confirmation
   shown before a switch (refresh period or accuracy) restarts Pulse's count. */
import { ACCURACY_LABEL, HB_PERIODS, REFRESH_BANDS, hbPeriodOf, normalizeLoad, type HbPeriod } from './cadence';
import type { AppSettings } from './settings';

/** The default option: no override, the group sends at its refresh period's own heartbeat period. */
export const FOLLOW = 'follow';
export const FOLLOW_LABEL = 'Follow the refresh period';
/** Each heartbeat period by the ACCURACY_LABEL of the refresh period that uses it. */
export const TIER_LABEL: Record<HbPeriod, string> = { 60: ACCURACY_LABEL.fast, 900: ACCURACY_LABEL.hourly, 3600: ACCURACY_LABEL.sixhourly };

/** D6: the default, then only the tiers coarser than the refresh period's (a finer one would be thrown away by the rollup). */
export function accuracyOptions(load: unknown): { id: string; label: string }[] {
  const base = hbPeriodOf(normalizeLoad(load));
  return [{ id: FOLLOW, label: FOLLOW_LABEL }, ...HB_PERIODS.filter((p) => p > base).map((p) => ({ id: String(p), label: TIER_LABEL[p] }))];
}

/** The option a group's saved override selects: FOLLOW unless it is one of the offered (coarser) tiers. */
export function accuracyValue(load: unknown, override?: number): string {
  return accuracyOptions(load).some((o) => o.id === String(override)) ? String(override) : FOLLOW;
}

/** The settings with `group` set to option `id` (FOLLOW, or a tier not coarser than the load, removes the override). */
export function withAccuracy(s: AppSettings, group: string, id: string): AppSettings {
  const acc: Record<string, HbPeriod> = { ...(s.accuracy ?? {}) };
  if (id !== FOLLOW && accuracyOptions(s.searchLoad).some((o) => o.id === id)) acc[group] = Number(id) as HbPeriod;
  else delete acc[group];
  const { accuracy: _drop, ...rest } = s;
  return Object.keys(acc).length ? { ...rest, accuracy: acc } : (rest as AppSettings);
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** `Tue 10:00`: the day and the local time, 24 h. */
export function dayTime(ms: number): string {
  const d = new Date(ms);
  return `${DAYS[d.getDay()]} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const DAY_S = 24 * 3600;
/** D13: the end of the restart (epoch ms) while `periodSince` is under 24 h old, else undefined. */
export function restartEnd(periodSince: number | undefined, nowMs: number): number | undefined {
  if (typeof periodSince !== 'number') return undefined;
  const age = nowMs / 1000 - periodSince;
  return age >= 0 && age < DAY_S ? (periodSince + DAY_S) * 1000 : undefined;
}

/** Spec 083 T2: during the restart the ledgers carry open incidents (no expiry); the confirmation and the banner say so. */
export const OPEN_STAY = 'Open incidents stay open until the count catches up.';

/** D13: the warning in the confirmation before a switch is deployed; the restart ends at now + 24 h. */
export function switchConfirmation(what: 'refresh period' | 'accuracy', nowMs: number): string {
  const fits = (REFRESH_BANDS.find((b) => b.period === 'fast')?.upTo ?? 5000).toLocaleString('en-US');
  return `Changing the ${what} restarts Pulse's count. For the next 24 hours, until ${dayTime(nowMs + 24 * 3600 * 1000)}, `
    + 'Pulse lists only the senders it sees from now on. A sender already silent won\'t be flagged. '
    + `${OPEN_STAY} `
    + `Every 15 minutes is the most accurate, and it fits up to about ${fits} senders.`;
}
