// Pure helpers for reading the `pulse_state` snapshot (spec 025 §3). No imports, no React, no fetch.

export const SNAPSHOT_JOB = 'pulse_state';
export const SNAPSHOT_CAP = 50_000;
export const SNAPSHOT_MAX_AGE_S = 900;

export type SnapshotReason = 'no-search' | 'disabled' | 'exports' | 'other-dataset' | 'rollup' | 'empty' | 'truncated' | 'stale';
export type SnapshotVerdict = { use: true; asOf: number } | { use: false; reason: SnapshotReason };

export interface SavedSearchLike {
  query?: string;
  schedule?: { enabled?: boolean };
}

/** What snapshotQuery needs from a Cadence (structural, so this module keeps no imports). */
export type SnapshotCadence = { snapshotJob: string; snapshotEarliest: string };
const LOAD_SNAPSHOT: Record<string, SnapshotCadence> = {
  standard: { snapshotJob: 'pulse_state', snapshotEarliest: '-1h' },
  hourly: { snapshotJob: 'pulse_state', snapshotEarliest: '-2h' },
  sixhourly: { snapshotJob: 'pulse_state', snapshotEarliest: '-7h' },
  daily: { snapshotJob: 'pulse_roll_call', snapshotEarliest: '-26h' },
};
function snapCadence(load: string | SnapshotCadence | undefined): SnapshotCadence {
  if (load && typeof load === 'object') return load;
  return LOAD_SNAPSHOT[load ?? 'standard'] ?? LOAD_SNAPSHOT.standard;
}

/** The query reading the snapshot of a load (or a cadence). Standard is unchanged from spec 025. */
export function snapshotQuery(load?: string | SnapshotCadence): string {
  return `dataset="$vt_results" | where jobName == "${snapCadence(load).snapshotJob}"`;
}

/** The `earliest` to run snapshotQuery with: cadence.snapshotEarliest. */
export function snapshotEarliest(load?: string | SnapshotCadence): string {
  return snapCadence(load).snapshotEarliest;
}

/** The saved search that produces the snapshot: cadence.snapshotJob. */
export function snapshotJobOf(load?: string | SnapshotCadence): string {
  return snapCadence(load).snapshotJob;
}

const DATASET_RE = /\bdataset\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s|"')]+))/g;

/** The dataset a query reads: `dataset="x"`, `dataset='x'` or `dataset=x`; otherwise undefined. The first one wins. */
export function datasetOf(query: string | undefined | null): string | undefined {
  return datasetsOf(query)[0];
}

/** Every dataset a query reads, in order (a rollup-mode body reads `<ds>_5m` and then `<ds>`). */
export function datasetsOf(query: string | undefined | null): string[] {
  if (typeof query !== 'string') return [];
  return [...query.matchAll(DATASET_RE)].map((m) => m[1] ?? m[2] ?? m[3]);
}

/** The rollup datasets of `<ds>`: spec 026's `_5m`, and spec 083's `_15m` (Every hour) and `_1h` (Every 6 hours). */
export const ROLLUP_SUFFIXES = ['_5m', '_15m', '_1h'] as const;

/** True when `d` is one of `dataset`'s rollups. */
export function isRollupOf(d: string, dataset: string): boolean {
  return ROLLUP_SUFFIXES.some((x) => d === `${dataset}${x}`);
}

/** True when a saved query reads a rollup of `dataset` (a rollup-mode pulse_state). */
export function readsRollup(query: string | undefined | null, dataset: string | undefined): boolean {
  return dataset !== undefined && datasetsOf(query).some((d) => isRollupOf(d, dataset));
}

/** The app's own saved-search results. Reading it is not reading "another dataset": the daily roll call
 *  (spec 033 §4) carries the previous roll call forward from `$vt_results`. */
export const VT_RESULTS = '$vt_results';

/** True when the query reads `dataset`, and otherwise only one of its rollups (`ROLLUP_SUFFIXES`) or the app's own
 *  results `$vt_results` (the roll call's carry-forward). A query with no user dataset matches an undefined
 *  `dataset` (unchanged from spec 025). Kept inline: this module has no imports. */
function readsDataset(query: string, dataset: string | undefined): boolean {
  const ds = datasetsOf(query).filter((d) => d !== VT_RESULTS);
  if (dataset === undefined) return ds.length === 0;
  // Spec 084 D11: the roll call also reads the app's own memory of senders, `<dataset>_seen`.
  return ds.includes(dataset) && ds.every((d) => d === dataset || isRollupOf(d, dataset) || d === `${dataset}_seen`);
}

function parseTs(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '') return Number(v);
  return NaN;
}

/** Spec 025 §3: a snapshot never replaces newer live data. `liveAtMs` is when the last live result landed (ms),
 *  `asOfS` the snapshot's max(computed_at) (s). True when the snapshot may replace the entities. */
export function snapshotWins(liveAtMs: number | undefined, asOfS: number): boolean {
  return liveAtMs === undefined || liveAtMs <= asOfS * 1000;
}

const REASON_MESSAGE: Record<SnapshotReason, string> = {
  'no-search': 'The Pulse snapshot search pulse_state does not exist: re-apply Settings → Setup → Search',
  disabled: 'The Pulse snapshot search is not scheduled: re-apply Settings → Setup → Search',
  exports: 'The Pulse snapshot search still exports to a lookup: re-apply Settings → Setup → Search',
  'other-dataset': 'The Pulse snapshot reads another dataset: re-apply Settings → Setup → Search',
  rollup: "The Pulse snapshot reads the rollup, which is not in use right now, so it can't be used. Compute now runs the sender search once.",
  empty: "The Pulse snapshot has no results yet, so it can't be used. Compute now runs the sender search once.",
  truncated: "The Pulse snapshot hit its row limit, so it can't be used. Compute now runs the sender search once.",
  stale: "The Pulse snapshot is older than 15 minutes, so it can't be used. Compute now runs the sender search once.",
};

/** Human message for why the snapshot was not used (the Overview's Snapshot not used Alert and Live tooltip).
 *  Nothing reads live data on its own (spec 034 §4): only Compute now runs the sender search, once. */
export function reasonMessage(reason: SnapshotReason): string {
  return REASON_MESSAGE[reason] ?? "The Pulse snapshot can't be used. Compute now runs the sender search once.";
}

/** Where the entities on screen came from: the settings dataset they were loaded for and their as-of time (s). */
export type RowsOrigin = { dataset: string | undefined; asOf: number };
export type RejectedRows = { keep: false } | { keep: true; source: 'stale'; asOf: number };

/** T2: what a rejected snapshot does to the entities on screen. No entity search runs either way (spec 034 §4).
 *  No rows, or rows loaded for another dataset than the settings' → clear them (and updatedAt). Otherwise keep them,
 *  marked 'stale' with their own as-of time, so they are never labelled Live. */
export function rejectedRows(rows: RowsOrigin | null | undefined, dataset: string | undefined): RejectedRows {
  if (!rows || rows.dataset !== dataset || !Number.isFinite(rows.asOf)) return { keep: false };
  return { keep: true, source: 'stale', asOf: rows.asOf };
}

/** The gap text on the Once a day refresh period before its first roll call has run. */
export function dailyGapText(rollCall: { hour: number; minute?: number; tz: string }): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `The Once a day refresh period counts senders once a day, at ${p(rollCall.hour)}:${p(rollCall.minute ?? 0)} ${rollCall.tz}. It has not run since you chose it. Until then, Compute now on the Overview loads the senders. A reload clears them.`;
}

export type RollCallJob = { id?: string; status: string; createdS: number; error?: string };

/** The newest pulse_roll_call job created in the last 26 h, timeCreated (ms) turned into seconds, with its error if any. */
export function newestRollCall(jobs: { id?: string; correlationId: string; status: string; timeCreated: number; error?: string }[], nowMs: number): RollCallJob | undefined {
  let best: { id?: string; status: string; timeCreated: number; error?: string } | undefined;
  for (const j of jobs) {
    if (j.correlationId !== 'pulse_roll_call' || !(j.timeCreated > 0) || nowMs - j.timeCreated > 26 * 3600 * 1000) continue;
    if (!best || j.timeCreated > best.timeCreated) best = j;
  }
  if (!best) return undefined;
  return { ...(best.id ? { id: best.id } : {}), status: best.status, createdS: best.timeCreated / 1000, ...(best.error ? { error: best.error } : {}) };
}

/** Why the daily count left no senders, from the newest roll-call job (spec 076 D5). */
export function dailyGapReason(rollCall: { hour: number; minute?: number; tz: string }, job: RollCallJob | undefined, finding?: { title: string }): string {
  if (!job) return dailyGapText(rollCall);
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: rollCall.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(job.createdS * 1000));
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? '00';
  const hhmm = `${get('hour').padStart(2, '0')}:${get('minute').padStart(2, '0')}`;
  if (job.status === 'failed') {
    return `The daily count at ${hhmm} failed${job.error ? `: ${job.error.slice(0, 160)}` : finding ? `: ${finding.title}` : ''}. Compute now on the Overview loads the senders; a reload clears them. If it fails again, deploy Search from Setup.`;
  }
  if (job.status === 'completed') return `The daily count ran at ${hhmm} but saved no senders. Compute now on the Overview loads them; a reload clears them.`;
  return `The daily count started at ${hhmm} and has not finished. Reload in a few minutes.`;
}

/** R1: title of the empty state every page shows instead of "no assets" / "not deployed" during a snapshot gap. */
export const SNAPSHOT_GAP_TITLE = 'Sender state not loaded';

/** R1: the snapshot was rejected and no rows are on screen (rejectedRows cleared them). An empty fleet then says
 *  nothing about the assets or the deployment, so pages must not show "No assets yet", "not deployed" or
 *  "has not sent anything": they show the reason and Compute now instead. Stale rows on screen are not a gap. */
export function snapshotGap(a: { demo?: boolean; stateReason?: SnapshotReason; stateSource?: string; fleetCount: number }): boolean {
  return !a.demo && !!a.stateReason && a.stateSource !== 'snapshot' && (a.fleetCount ?? 0) === 0;
}

/** Spec 063 D3: `rollup_ok` of the newest run in the snapshot rows (one flag per pulse_state run, true when any row of
 *  that run says so), or undefined when no row of it carries the column (raw mode, or no rows). */
export function latestRollupOk(rows: ReadonlyArray<Record<string, unknown>> | null | undefined): boolean | undefined {
  let asOf = -Infinity;
  for (const r of rows ?? []) { const t = parseTs(r?.computed_at); if (Number.isFinite(t) && t > asOf) asOf = t; }
  if (asOf === -Infinity) return undefined;
  let seen: boolean | undefined;
  for (const r of rows ?? []) {
    if (parseTs(r?.computed_at) !== asOf || r?.rollup_ok === undefined || r?.rollup_ok === null) continue;
    const v = r.rollup_ok === true || r.rollup_ok === 1 || String(r.rollup_ok).toLowerCase() === 'true';
    if (v) return true;
    seen = false;
  }
  return seen;
}

/** Age (s) of the newest row of the last snapshot read, or undefined when there is none. */
export function snapshotAge(rows: ReadonlyArray<Record<string, unknown>> | null | undefined, nowS: number): number | undefined {
  let asOf = -Infinity;
  for (const r of rows ?? []) {
    const t = parseTs(r?.computed_at);
    if (Number.isFinite(t) && t > asOf) asOf = t;
  }
  return asOf === -Infinity ? undefined : Math.max(0, nowS - asOf);
}

export function snapshotVerdict(a: {
  saved: SavedSearchLike | null | undefined;
  dataset: string | undefined;
  rows: ReadonlyArray<Record<string, unknown>> | null | undefined;
  nowS: number;
  /** Spec 026: the rollup verdict for this dataset says use. A snapshot computed from the rollup is used only then,
   *  since pulse_state has no rollup_ok guard and would keep reading a rollup that fell behind. */
  rollupOk?: boolean;
  /** Oldest acceptable snapshot, in seconds. Default 900 (spec 025); a daily roll call passes 90000. */
  maxAgeS?: number;
}): SnapshotVerdict {
  const { saved, dataset, nowS } = a;
  const rows = a.rows ?? [];
  if (!saved) return { use: false, reason: 'no-search' };
  if (saved.schedule?.enabled !== true) return { use: false, reason: 'disabled' };
  const q = saved.query ?? '';
  if (/\|\s*export\b/.test(q)) return { use: false, reason: 'exports' };
  if (!readsDataset(q, dataset)) return { use: false, reason: 'other-dataset' };
  if (readsRollup(q, dataset) && a.rollupOk !== true) return { use: false, reason: 'rollup' };
  if (rows.length === 0) return { use: false, reason: 'empty' };
  if (rows.length >= SNAPSHOT_CAP) return { use: false, reason: 'truncated' };
  let asOf = -Infinity;
  for (const r of rows) {
    const t = parseTs(r?.computed_at);
    if (Number.isFinite(t) && t > asOf) asOf = t;
  }
  if (asOf === -Infinity || nowS - asOf > (a.maxAgeS ?? SNAPSHOT_MAX_AGE_S)) return { use: false, reason: 'stale' };
  return { use: true, asOf };
}
