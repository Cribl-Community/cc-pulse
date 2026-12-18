// Spec 080 D6: the Listen step of Setup. Pure helpers (no React, no api import), so the step's timing and wording are testable.
import { PROBE_DEFAULT_MIN, PROBE_MAX_MIN, PROBE_REFRESH_S, type SourceKeys } from './keyProbe';

export type ListenWin = { startS: number; endS: number; groups?: string[]; rules?: Record<string, string[]> };

type Timers = { setInterval: (fn: () => void, ms: number) => unknown; clearInterval: (id: unknown) => void };
const realTimers: Timers = {
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (id) => globalThis.clearInterval(id as ReturnType<typeof setInterval>),
};

/** Runs `run` now, then every `everyS` seconds (PROBE_REFRESH_S). Returns the teardown that clears the timer. */
export function startAutoRefresh(run: () => void, everyS: number = PROBE_REFRESH_S, timers: Timers = realTimers): () => void {
  run();
  const id = timers.setInterval(run, everyS * 1000);
  return () => timers.clearInterval(id);
}

/** "Updated 20 s ago" (under a minute), "Updated 3 min ago" after. */
export function updatedAgo(updatedMs: number, nowMs: number): string {
  const s = Math.max(0, Math.floor((nowMs - updatedMs) / 1000));
  return s < 60 ? `Updated ${s} s ago` : `Updated ${Math.floor(s / 60)} min ago`;
}

const hhmm = (s: number) => new Date(s * 1000).toISOString().slice(11, 16);

/** The listen window in words, for the step's banner. */
export function listenLine(win: ListenWin, nowS: number, groups: readonly string[]): string {
  const on = groups.length ? ` on ${groups.join(', ')}` : '';
  if (nowS >= win.endS) return `Listened${on} from ${hhmm(win.startS)} to ${hhmm(win.endS)} UTC. Listening has stopped.`;
  const total = Math.round((win.endS - win.startS) / 60);
  const done = Math.min(total, Math.max(0, Math.floor((nowS - win.startS) / 60)));
  return `Listening${on} since ${hhmm(win.startS)} UTC. Stops at ${hhmm(win.endS)} UTC. ${done} of ${total} minutes.`;
}

/** The share of the window gone by, 0–100, for the progress bar. */
export const listenProgress = (win: ListenWin, nowS: number): number =>
  win.endS > win.startS ? Math.round(Math.min(1, Math.max(0, (nowS - win.startS) / (win.endS - win.startS))) * 100) : 100;

/** Listen 10 min more is offered while the window is still open (at `nowS`) and shorter than PROBE_MAX_MIN. Once the
 *  window has ended, +10 min on its old end is already in the past: the step offers a new window instead (canStart). */
export const canExtend = (win: ListenWin, nowS?: number): boolean =>
  (nowS === undefined || nowS < win.endS) && win.endS < win.startS + PROBE_MAX_MIN * 60;

/** Start listening is offered when there is no window yet, or when the window in KV setup/listen has ended (an old
 *  Listen window, or one written by Measure keys): listening stopped by itself and only a new window turns it back on. */
export const canStart = (win: ListenWin | null, nowS: number): boolean => !win || nowS >= win.endS;

/** How a new window starts. 'listen': the full Listen plan on the groups ticked in step 1 (none yet, or new ticks).
 *  'measure': the window has ended and nothing is ticked (a reload, or a window from Measure keys), so the pack and route
 *  are already on the window's groups and only the probe variables are set again (measurePlan), with no route rewrite. */
export const startMode = (win: ListenWin | null, ticked: readonly string[]): 'listen' | 'measure' =>
  (!win || ticked.length ? 'listen' : 'measure');

/** Spec 089: per group, a deployed group only measures again; any other group gets the full Listen plan. */
export const startModeOf = (group: string, deployed: readonly string[]): 'listen' | 'measure' =>
  (deployed.includes(group) ? 'measure' : 'listen');

/** Spec 089: what listening does on this group, in words. */
export const listenWhat = (group: string, deployed: readonly string[]): string =>
  (startModeOf(group, deployed) === 'measure' ? 'probe only' : 'installs the pack and route');

/** Spec 089 D6: in a re-run, a setup/listen window that started before the re-run (`startedAt`, ms) is never reused, so
 *  the step starts with Start listening. A window started during the re-run is kept (a reload resumes it). */
export const rerunWin = (win: ListenWin | null, startedAt: number | undefined): ListenWin | null =>
  (win && startedAt !== undefined && win.startS < Math.floor(startedAt / 1000) ? null : win);

/** The window a new Listen plan records. */
export const newListenWindow = (nowS: number, groups?: string[]): ListenWin =>
  ({ startS: nowS, endS: nowS + PROBE_DEFAULT_MIN * 60, ...(groups ? { groups } : {}) });

/** The groups the step listens on: the ones the window recorded (a reload), else the groups ticked in step 1. */
export const listenGroups = (win: ListenWin | null, ticked: readonly string[]): string[] =>
  (win?.groups?.length ? [...win.groups] : [...ticked]);

/** Events per minute: each slot is 60 s, so events over the slots heard. */
export const perMinute = (events: number, slots: number): number => Math.round(events / Math.max(1, slots));

/** "3 of 8 tried": the keys that named at least one sender, of every key probed. */
export const keysNaming = (s: SourceKeys): string => `${s.options.filter((o) => o.senders > 0).length} of ${s.options.length} tried`;

export type ListenFlag = { label: string; tone: 'warning' | 'info' };

/** D8 early flags: a key naming ≥ 95 % of events that is changing (after 3 slots), or a key whose values carry a port. */
export function listenFlags(s: SourceKeys): ListenFlag[] {
  const main = s.options.filter((o) => o.matched >= 0.95);
  const out: ListenFlag[] = [];
  if (main.some((o) => o.changing)) out.push({ label: 'Changing names found', tone: 'warning' });
  if (main.some((o) => o.flags.includes('port'))) out.push({ label: 'Values carry a port', tone: 'warning' });
  if (!out.length) out.push({ label: 'Listening', tone: 'info' });
  return out;
}
