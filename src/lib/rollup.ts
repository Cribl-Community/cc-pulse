// Pure reference model of the 5-minute rollup (spec 026). No I/O.
import { cadenceOf, groupPeriod, normalizeLoad, type Cadence, type SearchLoad } from './cadence';
import { datasetsOf } from './snapshot';
/** The Standard values (spec 026 as built). Spec 033: the cadence-aware ones come from rollupWindow(load). */
export const ROLLUP_SPAN = 300;
export const TAIL_S = 1800;
export const ROLLUP_MAX_LAG_S = 1500;
export const GAP_S = 120;

/** Spec 033: the rollup window for a refresh period. Daily has no rollup (effectiveRollup is 'off'); it falls back to the
 *  Standard window so a caller that still builds the (disabled) rollup search gets the Standard text. */
export const rollupWindow = (load: SearchLoad = 'standard'): NonNullable<Cadence['rollup']> =>
  cadenceOf(normalizeLoad(load)).rollup ?? (cadenceOf('standard').rollup as NonNullable<Cadence['rollup']>);
/** Spec 083 D10: on Every 6 hours a bucket is an hour wide, so the newest closed one is an hour older than Every hour's
 *  15-minute one (it closes at the hour, the hourly rollup writes it 3 min later, pulse_state reads it 1 h later): the
 *  limit gets that hour on top. Daily has no rollup and keeps Standard's. */
export const rollupMaxLagS = (load: SearchLoad = 'standard') => {
  const l = normalizeLoad(load);
  return rollupWindow(l).maxLagS + (l === 'sixhourly' ? 3600 : 0);
};
export const rollupTailS = (load: SearchLoad = 'standard') => rollupWindow(load).tailS;

export const rollupDataset = (ds: string): string => `${ds}_5m`;
/** Spec 083 D8: bucket width in seconds for a refresh period. */
export const rollupSpanOf = (load: SearchLoad): number => (load === 'hourly' ? 900 : load === 'sixhourly' || load === 'daily' ? 3600 : 300);
/** Spec 083 T3 (b): how far back the one-off rollup backfill reads. The query writes whole buckets from the first one
 *  inside the window up to the last closed one, so the window must hold two buckets to write one: the last hour on
 *  Every 5 / 15 minutes and Every hour (11 / 3 buckets), two hours on Every 6 hours (the last complete hour). */
export const rollupPrimeS = (load: SearchLoad): number => Math.max(3600, 2 * rollupSpanOf(load));
/** The prime window in words, for the backfill step. */
export const rollupPrimeText = (load: SearchLoad): string => {
  const s = rollupPrimeS(load);
  return s === 3600 ? 'the last hour' : `the last ${s / 3600} hours`;
};
/** Spec 083 D8: the rollup dataset for a refresh period. */
export const rollupDatasetOf = (ds: string, load: SearchLoad = 'standard'): string => {
  const span = rollupSpanOf(load);
  return `${ds}_${span === 300 ? '5m' : span === 900 ? '15m' : '1h'}`;
};
/** Spec 083 D10: a gap is two empty heartbeat periods. */
export const gapSOf = (load: SearchLoad, override?: number): number => 2 * groupPeriod(load, override);

export interface MinuteRow {
  worker_group: string; input: string; asset: string;
  minute: number; ev: number; bytes: number;
  lag_s?: number; asset_src?: number;
  /** Exact first / last `_time` (seconds) inside the minute; default: the minute itself. */
  first_s?: number; last_s?: number;
}
export interface RollupRow {
  worker_group: string; input: string; asset: string; bucket: number; _time: number;
  events: number; bytes: number; active_min: number; first_min: number; last_min: number; first_s: number; last_s: number;
  in_gap_start: number | null; in_gap_end: number | null;
  max_lag_s: number | null; min_lag_s: number | null; asset_src: number | null; written_at: number;
}
export interface Gap { worker_group: string; input: string; asset: string; start: number; end: number; gap_s: number }
export interface Summary { worker_group: string; input: string; asset: string; first_min: number; last_min: number; first_s: number; last_s: number; active_min: number; events: number }

type Ent = { worker_group: string; input: string; asset: string };
const keyOf = (r: Ent) => `${r.worker_group}\u0000${r.input}\u0000${r.asset}`;
const cmp = (a: Ent, b: Ent) => (keyOf(a) < keyOf(b) ? -1 : keyOf(a) > keyOf(b) ? 1 : 0);
const bin = (t: number) => Math.floor(t / ROLLUP_SPAN) * ROLLUP_SPAN;
const firstS = (rs: MinuteRow[]) => Math.min(...rs.map((r) => r.first_s ?? r.minute));
const lastS = (rs: MinuteRow[]) => Math.max(...rs.map((r) => r.last_s ?? r.minute));

function byEntity<T extends Ent>(rows: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) { const k = keyOf(r); const l = m.get(k); if (l) l.push(r); else m.set(k, [r]); }
  return m;
}
const sortedEntities = <T extends Ent>(m: Map<string, T[]>) => [...m.values()].sort((a, b) => cmp(a[0], b[0]));

/** Minute rows (several per minute allowed, e.g. per worker process) -> one row per entity and 5-minute bucket. */
export function rollupOf(minuteRows: MinuteRow[], writtenAt = 0): RollupRow[] {
  const out: RollupRow[] = [];
  for (const rows of sortedEntities(byEntity(minuteRows))) {
    const byB = new Map<number, MinuteRow[]>();
    for (const r of rows) { const b = bin(r.minute); const l = byB.get(b); if (l) l.push(r); else byB.set(b, [r]); }
    for (const b of [...byB.keys()].sort((x, y) => x - y)) {
      const rs = byB.get(b)!;
      const mins = [...new Set(rs.map((r) => r.minute))].sort((x, y) => x - y);
      let gs: number | null = null, ge: number | null = null;
      for (let i = 1; i < mins.length; i++) if (mins[i] - mins[i - 1] > GAP_S) { gs = mins[i - 1]; ge = mins[i]; break; }
      const lags = rs.map((r) => r.lag_s).filter((x): x is number => typeof x === 'number');
      const srcs = rs.map((r) => r.asset_src).filter((x): x is number => typeof x === 'number');
      out.push({
        worker_group: rs[0].worker_group, input: rs[0].input, asset: rs[0].asset, bucket: b, _time: b,
        events: rs.reduce((s, r) => s + r.ev, 0), bytes: rs.reduce((s, r) => s + r.bytes, 0),
        active_min: mins.length, first_min: mins[0], last_min: mins[mins.length - 1], first_s: firstS(rs), last_s: lastS(rs),
        in_gap_start: gs, in_gap_end: ge,
        max_lag_s: lags.length ? Math.max(...lags) : null, min_lag_s: lags.length ? Math.min(...lags) : null,
        asset_src: srcs.length ? Math.max(...srcs) : null, written_at: writtenAt,
      });
    }
  }
  return out;
}

/** Spec 052: the inner gap of a bucket from which of its five minutes were active (flags[i] = minute bucket + 60·i had
 *  events). Mirrors the `case()` in rollupQuery, which has no `sort` / `prev()`: a gap is two empty minutes (> 120 s)
 *  between two active ones, so a 5-minute bucket holds at most one. Offsets in seconds from the bucket start. */
export function bucketGap(f: readonly number[]): { start: number; end: number } | null {
  if (f[0] === 1 && f[1] === 0 && f[2] === 0 && f[3] === 1) return { start: 0, end: 180 };
  if (f[0] === 1 && f[1] === 0 && f[2] === 0 && f[3] === 0 && f[4] === 1) return { start: 0, end: 240 };
  if (f[1] === 1 && f[2] === 0 && f[3] === 0 && f[4] === 1) return { start: 60, end: 240 };
  return null;
}

const gap = (e: Ent, start: number, end: number): Gap => ({ worker_group: e.worker_group, input: e.input, asset: e.asset, start, end, gap_s: end - start });

export function gapsFromMinutes(minuteRows: MinuteRow[]): Gap[] {
  const out: Gap[] = [];
  for (const rows of sortedEntities(byEntity(minuteRows))) {
    const mins = [...new Set(rows.map((r) => r.minute))].sort((x, y) => x - y);
    for (let i = 1; i < mins.length; i++) if (mins[i] - mins[i - 1] > GAP_S) out.push(gap(rows[0], mins[i - 1], mins[i]));
  }
  return out;
}

export function gapsFromRollup(rollup: RollupRow[]): Gap[] {
  const out: Gap[] = [];
  for (const rows of sortedEntities(byEntity(rollup))) {
    const rs = [...rows].sort((a, b) => a.bucket - b.bucket);
    rs.forEach((r, i) => {
      if (i > 0 && r.first_min - rs[i - 1].last_min > GAP_S) out.push(gap(r, rs[i - 1].last_min, r.first_min));
      if (r.in_gap_start != null && r.in_gap_end != null) out.push(gap(r, r.in_gap_start, r.in_gap_end));
    });
  }
  return out.sort((a, b) => cmp(a, b) || a.start - b.start);
}

export function summaryFromMinutes(minuteRows: MinuteRow[]): Summary[] {
  return sortedEntities(byEntity(minuteRows)).map((rows) => {
    const mins = new Set(rows.map((r) => r.minute));
    return {
      worker_group: rows[0].worker_group, input: rows[0].input, asset: rows[0].asset,
      first_min: Math.min(...mins), last_min: Math.max(...mins), first_s: firstS(rows), last_s: lastS(rows), active_min: mins.size,
      events: rows.reduce((s, r) => s + r.ev, 0),
    };
  });
}

export function summaryFromRollup(rollup: RollupRow[]): Summary[] {
  return sortedEntities(byEntity(rollup)).map((rows) => ({
    worker_group: rows[0].worker_group, input: rows[0].input, asset: rows[0].asset,
    first_min: Math.min(...rows.map((r) => r.first_min)), last_min: Math.max(...rows.map((r) => r.last_min)),
    first_s: Math.min(...rows.map((r) => r.first_s)), last_s: Math.max(...rows.map((r) => r.last_s)),
    active_min: rows.reduce((s, r) => s + r.active_min, 0), events: rows.reduce((s, r) => s + r.events, 0),
  }));
}

export type RollupVerdict = { use: true } | { use: false; reason: 'no-search' | 'disabled' | 'other-dataset' | 'wrong-target' | 'empty' | 'behind' };
/** Spec 050: when alerts may start — oldest bucket plus lookback, minus the 600 s slack used in rollup_ok. */
export const warmupEndsS = (oldestBucket: number, lookbackS: number) => oldestBucket + lookbackS - 600;
/** Spec 063: a time as `YYYY-MM-DD HH:MM` in UTC (the warm-up end in messages; callers append " UTC"). */
export const utcMinute = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
/**
 * Spec 063: whether the rollup is ready for rollup mode, i.e. pulse_state's `rollup_ok` would hold: the verdict says
 * use (the newest bucket within the load's lag limit) and the oldest bucket inside the lookback is at least
 * lookback − 600 s old. `rollupVerdict(...).use` checks the newest bucket only. `readyAtS` is when it gets there:
 * from the lookback's oldest bucket (the history min when that aggregate is absent), from `nowS` for an empty rollup,
 * and undefined for a rollup that cannot be used at all (missing, off, behind…).
 */
export function rollupReadiness(p: { verdict: RollupVerdict; lookbackOldest?: number; historyOldest?: number; nowS: number; lookbackS: number }): { ready: boolean; readyAtS?: number } {
  if (!p.verdict.use) return p.verdict.reason === 'empty' ? { ready: false, readyAtS: warmupEndsS(p.nowS, p.lookbackS) } : { ready: false };
  const oldest = p.lookbackOldest ?? p.historyOldest;
  if (oldest === undefined) return { ready: false, readyAtS: warmupEndsS(p.nowS, p.lookbackS) };
  const readyAtS = warmupEndsS(oldest, p.lookbackS);
  return { ready: p.nowS >= readyAtS, readyAtS };
}
/**
 * The oldest bucket the Learning notice may use. `rollup_ok` measures `min(bucket)` inside the saved search's
 * LOOKBACK, not the history check's min (about 101 h). A hole can leave the lookback empty while that older bucket
 * remains: `warmupEndsS` of the history min is already past, so the notice hides while every `rollup_ok` row is false.
 * An empty lookback counts from `nowS` — alerts stay off until a bucket inside the window is lookback − 600 s old.
 * A history min that still sits inside the lookback is used when the lookback aggregate is absent.
 */
export function warmupOldestS(p: {
  historyOldest?: number; lookbackOldest?: number; nowS: number; lookbackS: number;
}): number | undefined {
  if (p.lookbackOldest !== undefined) return p.lookbackOldest;
  // Buckets only older than the lookback: the rollup is behind, not learning. No Learning time (it would be "now" on
  // every check and never arrive); Overview says Rollup behind.
  if (p.historyOldest !== undefined && p.historyOldest < p.nowS - p.lookbackS) return undefined;
  return p.historyOldest;
}
export function rollupVerdict(p: {
  saved?: { query?: string; schedule?: { enabled?: boolean } }; dataset: string;
  newestBucket?: number; oldestBucket?: number; nowS: number; lookbackS: number;
  /** How far behind the newest bucket may be: the cadence's rollup.maxLagS (default: Standard, ROLLUP_MAX_LAG_S). */
  maxLagS?: number;
  /** Refresh period: picks the rollup dataset (default Standard, _5m). */
  load?: SearchLoad;
}): RollupVerdict {
  const maxLagS = p.maxLagS ?? ROLLUP_MAX_LAG_S;
  const q = p.saved?.query ?? '';
  if (!p.saved) return { use: false, reason: 'no-search' };
  if (!p.saved.schedule?.enabled) return { use: false, reason: 'disabled' };
  // What it reads (dataset=…), not a substring: the export target <dataset>_5m always contains <dataset>.
  if (!datasetsOf(q).includes(p.dataset)) return { use: false, reason: 'other-dataset' };
  if (!new RegExp(`export\\s+to\\s+lake\\s+${rollupDatasetOf(p.dataset, p.load).replace(/[^\w]/g, '\\$&')}(?![\\w])`).test(q)) return { use: false, reason: 'wrong-target' };
  if (p.newestBucket === undefined) return { use: false, reason: 'empty' };
  if (p.nowS - p.newestBucket > maxLagS) return { use: false, reason: 'behind' };
  return { use: true };
}

/** Spec 084 D11a: the dataset that remembers every sender, and how far back any read of it goes (74 h). */
export const seenDataset = (ds: string): string => `${ds}_seen`;
export const SEEN_READ_S = 266_400;
/** The bounded read of the seen dataset: the _time filter right after dataset= (083 T0-4). */
export const seenReadClause = (ds: string): string => `dataset="${seenDataset(ds)}" | where _time >= now() - ${SEEN_READ_S}`;
