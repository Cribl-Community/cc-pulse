/* Spec 062 D3: the kept run log. Each deploy run writes app KV `runs/last` (the previous run moves to `runs/prev`):
   once when it starts, with every step waiting, then as its steps settle, so a reload mid-run still shows what
   happened. Setup reads it on load (Last deploy …), and the 061 bundle carries both (kv/runs.json). No React. */
import { kvGet, kvPut } from './api';
import type { Step } from './deploy';
import type { PlanState, StepError } from './plan';

/** The run view's statuses: `waiting` before the step ran, `not run` once the run ended without it. */
export type RunStatus = 'waiting' | 'running' | 'done' | 'failed' | 'skipped' | 'not run'
  /** Spec 085: left in place on purpose (a pack or destination something else uses); not a failure. */
  | 'kept';
export type RunLogStep = { id: string; lane: string; title: string; status: RunStatus; ms?: number; msg?: string; err?: StepError;
  startedAt?: string; optional?: true };
export type RunLog = { app: string; startedAt: string; endedAt?: string;
  /** What started it: "Deploy everything", "Retry search", … */ trigger?: string;
  lanes?: { id: string; title: string }[]; steps: RunLogStep[] };
export type RunMeta = Omit<RunLog, 'steps'>;

export const RUNS_LAST = 'runs/last';
export const RUNS_PREV = 'runs/prev';
const MSG_MAX = 500;

/** The lane of a step id: the prefix before `/` (`search/pulse_state` → `search`), '' when there is none. */
export const laneOf = (id: string) => (id.includes('/') ? id.slice(0, id.indexOf('/')) : '');

/** One row per step, in plan order, with the state the run gave it. */
export function runLogOf(steps: readonly Pick<Step, 'id' | 'title'>[], state: PlanState, meta: RunMeta): RunLog {
  const rows = steps.map((st): RunLogStep => {
    const x = state[st.id];
    const status: RunStatus = !x || x.s === 'pending' ? (meta.endedAt ? 'not run' : 'waiting') : x.s;
    const row: RunLogStep = { id: st.id, lane: laneOf(st.id), title: st.title, status };
    if (x?.startedAt) row.startedAt = x.startedAt;
    if (typeof x?.ms === 'number') row.ms = x.ms;
    if (x?.msg) row.msg = x.msg.length > MSG_MAX ? `${x.msg.slice(0, MSG_MAX)}…` : x.msg;
    if (x?.err) row.err = x.err;
    if (x?.optional) row.optional = true;
    return row;
  });
  return { ...meta, steps: rows };
}

export const isRunLog = (v: unknown): v is RunLog => !!v && typeof v === 'object' && typeof (v as RunLog).startedAt === 'string' && Array.isArray((v as RunLog).steps);

let savedStart: string | undefined;
let chain: Promise<void> = Promise.resolve();
/** Writes `runs/last`. The first save of a new run (another startedAt) moves the stored one to `runs/prev` first.
 *  Saves run one after another, in call order. */
export function saveRunLog(log: RunLog): Promise<void> {
  const p = chain.then(async () => {
    if (savedStart !== log.startedAt) {
      const old = await kvGet<unknown>(RUNS_LAST, null);
      if (isRunLog(old) && old.startedAt !== log.startedAt) await kvPut(RUNS_PREV, old);
      savedStart = log.startedAt;
    }
    await kvPut(RUNS_LAST, log);
  });
  chain = p.catch(() => undefined);
  return p;
}

/** `runs/last`, or null when no run was kept. */
export async function loadRunLog(): Promise<RunLog | null> {
  const v = await kvGet<unknown>(RUNS_LAST, null);
  return isRunLog(v) ? v : null;
}

/** `runs/last` and `runs/prev` (the 061 bundle's kv/runs.json). */
export async function loadRunLogs(): Promise<{ last: RunLog | null; prev: RunLog | null }> {
  const [last, prev] = await Promise.all([kvGet<unknown>(RUNS_LAST, null), kvGet<unknown>(RUNS_PREV, null)]);
  return { last: isRunLog(last) ? last : null, prev: isRunLog(prev) ? prev : null };
}

/**
 * Saves a run as it goes without a KV write per state change (the proxy allows about 100 requests a minute): `update`
 * keeps the newest log and writes it at most every `gapMs`; `flush` writes now (the start and the end of a run).
 */
export function runLogger(save: (log: RunLog) => Promise<void> = saveRunLog, gapMs = 2000) {
  let pending: RunLog | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastAt = 0;
  const write = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    const log = pending;
    pending = null;
    lastAt = Date.now();
    return log ? save(log).catch(() => undefined) : Promise.resolve();
  };
  return {
    update(log: RunLog) {
      pending = log;
      if (!timer) timer = setTimeout(() => { void write(); }, Math.max(0, gapMs - (Date.now() - lastAt)));
    },
    flush(log?: RunLog) { if (log) pending = log; return write(); },
  };
}

/** One page's run recorder (FleetRunner): `begin` starts a run (written now, every step as it is), `track` keeps the
 *  newest state (written at most every 2 s), `end` stamps endedAt and writes now. Each returns the log it saved. */
export function runRecorder(save: (log: RunLog) => Promise<void> = saveRunLog) {
  const logger = runLogger(save);
  let meta: RunMeta | null = null;
  let steps: readonly Pick<Step, 'id' | 'title'>[] = [];
  return {
    begin(m: Omit<RunMeta, 'startedAt' | 'endedAt'>, st: readonly Pick<Step, 'id' | 'title'>[], state: PlanState): RunLog {
      meta = { ...m, startedAt: new Date().toISOString() };
      steps = st;
      const log = runLogOf(steps, state, meta);
      void logger.flush(log);
      return log;
    },
    track(state: PlanState) { if (meta) logger.update(runLogOf(steps, state, meta)); },
    end(state: PlanState): RunLog | null {
      if (!meta) return null;
      meta = { ...meta, endedAt: new Date().toISOString() };
      const log = runLogOf(steps, state, meta);
      void logger.flush(log);
      return log;
    },
  };
}

/** Seconds, one unit for the run view's whole Duration column: `0.4 s`, `12.3 s`, `165 s`. Empty before it settled. */
export const durationText = (ms?: number): string =>
  (typeof ms !== 'number' || !Number.isFinite(ms) ? '' : ms < 100_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`);

/** A response body, indented when it is JSON. */
export const prettyBody = (s: string) => { try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; } };

/** The error of a failed step as plain text (the run view's Copy the error). */
export function errorText(st: Pick<RunLogStep, 'title' | 'id' | 'err' | 'msg' | 'startedAt' | 'ms'>): string {
  const e = st.err;
  return [
    `Step ${st.id}: ${st.title}`,
    e?.method || e?.path ? `Request: ${[e.method, e.path].filter(Boolean).join(' ')}` : '',
    typeof e?.status === 'number' ? `HTTP ${e.status}` : '',
    `Error: ${e?.message ?? st.msg ?? 'failed'}`,
    st.startedAt ? `Started: ${st.startedAt}` : '',
    typeof st.ms === 'number' ? `Duration: ${durationText(st.ms)}` : '',
    e?.body ? `\nResponse body (first 2 KB):\n${prettyBody(e.body)}` : '',
  ].filter(Boolean).join('\n');
}

/** The first failed step of a run, if any. */
export const firstFailed = (log: Pick<RunLog, 'steps'>) => log.steps.find((x) => x.status === 'failed');

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** `failed at "Saved search pulse_state": 409 …` · `done` · `done, 2 steps skipped` · `did not finish …`. */
export function runOutcome(log: Pick<RunLog, 'steps' | 'endedAt'>): string {
  const f = firstFailed(log);
  if (f) return `failed at "${f.title}": ${clip(f.err?.message ?? f.msg ?? 'failed', 160)}`;
  if (log.steps.some((x) => x.status === 'running' || x.status === 'waiting')) {
    return log.endedAt ? 'stopped before every step ran' : 'did not finish (the page was closed or reloaded during the run)';
  }
  const skipped = log.steps.filter((x) => x.status === 'skipped' && !x.optional).length;
  return skipped ? `done, ${skipped} ${skipped === 1 ? 'step' : 'steps'} skipped` : 'done';
}

/** `Last deploy 15:16 UTC: failed at "…": …` (the date too when the run was not today, UTC). */
export function lastDeployLine(log: Pick<RunLog, 'startedAt' | 'steps' | 'endedAt'>, nowMs = Date.now()): string {
  const t = Date.parse(log.startedAt);
  if (!Number.isFinite(t)) return `Last deploy: ${runOutcome(log)}`;
  const iso = new Date(t).toISOString();
  const today = new Date(nowMs).toISOString().slice(0, 10) === iso.slice(0, 10);
  return `Last deploy ${today ? '' : `${iso.slice(0, 10)} `}${iso.slice(11, 16)} UTC: ${runOutcome(log)}`;
}
