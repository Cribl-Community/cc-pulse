// Spec 078 D9: the Search runs table on Settings → Health. Rows, stats and the Verdict from scheduled-job rows (pure),
// plus readVerdicts, which reads a failed run's first finding from the run itself (the list item has no error, T0-1).
import type { SearchLoad } from './cadence';
import { diagnoseRun, gapFinding, type Finding, type RunGet } from './runDoctor';

export type RunJob = {
  correlationId: string; status: string; timeCreated: number; error?: string;
  id?: string; timeStarted?: number; timeCompleted?: number; cpuS?: number; rowsIn?: number;
};
export type RunRow = {
  /** The table row key only (job id plus an index suffix). */
  id: string;
  /** The bare job id: what a row click puts in ?job= and what readRun reads. */
  jobId: string;
  search: string; startedS: number; status: string; durationS?: number; rowsIn?: number; cpuS?: number;
  failed: boolean; slow: boolean; verdict: string;
};
export type RunFilter = 'bad' | 'all';
export const RUN_WINDOW_S = 24 * 3600;
export const NO_VERDICT = '—';

/** Job times are milliseconds; a value below 1e11 is read as seconds. Returns seconds. */
const toS = (n: number | undefined): number | undefined => (n === undefined || !Number.isFinite(n) || n <= 0 ? undefined : n < 1e11 ? n : n / 1000);

/** A failed run's Verdict as read from the run itself (R2): the first finding, 'reading' while the read is out,
 *  or null when the read gave nothing (failed, forbidden, no finding). */
export type RunVerdictRead = Pick<Finding, 'id' | 'title'> | 'reading' | null;
export type RunVerdicts = Record<string, RunVerdictRead>;
/** At most this many failed runs are read for their Verdict per page view (3 GETs each, the proxy allows 100/min). */
export const RUN_VERDICT_READS = 20;
export const VERDICT_READING = 'Reading the run…';
export const VERDICT_OPEN = 'Open the run to see why';

/** The pulse_* runs started in the last 24 h, newest first, each with its Verdict.
 *  T0-1: the jobs list item carries no error, so a failed run's Verdict comes from `verdicts` (the run's own
 *  error-state and metrics, read by readVerdicts), never from a diagnosis of the bare list item. */
export function runRows(jobs: RunJob[], nowMs: number, load: SearchLoad, verdicts: RunVerdicts = {}): RunRow[] {
  const nowS = nowMs / 1000;
  const out: RunRow[] = [];
  jobs.forEach((j, i) => {
    if (!j.correlationId.startsWith('pulse_')) return;
    const startedS = toS(j.timeStarted) ?? toS(j.timeCreated);
    if (startedS === undefined || startedS < nowS - RUN_WINDOW_S) return;
    const endS = toS(j.timeCompleted);
    const durationS = endS !== undefined && j.timeStarted ? Math.max(0, endS - (toS(j.timeStarted) ?? startedS)) : undefined;
    const findings = diagnoseRun({
      job: { id: j.id ?? j.correlationId, status: j.status, timeStarted: j.timeStarted, timeCompleted: j.timeCompleted },
      errorState: j.error ? [j.error] : [], logs: [],
    }, { load });
    const failed = j.status === 'failed';
    const slow = findings.some((f) => f.id === 'slow');
    const jobId = j.id ?? j.correlationId;
    const read = verdicts[jobId];
    const verdict = failed
      ? read && read !== 'reading' ? read.title
        : j.error && findings[0] ? findings[0].title
          : read === 'reading' ? VERDICT_READING : VERDICT_OPEN
      : slow && findings[0] ? findings[0].title : NO_VERDICT;
    out.push({
      id: `${jobId}#${i}`, jobId, search: j.correlationId, startedS, status: j.status,
      ...(durationS !== undefined ? { durationS } : {}), ...(j.rowsIn !== undefined ? { rowsIn: j.rowsIn } : {}), ...(j.cpuS !== undefined ? { cpuS: j.cpuS } : {}),
      failed, slow, verdict,
    });
  });
  return out.sort((a, b) => b.startedS - a.startedS);
}

/** The failed runs whose Verdict needs a read of the run: newest first, not yet read, at most RUN_VERDICT_READS. */
export function verdictReads(rows: RunRow[], verdicts: RunVerdicts = {}, max = RUN_VERDICT_READS): string[] {
  const ids: string[] = [];
  for (const r of rows) {
    if (!r.failed || r.jobId in verdicts || ids.includes(r.jobId)) continue;
    if (ids.length >= max) break;
    ids.push(r.jobId);
  }
  return ids;
}

/** Reads each failed run's first finding, one run at a time, with gapFinding (job, metrics and /diag: GETs only,
 *  no log files, cached for the session, so the Drawer and this table agree). Calls `onEach` as each read lands. */
export async function readVerdicts(ids: string[], load: SearchLoad, onEach: (id: string, v: RunVerdictRead) => void,
  opts: { get?: RunGet; live?: () => boolean } = {}): Promise<void> {
  for (const id of ids) {
    if (opts.live && !opts.live()) return;
    let v: RunVerdictRead = null;
    try { v = (await (opts.get ? gapFinding(id, load, opts.get) : gapFinding(id, load))) ?? null; } catch { v = null; }
    if (opts.live && !opts.live()) return;
    onEach(id, v);
  }
}

/** 'bad' (the default) keeps failed and slow runs; 'all' keeps every run. */
export const filterRuns = (rows: RunRow[], f: RunFilter): RunRow[] => (f === 'all' ? rows : rows.filter((r) => r.failed || r.slow));

export type RunStats = { runs: number; failed: number; slowest?: RunRow; cpuS?: number };
export function runStats(rows: RunRow[]): RunStats {
  const timed = rows.filter((r) => r.durationS !== undefined);
  const slowest = timed.reduce<RunRow | undefined>((m, r) => (!m || r.durationS! > m.durationS! ? r : m), undefined);
  const cpu = rows.filter((r) => r.cpuS !== undefined);
  return { runs: rows.length, failed: rows.filter((r) => r.failed).length, ...(slowest ? { slowest } : {}), ...(cpu.length ? { cpuS: cpu.reduce((s, r) => s + r.cpuS!, 0) } : {}) };
}

export function formatDuration(s: number | undefined): string {
  if (s === undefined) return NO_VERDICT;
  if (s < 60) return `${Math.round(s)} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min ${Math.round(s - m * 60)} s` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
