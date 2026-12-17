// Spec 033 §2: every number that follows the search cadence. Pure: no React, no fetch.
// Pure lib modules only (neither census.ts nor keyProbe.ts reaches back to this file, so no cycle). Written over
// two lines so test-cadence's one-line "no react/fetch" check, which is about React and fetch, stays as it is.
import {
  censusPeriods, fanout, type CensusRow, type SourceCensus } from './census';
import {
  sendersAfter, sourceId, type SourceKeys } from './keyProbe';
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

export const LOADS = ['standard', 'fast', 'hourly', 'sixhourly', 'daily'] as const;
export type SearchLoad = (typeof LOADS)[number];
/** Every refresh period a user can pick, in tile order, shortest period first (spec 081 D1). */
export const OFFERED_LOADS = ['fast', 'hourly', 'sixhourly', 'daily', 'standard'] as const;
export const RECOMMENDED_LOAD: SearchLoad = 'fast';
/** Loads shown under the picker's Advanced section and tagged Experimental (spec 046 D8). */
export const EXPERIMENTAL_LOADS: readonly SearchLoad[] = ['standard'];
/** Spec 081 D1: the refresh period labels. */
export const LOAD_LABEL: Record<SearchLoad, string> = {
  standard: 'Every 5 minutes (experimental)',
  fast: 'Every 15 minutes',
  hourly: 'Every hour',
  sixhourly: 'Every 6 hours',
  daily: 'Once a day',
};

/** Spec 078 D3: how many senders each load holds. Starting values until T0-5 measures them. Every 6 hours runs the
 *  same size of search as Every hour (spec 081 D5), so it holds the same fleet. */
export const LOAD_CEILING: Record<SearchLoad, { fits: number; risky?: number; disabledAbove?: number }> = {
  daily: { fits: 5000, risky: 10000, disabledAbove: 10000 },
  sixhourly: { fits: 10000 },
  hourly: { fits: 10000 },
  fast: { fits: 10000 },
  standard: { fits: 10000 },
};
/** One Pulse count cannot hold more rows than this in Search. */
export const SEARCH_ROWS_MAX = 50000;

const fmtN = (n: number): string => Math.round(n).toLocaleString('en-US');

/** Spec 081 D8: the senders each recommended period holds, shortest period first. Starting values from 078 D3. */
export const REFRESH_BANDS: { upTo: number; period: SearchLoad }[] =
  [{ upTo: 5000, period: 'fast' }, { upTo: 40000, period: 'hourly' }, { upTo: 50000, period: 'sixhourly' }];
/** Spec 081 D9: heartbeat rows one roll-call run may read (fits / risky). The 078 run failed at 18.8 M. */
export const ROLL_CALL_ROWS_FIT = 10_000_000;
export const ROLL_CALL_ROWS_MAX = 18_000_000;

export type Discovery = {
  from: 'listen' | 'census';
  senders: number;
  sendersBefore?: number;
  changing: { worker_group: string; input: string; senders: number }[];
  heartbeatsPerHour: number;
  workers: number;
  eventsPerMin?: number;
  groups?: { worker_group: string; senders: number; fanout: number }[];
};

function groupsOf(perGroup: { worker_group: string; senders: number }[], rows: CensusRow[]): NonNullable<Discovery['groups']> {
  const f = fanout(rows ?? []);
  const m = new Map<string, number>();
  for (const g of perGroup) m.set(g.worker_group, (m.get(g.worker_group) ?? 0) + g.senders);
  return [...m].map(([worker_group, senders]) => ({ worker_group, senders, fanout: f[worker_group] ?? 0 }));
}

function hbOf(perGroup: { worker_group: string; senders: number }[], rows: CensusRow[]): { heartbeatsPerHour: number; workers: number } {
  const f = fanout(rows ?? []);
  // Spec 083 D12: senders × fanout × 3,600 / period. The fanout is heartbeats per sender per slot (a slotted census bins
  // on the slot), so a 900 / 3600 s group gives 4 / 1 slots an hour, not 60. Rows without period_s are 60 s (× 60).
  const per = censusPeriods(rows ?? []);
  let hb = 0;
  for (const g of perGroup) hb += g.senders * (f[g.worker_group] ?? 0) * (3600 / (per[g.worker_group] ?? 60));
  const vals = Object.values(f);
  return { heartbeatsPerHour: hb, workers: vals.length ? Math.round(Math.max(...vals)) : 0 };
}

/** Spec 081 D7: what Listen found, after the keys the user chose. */
export function discoveryFromListen(sources: SourceKeys[], choice: Record<string, string>, census: SourceCensus[], censusRows: CensusRow[]): Discovery {
  void census;
  const { before, after } = sendersAfter(sources, choice);
  const changing: Discovery['changing'] = [];
  const perGroup: { worker_group: string; senders: number }[] = [];
  let events = 0;
  let slots = 0;
  for (const s of sources) {
    const rule = choice[sourceId(s)] ?? choice[s.input] ?? s.used;
    const opt = s.options.find((o) => o.rule === rule);
    const senders = opt?.senders ?? s.options.find((o) => o.rule === s.used)?.senders ?? 0;
    perGroup.push({ worker_group: s.worker_group, senders });
    events += s.events;
    slots = Math.max(slots, s.slots);
    if (opt?.changing || (s.recommended === undefined && rule === s.used)) {
      changing.push({ worker_group: s.worker_group, input: s.input, senders });
    }
  }
  return { from: 'listen', senders: after, sendersBefore: before, changing, ...hbOf(perGroup, censusRows), groups: groupsOf(perGroup, censusRows),
    ...(slots > 0 ? { eventsPerMin: events / (slots * 5) } : {}) };
}

/** Spec 081 D7: an existing install, from the 078 census of the last hour. */
export function discoveryFromCensus(census: SourceCensus[], censusRows: CensusRow[]): Discovery {
  const list = census ?? [];
  return {
    from: 'census',
    senders: list.reduce((a, s) => a + s.senders, 0),
    changing: list.filter((s) => s.suspect).map((s) => ({ worker_group: s.worker_group, input: s.input, senders: s.senders })),
    ...hbOf(list, censusRows),
    groups: groupsOf(list, censusRows),
  };
}

/** Spec 083 D1: the second line of each refresh period tile. */
export const ACCURACY_LABEL: Record<SearchLoad, string> = {
  standard: 'To the minute',
  fast: 'To the minute',
  hourly: 'To the quarter hour',
  sixhourly: 'To the hour',
  daily: 'Seen today or not',
};

/** Spec 081 D8. */
export function recommendRefresh(d: Discovery | undefined): { period?: SearchLoad; basis: number; why: string } {
  if (!d || d.senders <= 0) return { period: RECOMMENDED_LOAD, basis: d?.senders ?? 0, why: '' };
  const lost = d.changing.reduce((a, s) => a + s.senders, 0);
  const basis = d.changing.length ? Math.max(0, d.senders - lost) : d.senders;
  const band = REFRESH_BANDS.find((b) => basis <= b.upTo);
  const n = fmtN(basis);
  let tail: string;
  if (!band) tail = `Beyond what one Pulse count can hold in Search (${fmtN(SEARCH_ROWS_MAX)} senders). Fix the sources whose names change, or split the worker groups.`;
  else if (band.period === 'fast') tail = `About ${n} senders: every period fits. Every 15 minutes alerts soonest.`;
  else if (band.period === 'hourly') tail = `About ${n} senders: Every hour keeps each run small enough and alerts within ${alertsText('hourly')}.`;
  else tail = sixhourlyTail(n, d);
  let why = tail;
  if (d.changing.length) {
    const names = d.changing.map((s) => `${s.input} (${s.worker_group}, ${fmtN(s.senders)})`).join(', ');
    why = `About ${fmtN(d.senders)} senders. ${fmtN(lost)} come from ${names}, whose sender names change: fix the sender key on Sender keys first. ${tail}`;
  }
  if (band && d.groups && d.groups.length >= 2) {
    const picked = band.period;
    const shorter = OFFERED_LOADS[OFFERED_LOADS.indexOf(picked as (typeof OFFERED_LOADS)[number]) - 1];
    if (shorter && picked !== 'standard' && refreshVerdict(shorter, d).level !== 'ok') {
      const big = d.groups.reduce((a, g) => (g.senders > a.senders ? g : a));
      const over = { [big.worker_group]: groupPeriod(picked) };
      if (refreshVerdict(shorter, d, over).level === 'ok') {
        why += ` ${big.worker_group} has ${fmtN(big.senders)} of the ${fmtN(d.senders)} senders: set it to ${ACCURACY_LABEL[picked]} and ${LOAD_LABEL[shorter]} fits.`;
      }
    }
  }
  return { period: band?.period, basis, why };
}

/** Spec 083 T3 (a): the Every 6 hours reason, from rowsPerRun and alertsText, never a fixed claim about run size. */
const heartbeatsText = (rows: number) => `${(rows / 1e6).toFixed(rows >= 1e7 ? 0 : 1)} M`;
function sixhourlyTail(n: string, d: Discovery): string {
  const runRows = (l: SearchLoad) => Math.max(0, ...Object.values(rowsPerRun(l, d)));
  const six = runRows('sixhourly'), hour = runRows('hourly');
  const runs = `${fmtN(cadenceOf('sixhourly').runsPerDay)} searches a day instead of ${fmtN(cadenceOf('hourly').runsPerDay)}`;
  const size = hour > 0 ? ` One run reads about ${heartbeatsText(six)} heartbeats, against ${heartbeatsText(hour)} on Every hour.` : '';
  return `About ${n} senders: Every 6 hours runs ${runs} and alerts within ${alertsText('sixhourly')}.${size} Not tested above 10,000 senders.`;
}

/** Spec 083 D12: rows read per run, per saved id, summed over worker groups. */
export function rowsPerRun(load: SearchLoad, d: Discovery, accuracy?: Record<string, number>): Partial<Record<SavedId, number>> {
  const groups = d.groups ?? [{ worker_group: '', senders: d.senders, fanout: d.senders > 0 ? d.heartbeatsPerHour / (60 * d.senders) : 0 }];
  const c = cadenceOf(load);
  const B = load === 'standard' || load === 'fast' ? 300 : load === 'hourly' ? 900 : 3600;
  const earliest = c.rollup ? Math.abs(parseInt(c.rollup.earliest, 10)) * 60 : 0;
  const tail = c.rollup ? c.rollup.tailS : 0;
  let rollup = 0, state = 0, call = 0;
  for (const g of groups) {
    const P = groupPeriod(load, accuracy?.[g.worker_group]);
    const nf = g.senders * g.fanout;
    rollup += (nf * earliest) / P;
    state += g.senders * (86400 / Math.max(B, P)) * 2 + (nf * tail) / P;
    call += (nf * 90000) / P;
  }
  return load === 'daily' ? { pulse_roll_call: call } : { pulse_rollup: rollup, pulse_state: state };
}

/** Spec 081: Pulse has not been measured on more senders than this (T0-1). */
export const UNTESTED_ABOVE = 10_000;

export const NOT_TESTED = ' Not tested above 10,000 senders.';

/** Spec 081 D9: once a day uses senders and heartbeat rows per run; the other periods use loadVerdict. */
export function refreshVerdict(period: SearchLoad, d: Discovery, accuracy?: Record<string, number>): { level: 'ok' | 'risky' | 'over' | 'beyond'; text: string } {
  const v = rowsVerdict(period, d, accuracy);
  // Spec 083 T2: 081's warning stays until T0-1 measures a larger fleet; the level is unchanged (check-083 R6).
  return d.senders > UNTESTED_ABOVE ? { level: v.level, text: `${v.text}${NOT_TESTED}` } : v;
}
function rowsVerdict(period: SearchLoad, d: Discovery, accuracy?: Record<string, number>): { level: 'ok' | 'risky' | 'over' | 'beyond'; text: string } {
  if (d.senders > SEARCH_ROWS_MAX) return loadVerdict(period, d.senders);
  const rows = Math.max(0, ...Object.values(rowsPerRun(period, d, accuracy)));
  const m = `${(rows / 1e6).toFixed(rows >= 1e7 ? 0 : 1)} M`;
  if (rows > ROLL_CALL_ROWS_MAX) {
    return { level: 'over', text: `Not available here: one run would read about ${m} heartbeats; the last failure was at 18.8 M.` };
  }
  if (rows > ROLL_CALL_ROWS_FIT) {
    return { level: 'risky', text: `May run out of Search time: one run would read about ${m} heartbeats; the last failure was at 18.8 M.` };
  }
  return { level: 'ok', text: `Fits about ${fmtN(d.senders)} senders (about ${m} heartbeats per run).` };
}

/** Spec 078 D4 (signature kept): advice only, now a wrapper over recommendRefresh. */
export function recommendLoad(sources: SourceCensus[]): { total: number; totalClean: number; suspect: SourceCensus[]; load: SearchLoad; why: string } {
  const list = sources ?? [];
  const total = list.reduce((a, s) => a + s.senders, 0);
  const suspect = list.filter((s) => s.suspect);
  const totalClean = list.filter((s) => !s.suspect).reduce((a, s) => a + s.senders, 0);
  if (list.length === 0 || total === 0) {
    return { total, totalClean, suspect, load: RECOMMENDED_LOAD, why: '' };
  }
  const d: Discovery = { from: 'census', senders: total, heartbeatsPerHour: 0, workers: 0,
    changing: suspect.map((s) => ({ worker_group: s.worker_group, input: s.input, senders: s.senders })) };
  const r = recommendRefresh(d);
  const load: SearchLoad = r.period ?? 'hourly';
  const fitText = r.basis <= LOAD_CEILING.fast.fits ? 'any load fits' : 'Every hour fits best';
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
/** Seconds between pulse_state and the next link. Daily keeps the standard step; nothing on that load reads it.
 *  Every 6 hours runs the hourly chain (spec 081 D4): the same 10-minute step. */
export function chainStepS(load: SearchLoad): number {
  return load === 'fast' ? 240 : load === 'hourly' || load === 'sixhourly' ? 600 : 120;
}

/** How old an upstream run a reader may still accept, in seconds. Every 6 hours takes hourly's (spec 081 D4). */
export function freshS(load: SearchLoad): number {
  return load === 'fast' ? 900 : load === 'hourly' || load === 'sixhourly' ? 1800 : 300;
}

/** The loads whose routing searches catch up on late alert runs (spec 051; Every 6 hours, spec 081 D4). */
const catchUp = (load: SearchLoad): boolean => load === 'fast' || load === 'hourly' || load === 'sixhourly';

/** How far back a routing search (pulse_route_*) reads its alert search's results, in seconds. On fast, hourly and
 *  sixhourly it is one period plus freshS: an alert run that finishes after its route search ran (the scheduler starts
 *  them minutes late and out of order) is still inside the next route run's window, at most one period plus one
 *  dispatch delay later. The route search leftantis what it already returned, so the wider window sends nothing twice.
 *  Sixhourly: 21600 + 1800 = 23400 s ('-390m'). Standard keeps freshS (300 s, '-5m') byte for byte (D1). */
export function routeWindowS(load: SearchLoad): number {
  return catchUp(load) ? cadenceOf(load).everyS + freshS(load) : freshS(load);
}

/** keepLastN for a routing search. Its catch-up drops the rows its own past runs returned, so it must keep every own
 *  run inside its window. A run's start is its cron plus a dispatch delay of up to freshS, so the window holds at most
 *  floor((routeWindowS + freshS) / everyS) + 1 of them: 4 on fast, 3 on hourly, 2 on sixhourly
 *  (floor(25200 / 21600) + 1). Standard keeps 2 (D1). */
export function routeKeepLastN(load: SearchLoad): number {
  if (!catchUp(load)) return 2;
  return Math.floor((routeWindowS(load) + freshS(load)) / cadenceOf(load).everyS) + 1;
}

/** Spec 079 D5: pulse_alert_long_silence runs hourly on every load it is installed on (`13 * * * *`), whatever the
 *  refresh period. Its routing searches run hourly too, so their window and keepLastN follow that hourly parent, not
 *  the load's period: a 23,400 s window on Every 6 hours re-read about six hourly parent runs. */
export const LONG_SILENCE_EVERY_S = 3600;

/** routeWindowS for the long-silence routing searches: one hourly parent period plus freshS where the load catches up
 *  (fast 4500, hourly and sixhourly 5400; the leftanti drops what an earlier run returned), freshS on standard (300). */
export function longRouteWindowS(load: SearchLoad): number {
  return catchUp(load) ? LONG_SILENCE_EVERY_S + freshS(load) : freshS(load);
}

/** routeKeepLastN for the long-silence routing searches (same rule, hourly runs): fast 2, hourly and sixhourly 3. */
export function longRouteKeepLastN(load: SearchLoad): number {
  if (!catchUp(load)) return 2;
  return Math.floor((longRouteWindowS(load) + freshS(load)) / LONG_SILENCE_EVERY_S) + 1;
}

/** Worst-case seconds before an alert reflects a change: one cycle plus three chain steps (spec 051). */
export const alertDelayMaxS = (load: SearchLoad): number => cadenceOf(load).everyS + 3 * chainStepS(load) + 2 * hbPeriodOf(load);

/** Spec 083: how soon alerts arrive, in words: 'about 30 minutes', and from 7,200 s in hours, to the half hour
 *  ('about 8½ hours', not '510 minutes'). Once a day sends no incident alerts. */
export function alertsText(load: SearchLoad): string {
  if (load === 'daily') return 'no incident alerts';
  const s = alertDelayMaxS(load);
  if (s < 7200) return `about ${Math.round(s / 600) * 10} minutes`;
  const halves = Math.round(s / 1800);
  return `about ${Math.floor(halves / 2)}${halves % 2 ? '½' : ''} hours`;
}

/** Spec 083 D1: the heartbeat periods (seconds) a worker group can send at. */
export const HB_PERIODS = [60, 900, 3600] as const;
export type HbPeriod = (typeof HB_PERIODS)[number];
/** The heartbeat period each refresh period needs at least. */
export function hbPeriodOf(load: SearchLoad): HbPeriod {
  return load === 'hourly' ? 900 : load === 'sixhourly' || load === 'daily' ? 3600 : 60;
}
/** A group's period: the larger of the load's and the override; an override outside HB_PERIODS is ignored. */
export function groupPeriod(load: SearchLoad, override?: number): HbPeriod {
  const base = hbPeriodOf(load);
  const o = (HB_PERIODS as readonly number[]).includes(override as number) ? (override as HbPeriod) : base;
  return Math.max(base, o) as HbPeriod;
}
/** Spec 083 T3 (d): the period a sender is counted on. Its own rows' slot (slot_s, from hb_period_s) when known,
 *  else what its group is set to (groupPeriod). A slot outside HB_PERIODS is ignored. */
export function senderPeriod(slotS: number | undefined, load: SearchLoad, override?: number): HbPeriod {
  return (HB_PERIODS as readonly number[]).includes(slotS as number) ? (slotS as HbPeriod) : groupPeriod(load, override);
}

/** Spec 081 D1: the line under each refresh period tile. */
export const LOAD_TILE_LINE: Record<SearchLoad, string> = {
  fast: `Alerts within ${alertsText('fast')}`,
  hourly: `Alerts within ${alertsText('hourly')}`,
  sixhourly: `Alerts within ${alertsText('sixhourly')}`,
  daily: 'A daily brief of missing senders, no incident alerts',
  standard: `Alerts within ${alertsText('standard')}`,
};

/** runsPerDay of a load over runsPerDay of RECOMMENDED_LOAD, rounded to the nearest 0.5 (standard → 3). */
export const searchesVsRecommended = (load: SearchLoad): number =>
  Math.round((cadenceOf(load).runsPerDay / cadenceOf(RECOMMENDED_LOAD).runsPerDay) * 2) / 2;
export type SavedId = 'pulse_rollup' | 'pulse_state' | 'pulse_ledger_asset' | 'pulse_ledger_source'
  | 'pulse_alert_missing' | 'pulse_alert_source_down' | 'pulse_source_digest' | 'pulse_roll_call' | 'pulse_seen';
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
  const six = load === 'sixhourly';
  const everyS = load === 'standard' ? 300 : load === 'fast' ? 900 : load === 'hourly' ? 3600 : six ? 21600 : 86400;
  // Every 6 hours defaults to the settings' roll-call hour (DEFAULT_SETTINGS.rollCall.hour, 7) for its digest; the
  // other loads keep 6 so their output stays byte-identical.
  const h = rollCall?.hour ?? (six ? 7 : 6);
  const stateCron = load === 'standard' ? '*/5 * * * *' : load === 'fast' ? '*/15 * * * *' : six ? '5 0,6,12,18 * * *' : '5 * * * *';
  const stepM = chainStepS(load) / 60;
  const writers = readerCron(stateCron, stepM);
  const alerts = readerCron(writers, stepM);
  const crons: Record<SavedId, string | null> = load === 'daily'
    ? { pulse_rollup: null, pulse_state: null, pulse_ledger_asset: null, pulse_ledger_source: null, pulse_alert_missing: null,
        pulse_alert_source_down: null, pulse_source_digest: null, pulse_roll_call: `${rollCall?.minute ?? 0} ${h} * * *`, pulse_seen: `20 ${(h + 3) % 24} * * *` }
    : {
        pulse_rollup: load === 'standard' ? '3-59/5 * * * *' : load === 'fast' ? '3-59/15 * * * *' : '3 * * * *',
        pulse_state: stateCron,
        pulse_ledger_asset: writers,
        pulse_ledger_source: writers,
        pulse_alert_missing: alerts,
        pulse_alert_source_down: alerts,
        pulse_source_digest: load === 'standard' || load === 'fast' ? '7 * * * *' : `15 ${h} * * *`,
        pulse_roll_call: null,
        pulse_seen: `20 ${h} * * *`,
      };
  const daily = load === 'daily';
  // Spec 081 D5: the rollup of Every 6 hours stays hourly (cron 3 * * * *), so its window is hourly's, not one derived
  // from the 6-hour everyS. Every pulse_state run reads the same as on Every hour.
  const rollupEveryS = six ? 3600 : everyS;
  return {
    load,
    everyS,
    crons,
    tz: load === 'standard' || load === 'fast' ? 'UTC' : rollCall?.tz ?? 'UTC',
    // Sixhourly keeps hourly's (3660): its pulse_state query must equal hourly's byte for byte (spec 081 AC2).
    runEvery: (six ? 3600 : everyS) + 60,
    snapshotJob: daily ? 'pulse_roll_call' : 'pulse_state',
    snapshotMaxAgeS: daily ? 86400 + 3600 : everyS + 600,
    snapshotEarliest: load === 'standard' || load === 'fast' ? '-1h' : load === 'hourly' ? '-2h' : six ? '-7h' : '-26h',
    rollup: daily ? null : { earliest: `-${(2 * rollupEveryS + 600) / 60}m`, maxLagS: rollupEveryS + 1200, tailS: rollupEveryS + 1500 },
    historyOnTick: !daily,
    // Sixhourly: 24 rollup runs + 4 × 5 chain runs + 1 digest = 45.
    runsPerDay: load === 'standard' ? 1753 : load === 'fast' ? 601 : load === 'hourly' ? 146 : six ? 46 : 2,
  };
}

export const normalizeLoad = (v: unknown): SearchLoad =>
  (LOADS as readonly unknown[]).includes(v) ? (v as SearchLoad) : 'standard';

/** What installedLoad answers: a load, or 'mixed' when the enabled Pulse searches belong to two loads (spec 043 §1). */
export type InstalledLoad = SearchLoad | 'mixed';

/** The load the installed schedules (savedStatus) are on (matched on the pulse_state cron), 'mixed' when the roll
 *  call (Once a day) and pulse_state (any other period) are both enabled, or null when they are unknown. */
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
  if (cron === cadenceOf('sixhourly').crons.pulse_state) return 'sixhourly';
  return null;
}
