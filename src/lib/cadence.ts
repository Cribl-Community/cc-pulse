// Spec 033 §2: every number that follows the search cadence. Pure: no React, no fetch.
/** Structurally the SourceCensus of census.ts (kept here so this file imports nothing). */
type SourceCensus = { worker_group: string; input: string; senders: number; perMinute: number; churn: number; srcs: { asset_src: string; senders: number }[]; suspect: boolean };
type Tz = 'local' | 'utc';

/** 'today' | 'yesterday' | short date ('Nov 19') for asOfS relative to nowS, by calendar day in tz. */
export function rollCallDay(asOfS: number, nowS: number, tz: Tz): string {
  const tzo = tz === 'utc' ? 'UTC' : undefined;
  const dayNum = (s: number): number => {
    const d = new Date(s * 1000);
    return tz === 'utc'
      ? Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86400000)
      : Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  };
  const diff = dayNum(nowS) - dayNum(asOfS);
  if (diff === 0) return 'today';
  if (diff === 1) return 'yesterday';
  return new Date(asOfS * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: tzo });
}

export const LOADS = ['standard', 'fast', 'hourly', 'daily'] as const;
export type SearchLoad = (typeof LOADS)[number];
/** Every load a user can pick, in tile order, lightest first (spec 046 D8, D9). */
export const OFFERED_LOADS = ['daily', 'hourly', 'fast', 'standard'] as const;
export const RECOMMENDED_LOAD: SearchLoad = 'fast';
/** Loads shown under the picker's Advanced section and tagged Experimental (spec 046 D8). */
export const EXPERIMENTAL_LOADS: readonly SearchLoad[] = ['standard'];
export const LOAD_LABEL: Record<SearchLoad, string> = {
  standard: 'Every 5 minutes (experimental)',
  fast: 'Every 15 minutes',
  hourly: 'Every hour',
  daily: 'Economy · once a day',
};

/** Spec 078 D3: how many senders each load holds. Starting values until T0-5 measures them. */
export const LOAD_CEILING: Record<SearchLoad, { fits: number; risky?: number; disabledAbove?: number }> = {
  daily: { fits: 5000, risky: 10000, disabledAbove: 10000 },
  hourly: { fits: 10000 },
  fast: { fits: 10000 },
  standard: { fits: 10000 },
};
/** One Pulse count cannot hold more rows than this in Search. */
export const SEARCH_ROWS_MAX = 50000;

const fmtN = (n: number): string => Math.round(n).toLocaleString('en-US');

/** Spec 078 D4: advice only; never saved as the load. */
export function recommendLoad(sources: SourceCensus[]): { total: number; totalClean: number; suspect: SourceCensus[]; load: SearchLoad; why: string } {
  const list = sources ?? [];
  const total = list.reduce((a, s) => a + s.senders, 0);
  const suspect = list.filter((s) => s.suspect);
  const totalClean = list.filter((s) => !s.suspect).reduce((a, s) => a + s.senders, 0);
  if (list.length === 0 || total === 0) {
    return { total, totalClean, suspect, load: RECOMMENDED_LOAD, why: '' };
  }
  const basis = suspect.length ? totalClean : total;
  const load: SearchLoad = basis <= LOAD_CEILING.daily.fits ? RECOMMENDED_LOAD : 'hourly';
  const fitText = basis <= LOAD_CEILING.fast.fits ? 'any load fits' : 'Every hour fits best';
  let why: string;
  if (suspect.length) {
    const names = suspect.map((s) => `${s.input} (${s.worker_group}, ${fmtN(s.senders)})`).join(', ');
    why = `About ${fmtN(total)} senders. ${fmtN(suspect.reduce((a, s) => a + s.senders, 0))} come from ${names}, whose sender names change: fix its sender name first. Without it, about ${fmtN(totalClean)} senders: ${fitText}.`;
  } else {
    why = `About ${fmtN(total)} senders: ${fitText}.`;
  }
  return { total, totalClean, suspect, load, why };
}

/** Spec 078 D3: does this load hold this many senders? */
export function loadVerdict(load: SearchLoad, senders: number): { level: 'ok' | 'risky' | 'over' | 'beyond'; text: string } {
  if (senders > SEARCH_ROWS_MAX) {
    return { level: 'beyond', text: `Beyond what one Pulse count can hold in Search (${fmtN(SEARCH_ROWS_MAX)} senders). See Sender names.` };
  }
  const c = LOAD_CEILING[load];
  if (c.disabledAbove !== undefined && senders > c.disabledAbove) {
    return { level: 'over', text: `Not available above ${fmtN(c.disabledAbove)} senders: the once-a-day count would run out of Search time.` };
  }
  if (senders > c.fits) {
    return {
      level: 'risky',
      text: load === 'daily' ? 'May run out of Search time at this many senders.' : `Not tested above ${fmtN(c.fits)} senders.`,
    };
  }
  return { level: 'ok', text: `Fits about ${fmtN(senders)} senders.` };
}
/** Seconds between pulse_state and the next link. Daily keeps the standard step; nothing on that load reads it. */
export function chainStepS(load: SearchLoad): number {
  return load === 'fast' ? 240 : load === 'hourly' ? 600 : 120;
}

/** How old an upstream run a reader may still accept, in seconds. */
export function freshS(load: SearchLoad): number {
  return load === 'fast' ? 900 : load === 'hourly' ? 1800 : 300;
}

/** How far back a routing search (pulse_route_*) reads its alert search's results, in seconds. On fast and hourly it
 *  is one period plus freshS: an alert run that finishes after its route search ran (the scheduler starts them minutes
 *  late and out of order) is still inside the next route run's window, at most one period plus one dispatch delay
 *  later. The route search leftantis what it already returned, so the wider window sends nothing twice. Standard keeps
 *  freshS (300 s, '-5m') byte for byte (D1). */
export function routeWindowS(load: SearchLoad): number {
  return load === 'fast' || load === 'hourly' ? cadenceOf(load).everyS + freshS(load) : freshS(load);
}

/** keepLastN for a routing search. Its catch-up drops the rows its own past runs returned, so it must keep every own
 *  run inside its window. A run's start is its cron plus a dispatch delay of up to freshS, so the window holds at most
 *  floor((routeWindowS + freshS) / everyS) + 1 of them: 4 on fast, 3 on hourly. Standard keeps 2 (D1). */
export function routeKeepLastN(load: SearchLoad): number {
  if (load !== 'fast' && load !== 'hourly') return 2;
  return Math.floor((routeWindowS(load) + freshS(load)) / cadenceOf(load).everyS) + 1;
}

/** Worst-case seconds before an alert reflects a change: one cycle plus three chain steps (spec 051). */
export const alertDelayMaxS = (load: SearchLoad): number => cadenceOf(load).everyS + 3 * chainStepS(load);

/** runsPerDay of a load over runsPerDay of RECOMMENDED_LOAD, rounded to the nearest 0.5 (standard → 3). */
export const searchesVsRecommended = (load: SearchLoad): number =>
  Math.round((cadenceOf(load).runsPerDay / cadenceOf(RECOMMENDED_LOAD).runsPerDay) * 2) / 2;
export type SavedId = 'pulse_rollup' | 'pulse_state' | 'pulse_ledger_asset' | 'pulse_ledger_source'
  | 'pulse_alert_missing' | 'pulse_alert_source_down' | 'pulse_source_digest' | 'pulse_roll_call';
export type Cadence = {
  load: SearchLoad;
  everyS: number;
  crons: Record<SavedId, string | null>;
  tz: string;
  runEvery: number;
  snapshotJob: 'pulse_state' | 'pulse_roll_call';
  snapshotMaxAgeS: number;
  snapshotEarliest: string;
  rollup: { earliest: string; maxLagS: number; tailS: number } | null;
  historyOnTick: boolean;
  runsPerDay: number;
};

/** A reader runs stepM minutes after stateCron (default 2, so one-argument calls stay 2-59/5 and 7). Same hour/day fields. */
export function readerCron(stateCron: string, stepM = 2): string {
  const [min, ...rest] = stateCron.trim().split(/\s+/);
  let m = min;
  const step = /^(\*|\d+-59)\/(\d+)$/.exec(min);
  if (step) {
    const start = step[1] === '*' ? 0 : parseInt(step[1], 10);
    m = `${start + stepM}-59/${step[2]}`;
  } else if (/^\d+$/.test(min)) m = String((parseInt(min, 10) + stepM) % 60);
  return [m, ...rest].join(' ');
}

export function cadenceOf(load: SearchLoad, rollCall?: { hour: number; minute?: number; tz: string }): Cadence {
  const everyS = load === 'standard' ? 300 : load === 'fast' ? 900 : load === 'hourly' ? 3600 : 86400;
  const h = rollCall?.hour ?? 6;
  const stateCron = load === 'standard' ? '*/5 * * * *' : load === 'fast' ? '*/15 * * * *' : '5 * * * *';
  const stepM = chainStepS(load) / 60;
  const writers = readerCron(stateCron, stepM);
  const alerts = readerCron(writers, stepM);
  const crons: Record<SavedId, string | null> = load === 'daily'
    ? { pulse_rollup: null, pulse_state: null, pulse_ledger_asset: null, pulse_ledger_source: null, pulse_alert_missing: null,
        pulse_alert_source_down: null, pulse_source_digest: null, pulse_roll_call: `${rollCall?.minute ?? 0} ${h} * * *` }
    : {
        pulse_rollup: load === 'standard' ? '3-59/5 * * * *' : load === 'fast' ? '3-59/15 * * * *' : '3 * * * *',
        pulse_state: stateCron,
        pulse_ledger_asset: writers,
        pulse_ledger_source: writers,
        pulse_alert_missing: alerts,
        pulse_alert_source_down: alerts,
        pulse_source_digest: load === 'standard' || load === 'fast' ? '7 * * * *' : `15 ${h} * * *`,
        pulse_roll_call: null,
      };
  const daily = load === 'daily';
  return {
    load,
    everyS,
    crons,
    tz: load === 'standard' || load === 'fast' ? 'UTC' : rollCall?.tz ?? 'UTC',
    runEvery: everyS + 60,
    snapshotJob: daily ? 'pulse_roll_call' : 'pulse_state',
    snapshotMaxAgeS: daily ? 86400 + 3600 : everyS + 600,
    snapshotEarliest: load === 'standard' || load === 'fast' ? '-1h' : load === 'hourly' ? '-2h' : '-26h',
    rollup: daily ? null : { earliest: `-${(2 * everyS + 600) / 60}m`, maxLagS: everyS + 1200, tailS: everyS + 1500 },
    historyOnTick: !daily,
    runsPerDay: load === 'standard' ? 1752 : load === 'fast' ? 600 : load === 'hourly' ? 145 : 1,
  };
}

export const normalizeLoad = (v: unknown): SearchLoad =>
  (LOADS as readonly unknown[]).includes(v) ? (v as SearchLoad) : 'standard';

/** What installedLoad answers: a load, or 'mixed' when the enabled Pulse searches belong to two loads (spec 043 §1). */
export type InstalledLoad = SearchLoad | 'mixed';

/** The load the installed schedules (savedStatus) are on, 'mixed' when Economy's roll call and pulse_state (Standard
 *  or Hourly) are both enabled, or null when they are unknown. */
export function installedLoad(status: { id: string; enabled: boolean; cron: string; exists: boolean }[]): InstalledLoad | null {
  const by = (id: string) => status.find((x) => x.id === id);
  const rc = by('pulse_roll_call');
  const st = by('pulse_state');
  const rcOn = !!rc?.exists && rc.enabled, stOn = !!st?.exists && st.enabled;
  if (rcOn && stOn) return 'mixed';
  if (rcOn) return 'daily';
  if (!st?.exists || !st.enabled) return null;
  const cron = st.cron.trim();
  if (cron === cadenceOf('standard').crons.pulse_state) return 'standard';
  if (cron === cadenceOf('fast').crons.pulse_state) return 'fast';
  if (cron === cadenceOf('hourly').crons.pulse_state) return 'hourly';
  return null;
}
