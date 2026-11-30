/* Spec 016: the plan engine behind PlanRunner — pure (no React), so the gate can drive it against a fake Cribl.
   A failed step stops the plan; the caller can then retry it, skip it and carry on, or restart from step 1. */
import { ApiError } from './api';
import type { Step } from './deploy';
import { makeSkips, type Skips } from './skips';

export type Status = 'pending' | 'running' | 'done' | 'failed' | 'skipped';
/** `optional`: a skippable step (Step.skippable) that was skipped or failed. That is fine: it blocks nothing, does not
 *  fail the plan, and is not a cause to fix (spec 043 §6, the rollup backfill). */
/** Spec 062 D2: what a failed step threw. From an ApiError: the request (method, path), the HTTP status and the first
 *  2 KB of the response body. */
export type StepError = { name: string; message: string; method?: string; path?: string; status?: number; body?: string };
/** `startedAt` (ISO) and `ms` (spec 062 D2): when the step started and how long it took, once it settled. */
export type StepState = { s: Status; msg?: string; log?: string; optional?: true; startedAt?: string; ms?: number; err?: StepError };
export type PlanState = Record<string, StepState>;

/** A skipped step the user has to look at (not an optional one). */
export const needsAttention = (x: StepState | undefined) => x?.s === 'skipped' && !x.optional;

/** The first skipped or failed step that `st` needs, if any. Unknown ids are ignored, so a shared step (the route) can
 *  need a step that only the full plan has (the destination). An optional skipped step blocks nothing. */
export const blockedBy = (st: Step, steps: Step[], state: PlanState) =>
  steps.find((d) => st.needs?.includes(d.id) && (!st.always || d.gate) && (needsAttention(state[d.id]) || state[d.id]?.s === 'failed'));

export { makeSkips, type Skips };

const skippedByUser = (st: Step): StepState => ({ s: 'skipped', optional: true, msg: `skipped: ${st.skippable}` });

/** Runs one step: done, failed, or (a skippable step) skipped by the user / failed without failing the plan. */
async function runOne(st: Step, put: (id: string, v: StepState) => void, skips?: Skips): Promise<boolean> {
  if (st.skippable && skips?.requested(st.id)) { put(st.id, skippedByUser(st)); return true; }
  const t0 = Date.now();
  const startedAt = new Date(t0).toISOString();
  const timed = (v: StepState): StepState => ({ ...v, startedAt, ms: Math.max(0, Date.now() - t0) });
  put(st.id, { s: 'running', startedAt });
  try {
    if (st.skippable && skips) {
      const work = st.run();
      work.catch(() => undefined); // still running in the background after a Skip: its result is no longer awaited
      const r = await Promise.race([work.then((m) => ({ m })), skips.wait(st.id).then(() => null)]);
      put(st.id, timed(r ? { s: 'done', msg: r.m } : skippedByUser(st)));
    } else put(st.id, timed({ s: 'done', msg: await st.run() }));
    return true;
  } catch (e) {
    const f = timed(failState(st, e));
    if (st.skippable) { put(st.id, { ...f, s: 'skipped', optional: true, msg: `failed, skipped: ${f.msg} (${st.skippable})` }); return true; }
    put(st.id, f);
    return false;
  }
}

/** The state of the steps before index `i`, as the next run starts from it. */
export const stateBefore = (steps: Step[], state: PlanState, i: number): PlanState =>
  Object.fromEntries(steps.slice(0, i).flatMap((st) => (state[st.id] ? [[st.id, state[st.id]]] : [])));

/** Run steps[from..] on top of `seed`. Returns the index of the step that failed, or -1 when the plan got to the end. */
export async function runSteps(steps: Step[], from: number, seed: PlanState, onChange: (s: PlanState) => void, skips?: Skips): Promise<{ failedAt: number; state: PlanState }> {
  const state: PlanState = { ...seed };
  const put = (id: string, v: StepState) => { state[id] = v; onChange({ ...state }); };
  for (let i = from; i < steps.length; i++) {
    const st = steps[i];
    const dep = blockedBy(st, steps, state);
    if (dep) { put(st.id, { s: 'skipped', msg: `skipped: needs “${dep.title}”` }); continue; }
    if (!(await runOne(st, put, skips))) {
      // Spec 062 D4: an `always` step (the Search record) still runs after the failure; the plan stops at `i`.
      for (const later of steps.slice(i + 1).filter((x) => x.always)) {
        const dep = blockedBy(later, steps, state);
        if (dep) put(later.id, { s: 'skipped', msg: `skipped: needs “${dep.title}”` });
        else await runOne(later, put, skips);
      }
      return { failedAt: i, state };
    }
  }
  return { failedAt: -1, state };
}

/** Retry: run again from the failed step. */
export const retryFrom = (steps: Step[], state: PlanState, failedAt: number, onChange: (s: PlanState) => void, skips?: Skips) =>
  runSteps(steps, failedAt, stateBefore(steps, state, failedAt), onChange, skips);

/** Skip: mark the failed step skipped (its error kept) and carry on with the next one. */
export function skipFrom(steps: Step[], state: PlanState, failedAt: number, onChange: (s: PlanState) => void, skips?: Skips) {
  const st = steps[failedAt];
  const seed = { ...stateBefore(steps, state, failedAt), [st.id]: { ...state[st.id], s: 'skipped' as const, msg: `skipped after an error: ${state[st.id]?.msg ?? ''}` } };
  return runSteps(steps, failedAt + 1, seed, onChange, skips);
}

/** Restart: every step again, from step 1. */
export const restart = (steps: Step[], onChange: (s: PlanState) => void, skips?: Skips) => runSteps(steps, 0, {}, onChange, skips);

function failState(st: Step, e: unknown): StepState {
  const msg = e instanceof Error ? e.message : String(e);
  const log = `Step ${st.id}: ${st.title}\n${new Date().toISOString()}\n\n` +
    (e instanceof ApiError ? e.detail : e instanceof Error ? (e.stack ?? msg) : msg);
  return { s: 'failed', msg, log, err: stepError(e) };
}

/** Spec 062 D2: the error a step threw, as data. The body is cut at 2 KB. */
export const ERR_BODY_MAX = 2048;
export function stepError(e: unknown): StepError {
  // By shape too: a copy of the class bundled elsewhere (the gate loads modules one by one) is still an ApiError.
  const a = e as Partial<ApiError> | null;
  if (e instanceof ApiError || (e instanceof Error && typeof a?.status === 'number' && typeof a?.path === 'string')) {
    const x = e as ApiError;
    return { name: 'ApiError', message: x.message, ...(x.method ? { method: x.method } : {}), path: x.path, status: x.status,
      ...(typeof x.body === 'string' && x.body ? { body: x.body.slice(0, ERR_BODY_MAX) } : {}) };
  }
  if (e instanceof Error) return { name: e.name || 'Error', message: e.message };
  return { name: 'Error', message: String(e) };
}

/** Runs every step. A failed step is marked failed and the run carries on; blocked steps are skipped. */
export async function runAll(steps: Step[], seed: PlanState, onChange: (s: PlanState) => void, skips?: Skips): Promise<{ failed: string[]; state: PlanState }> {
  const state: PlanState = { ...seed };
  const failed: string[] = [];
  const put = (id: string, v: StepState) => { state[id] = v; onChange({ ...state }); };
  for (const st of steps) {
    const dep = blockedBy(st, steps, state);
    if (dep) { put(st.id, { s: 'skipped', msg: `skipped: needs “${dep.title}”` }); continue; }
    if (!(await runOne(st, put, skips))) failed.push(st.id);
  }
  return { failed, state };
}

const lanePrefix = (lane: string) => `${lane}/`;

/** Re-runs failed and skipped steps in one lane; done steps of that lane are not run again. `from` (spec 062 D1,
 *  Retry from here): only the steps from that step id on are considered. An `always` step (the Search record) runs
 *  again whenever this retry ran a step of the lane, or when it did not finish itself. */
export async function retryLane(steps: Step[], state: PlanState, lane: string, onChange: (s: PlanState) => void, skips?: Skips,
  from?: string): Promise<{ failed: string[]; state: PlanState }> {
  const next: PlanState = { ...state };
  const failed: string[] = [];
  const put = (id: string, v: StepState) => { next[id] = v; onChange({ ...next }); };
  const prefix = lanePrefix(lane);
  const start = from ? Math.max(0, steps.findIndex((st) => st.id === from)) : 0;
  let ran = false;
  for (const st of steps.slice(start)) {
    if (!st.id.startsWith(prefix)) continue;
    const cur = next[st.id]?.s;
    if (st.always) {
      if (!ran && (cur === 'done' || cur === undefined)) continue;
      const dep = blockedBy(st, steps, next);
      if (dep) put(st.id, { s: 'skipped', msg: `skipped: needs “${dep.title}”` });
      else if (!(await runOne(st, put, skips))) failed.push(st.id);
      continue;
    }
    if (cur === 'done') continue;
    if (cur !== 'failed' && cur !== 'skipped') continue;
    if (next[st.id]?.optional) continue; // a skipped backfill is fine: Retry does not run it again
    const dep = blockedBy(st, steps, next);
    if (dep) { put(st.id, { s: 'skipped', msg: `skipped: needs “${dep.title}”` }); continue; }
    ran = true;
    if (!(await runOne(st, put, skips))) failed.push(st.id);
  }
  return { failed, state: next };
}

/** Marks every not-done step in the lane skipped; runs nothing. */
export function skipLane(steps: Step[], state: PlanState, lane: string, onChange: (s: PlanState) => void): PlanState {
  const next: PlanState = { ...state };
  const prefix = lanePrefix(lane);
  for (const st of steps) {
    if (!st.id.startsWith(prefix)) continue;
    const cur = next[st.id]?.s;
    if (cur === 'done') continue;
    const prev = next[st.id];
    const msg = cur === 'failed' ? `skipped after an error: ${prev?.msg ?? ''}` : `skipped: ${st.title}`;
    next[st.id] = { ...prev, s: 'skipped', msg };
    onChange({ ...next });
  }
  return next;
}
