/* Spec 083 D13: a switch (refresh period or a group's accuracy), once the user confirmed it. Nothing here runs on a
   page load: the callers call these from a confirm button only. */
import { alertsPlan, loadSearchManifest, periodPlan, periodSinceFor, type SearchDeployment, type Step } from './deploy';
import { runAll, type PlanState } from './plan';
import { saveSettings, type AppSettings } from './settings';
import { keepStepId } from './review';
import { groupPeriod, normalizeLoad } from './cadence';

/** `next` with periodSince from periodSinceFor(prev, next, now): set on a switch, kept for 26 h, else removed. */
export function settingsWithSince(prev: SearchDeployment | null, next: AppSettings, nowS: number): AppSettings {
  const ps = periodSinceFor(prev, next, Math.floor(nowS));
  const { periodSince: _drop, ...rest } = next;
  return ps === undefined ? (rest as AppSettings) : { ...rest, periodSince: ps };
}

/** Reads deployments/search, then settingsWithSince. A failed read throws (it is not "never deployed"). */
export async function withPeriodSince(next: AppSettings, nowS = Date.now() / 1000): Promise<AppSettings> {
  return settingsWithSince(await loadSearchManifest(), next, nowS);
}

/** Review R3: `s` with the periodSince the last Search deploy saved (deployments/search), for the page's settings
 *  after a deploy ran (the deploy settles it and copies it to settings/app). A failed read returns `s` as it is. */
export async function withDeployedSince(s: AppSettings): Promise<AppSettings> {
  let rec: SearchDeployment | null;
  try { rec = await loadSearchManifest(); } catch { return s; }
  const { periodSince: _drop, ...rest } = s;
  return typeof rec?.periodSince === 'number' ? { ...rest, periodSince: rec.periodSince } : rest as AppSettings;
}

/** What the Search side of a switch may write: `keep` is alertsPlan's Keep mine list (the steps left out), and
 *  `search: false` leaves Search out of the switch altogether (periodPlan only). `nowS` is the deploy's clock. */
export type SwitchSearch = { keep?: string[]; search?: boolean; nowS?: number };

/** The steps of a switch: periodPlan (PULSE_HB_PERIOD_S per group, commit, deploy) and, when Search was deployed
 *  before (and `search` is not false), the Search plan again, so the searches and the deployments/search record carry
 *  periodSince and accuracy. `keep` leaves those objects out of the Search plan, as Setup's Keep mine does. The Search
 *  plan settles periodSince itself when it runs (review R3), so `s.periodSince` is not what it writes. */
export function switchSteps(groups: string[], s: AppSettings, prev: SearchDeployment | null, link: { origin?: string; base?: string } = {},
  o: SwitchSearch = {}): Step[] {
  const search = prev && o.search !== false;
  const opts = { ...(o.keep?.length ? { keep: o.keep } : {}), ...(o.nowS !== undefined ? { nowS: o.nowS } : {}) };
  return [...periodPlan(groups, s), ...(search ? alertsPlan(s, prev.enabled !== false, undefined, [], link, opts) : [])];
}

/** Confirmed switch: save the settings, run the switch steps, then read back the periodSince the deploy saved (review
 *  R3: the deploy sets it, not the save). Throws when the first read or the save fails. */
export async function applySwitch(next: AppSettings, groups: string[], o: { link?: { origin?: string; base?: string }; onChange?: (s: PlanState) => void } & SwitchSearch = {}):
  Promise<{ settings: AppSettings; failed: string[]; steps: number; search: boolean }> {
  const prev = await loadSearchManifest();
  await saveSettings(next);
  const steps = switchSteps(groups, next, prev, o.link, { keep: o.keep, search: o.search, nowS: o.nowS });
  const r = await runAll(steps, {}, o.onChange ?? (() => undefined));
  return { settings: await withDeployedSince(next), failed: r.failed, steps: steps.length, search: !!prev && o.search !== false };
}

/* ── Spec 083 D6 (review R2): one group's Accuracy, changed from Settings ──
   It changes that group only: PULSE_HB_PERIOD_S, then a commit and a deploy of that one group. Settings has no Review
   drawer, so the Search side keeps every Pulse object edited in Cribl since Pulse wrote it (Keep mine), and runs only
   when that review read answered; Overwrite stays a choice made in Setup → Review changes. */

/** The review read before the switch: whether Search was deployed, and the drift of the objects Pulse wrote there. */
export type SwitchReviewRead = { deployed: boolean; drift: { kind: 'saved' | 'notification' | 'lookup'; id: string; status: string }[] };
/** What the Search side does: `search` (run it at all), `keep` (alertsPlan step ids left out), `kept` (their names),
 *  `unread` (the read failed, so Search is left out). */
export type SwitchReview = { search: boolean; keep: string[]; kept: string[]; unread: boolean; deployed: boolean };

export function switchReview(read: SwitchReviewRead | null): SwitchReview {
  if (!read) return { search: false, keep: [], kept: [], unread: true, deployed: false };
  if (!read.deployed) return { search: false, keep: [], kept: [], unread: false, deployed: false };
  const ed = read.drift.filter((r) => r.status === 'edited' || r.status === 'edited+upgrade');
  return { search: true, keep: [...new Set(ed.map(keepStepId))], kept: ed.map((r) => r.id), unread: false, deployed: true };
}

/** The confirmation of one group's Accuracy change: exactly what is written, where, and what is kept. */
export function accuracySwitchLines(group: string, s: AppSettings, review: SwitchReview): string[] {
  const p = groupPeriod(normalizeLoad(s.searchLoad), s.accuracy?.[group]);
  const lines = [`Worker group ${group}: sets PULSE_HB_PERIOD_S to ${p} in the cribl-pulse pack, then commits and deploys ${group}. `
    + `Any other change not yet committed on ${group} is committed and deployed with it. No other worker group is changed.`];
  if (review.unread) lines.push('Cribl Search is not changed: what was edited there could not be read. Deploy Search from Setup → Review changes to carry the new accuracy.');
  else if (!review.deployed) lines.push('Cribl Search: Pulse was never deployed there, so nothing changes in Search.');
  else {
    lines.push('Cribl Search: rewrites the Pulse saved searches and notifications with the new accuracy, and the deployments/search record. This cannot be undone.');
    if (review.kept.length) lines.push(`Kept as edited in Cribl (not overwritten): ${review.kept.join(', ')}. To overwrite them, deploy from Setup → Review changes.`);
  }
  return lines;
}

/* ── Spec 083 follow-up (T1): the refresh-period switch from the Alerts page ──
   The period applies to every worker group, so PULSE_HB_PERIOD_S is written to every deployed group; the Search side
   goes through the same review read as Settings' accuracy switch (Keep mine for edited objects, left out on a failed read). */

/** The confirmation of a refresh-period switch: the groups written, and what Search does with the review. */
export function loadSwitchLines(groups: string[], review: SwitchReview): string[] {
  const lines = [`Deploys at once: PULSE_HB_PERIOD_S on ${groups.length ? groups.join(', ') : 'no worker group yet'} (commit and deploy), then the Pulse searches.`];
  if (review.unread) lines.push('Cribl Search is not changed: what was edited there could not be read. Deploy Search from Setup → Review changes to carry the new refresh period.');
  else if (!review.deployed) lines.push('Cribl Search: Pulse was never deployed there, so nothing changes in Search.');
  else {
    lines.push('Cribl Search: rewrites the Pulse saved searches and notifications with the new refresh period, and the deployments/search record. This cannot be undone.');
    if (review.kept.length) lines.push(`Kept as edited in Cribl (not overwritten): ${review.kept.join(', ')}. To overwrite them, deploy from Setup → Review changes.`);
  }
  return lines;
}

/** The outcome of a refresh-period switch. `searched`: the Search plan ran (it was deployed and the review read answered). */
export function loadSwitchOutcome(label: string, groups: string[], failed: string[], searched: boolean, review: SwitchReview): string {
  if (failed.length) return `Saved ${label}, but ${failed.length} deploy step${failed.length === 1 ? '' : 's'} failed (${failed.join(', ')}). Deploy again from Setup.`;
  const where = searched ? [groups.join(', '), 'Search'].filter(Boolean) : groups.length ? [groups.join(', ')] : [];
  const kept = searched && review.kept.length ? ` Kept as edited in Cribl: ${review.kept.join(', ')}.` : '';
  const left = searched ? '' : review.unread
    ? ' Search was left out: what was edited there could not be read. Deploy Search from Setup → Review changes to carry it there.'
    : ' Search was not changed: Pulse was never deployed there.';
  return `Switched to ${label}: ${where.length ? `deployed to ${where.join(' and ')}.` : 'nothing was deployed.'}${kept}${left} The count restarts now.`;
}
