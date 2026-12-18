import { useState, type ReactNode } from 'react';
import { Alert, Button, Modal, Table, Text } from '@capra/core';
import type { Step } from '../lib/deploy';
import type { Lane } from '../lib/fleetPlan';
import { laneViews, runEnded } from '../lib/fleetRun';
import { cols, rowsOf, vis } from '../lib/table';
import { retryLane, runAll, skipLane, type PlanState } from '../lib/plan';
import { makeSkips, type Skips } from '../lib/skips';
import { runLogOf, runRecorder, type RunLog, type RunMeta } from '../lib/runLog';
import { APP_VERSION } from '../lib/appVersion';

const CONFIRM_COLS = ['where', 'text'] as const;
const FAIL_BODY = 'A failed group stops on its own; the others carry on. Stream keeps every commit, so a group can be reverted from its commit history.';

/** Title for the deploy confirmation from lanes that actually have steps (not unticked / unchanged). */
function deployConfirmTitle(lanes: Lane[]): string {
  const groups = lanes.filter((l) => l.id !== 'search' && l.id !== 'shared' && l.steps.length > 0).length;
  const search = lanes.some((l) => l.id === 'search' && l.steps.length > 0);
  if (groups > 0 && search) {
    return `Deploy Pulse to ${groups} worker group${groups === 1 ? '' : 's'} and Cribl Search?`;
  }
  if (groups > 0) return `Deploy Pulse to ${groups} worker group${groups === 1 ? '' : 's'}?`;
  if (search) return 'Deploy Cribl Search?';
  return 'Deploy everything?';
}

type Views = ReturnType<typeof laneViews>;
type Actions = {
  retry: (laneId: string) => Promise<void>;
  skip: (laneId: string) => void;
  /** A run or a retry is in progress: start nothing else (Deploy everything, Retry, Skip) until it settles. */
  busy: boolean;
  /** Spec 062 D1: the run view's rows. The plan with every step waiting before a run, the live state after one. */
  log: RunLog;
  /** Retry from here: the step's lane runs again from that step (failed and skipped steps, then the record). */
  retryFrom: (stepId: string) => Promise<void>;
  /** Skip on a failed row: the step is marked skipped and its lane carries on from the next step. */
  skipStep: (stepId: string) => Promise<void>;
  /** The first failed step of a lane, while it is failed: the card's `failed at "<step>": <message>`. */
  failure: (laneId: string) => { id: string; title: string; msg: string } | undefined;
};

/** One confirmation for a fleet plan, then per-lane progress with Retry and Skip on a failed lane. */
export function FleetRunner({
  lanes, steps, rows, open, onClose, onDone, onSettle, onEnded, onPhase, onStart, status: seed = {}, demo = false, onDemoDeploy, notes = [], intro, onReviewAll, onDetails, onRunLog, children,
}: {
  /** Spec 062 D1: opens the run view at a step (a failed lane's `failed at … — details` link). */
  onDetails?: (stepId: string) => void;
  /** Spec 062 D3: the run log as it is saved (start, steps settling, end), for the page's Last deploy line. */
  onRunLog?: (log: RunLog) => void;
  /** Spec 043 §4/§6: lines above the warning (the backup, the commit history, resuming alerting, open incidents). */
  notes?: string[];
  /** Spec 044 D7: a first page of the same Modal (the load choice). While set, the Modal shows it with Next instead of the plan. */
  intro?: { title: string; body: ReactNode; onNext: () => void | Promise<void>; nextDisabled?: boolean };
  /** Spec 043 §4: Review every change, opens the review Drawer. */
  onReviewAll?: () => void;
  /** Demo data: the confirmation shows a disabled Deploy and never runs anything. */
  demo?: boolean;
  /** Demo only (spec 081 F6): "Deploy on demo data" records the chosen period in page memory (no request, no plan run). */
  onDemoDeploy?: () => void;
  lanes: Lane[];
  steps: Step[];
  rows: { where: string; text: string }[];
  open: boolean;
  onClose: () => void;
  /** A run starts (Deploy, Retry): the page opens the live run view (spec 065: deploying in front of the user). */
  onStart?: () => void;
  onDone?: () => void;
  /** Rebuilds the plan after a run that left nothing to Retry. The lane phases clear once it resolves (kept if it rejects). */
  onSettle?: () => Promise<unknown>;
  /** Spec 089 D3: a run (or Retry, Skip) ended with nothing left to Retry. Not called while a lane is failed. */
  onEnded?: () => void;
  onPhase?: (state: PlanState) => void;
  /** Initial plan state, so a lane that is already failed can offer Retry and Skip on the first render. */
  status?: PlanState;
  children: (views: Views, actions: Actions) => ReactNode;
}) {
  const [state, setState] = useState<PlanState>(seed);
  // Step functions from the confirmed run. refresh() after onDone rebuilds the steps prop.
  const [confirmed, setConfirmed] = useState<Step[] | null>(null);
  // True while a Deploy everything run or a lane retry is in progress.
  const [busy, setBusy] = useState(false);
  // Spec 043 §6: Skip on a skippable step (the rollup backfill) while its run is in progress. One per run or retry.
  const [skips, setSkips] = useState<Skips>(() => makeSkips());
  const views = laneViews(lanes, steps, state);
  const ran = confirmed ?? steps;
  // Spec 043 §6: while a run is in progress, a skippable step not yet finished offers its own Skip.
  const skippable = busy ? ran.filter((st) => st.skippable && (!state[st.id] || state[st.id].s === 'pending' || state[st.id].s === 'running') && !skips.requested(st.id)) : [];

  // Spec 062 D3: the run log (app KV runs/last), written when a run starts (every step waiting), as its steps settle
  // (at most every 2 s, runLogger) and when it ends. Retry, Retry from here and Skip a step start a new run, so the
  // failed one moves to runs/prev; Skip on a lane only updates the current one.
  const [recorder] = useState(() => runRecorder());
  const [runMeta, setRunMeta] = useState<RunMeta | null>(null);
  const laneTitles = lanes.map((l) => ({ id: l.id, title: l.title || l.id }));
  const saved = (log: RunLog | null) => {
    if (!log) return;
    const { steps: _steps, ...m } = log;
    void _steps;
    setRunMeta(m);
    onRunLog?.(log);
  };
  const begin = (trigger: string, st: Step[], s: PlanState) => saved(recorder.begin({ app: APP_VERSION, trigger, lanes: laneTitles }, st, s));
  const track = (s: PlanState) => recorder.track(s);
  const end = (s: PlanState) => saved(recorder.end(s));

  const publish = (next: PlanState) => { setState(next); onPhase?.(next); track(next); };
  const laneOfStep = (id: string) => lanes.find((l) => id.startsWith(`${l.id}/`) || l.steps.some((x) => x.id === id))?.id ?? '';
  const failure = (laneId: string) => {
    if (views.find((v) => v.id === laneId)?.phase !== 'failed') return undefined;
    const st = ran.find((x) => laneOfStep(x.id) === laneId && state[x.id]?.s === 'failed');
    return st ? { id: st.id, title: st.title, msg: state[st.id]?.err?.message ?? state[st.id]?.msg ?? '' } : undefined;
  };
  const log = runMeta && Object.keys(state).length ? runLogOf(ran, state, runMeta) : runLogOf(steps, {}, { app: APP_VERSION, startedAt: '', lanes: laneTitles });

  /**
   * After onDone. Once no lane is failed (nothing left to Retry) and onSettle has rebuilt the plan,
   * the lane phases go, so each row shows what the rebuilt plan says (up to date, pack, dest, route).
   * Only this run's final state is cleared: a run started meanwhile published a new object.
   */
  function settle(runLanes: Lane[], runSteps: Step[], final: PlanState) {
    setState(final);
    onDone?.();
    if (!runEnded(runLanes, runSteps, final)) return;
    onEnded?.();
    void Promise.resolve(onSettle?.()).then(() => {
      setState((cur) => (cur === final ? {} : cur));
      setConfirmed((cur) => (cur === runSteps ? null : cur));
    }, () => undefined);
  }

  /**
   * One run at a time: a run or a retry holds `busy` until it settles. The buttons are disabled
   * while it is set, and a call from this render while busy does nothing. A click's setBusy(true)
   * is flushed before the next click, so a double click cannot start two.
   */
  async function exclusive(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
    }
  }

  function confirm() {
    // Close even when no step is recorded, and do not leave that run latched: the next
    // Deploy everything on this page has to be able to open the modal again.
    onClose();
    onStart?.();
    return exclusive(async () => {
      // Every confirm starts from nothing: an empty plan never reaches runAll's onChange, so the
      // previous run's phases (and its Retry/Skip) would otherwise stay on screen.
      setState({});
      setConfirmed(steps);
      const sk = makeSkips();
      setSkips(sk);
      begin('Deploy everything', steps, {});
      const result = await runAll(steps, {}, publish, sk);
      onPhase?.(result.state);
      end(result.state);
      settle(lanes, steps, result.state);
    });
  }
  function retry(laneId: string) {
    onStart?.();
    return exclusive(async () => {
      const sk = makeSkips();
      setSkips(sk);
      begin(`Retry ${laneId}`, ran, state);
      const result = await retryLane(ran, state, laneId, publish, sk);
      onPhase?.(result.state);
      end(result.state);
      settle(lanes, ran, result.state);
    });
  }
  function skip(laneId: string) {
    if (busy) return;
    const next = skipLane(ran, state, laneId, publish);
    onPhase?.(next);
    end(next);
    settle(lanes, ran, next);
  }
  /** Retry from here (run view): that step's lane runs again from the step on. */
  function retryFrom(stepId: string) {
    return exclusive(async () => {
      const lane = laneOfStep(stepId);
      const sk = makeSkips();
      setSkips(sk);
      begin(`Retry from "${ran.find((x) => x.id === stepId)?.title ?? stepId}"`, ran, state);
      const result = await retryLane(ran, state, lane, publish, sk, stepId);
      onPhase?.(result.state);
      end(result.state);
      settle(lanes, ran, result.state);
    });
  }
  /** Skip on a failed row: marked skipped (its error kept), then its lane carries on from the next step. */
  function skipStep(stepId: string) {
    return exclusive(async () => {
      const cur = state[stepId];
      if (cur?.s !== 'failed') return;
      const lane = laneOfStep(stepId);
      const seed: PlanState = { ...state, [stepId]: { ...cur, s: 'skipped', msg: `skipped after an error: ${cur.msg ?? ''}` } };
      const i = ran.findIndex((x) => x.id === stepId);
      const nextId = ran.slice(i + 1).find((x) => laneOfStep(x.id) === lane)?.id;
      const sk = makeSkips();
      setSkips(sk);
      begin(`Skip "${ran[i]?.title ?? stepId}"`, ran, seed);
      publish(seed);
      const result = nextId ? await retryLane(ran, seed, lane, publish, sk, nextId) : { failed: [], state: seed };
      onPhase?.(result.state);
      end(result.state);
      settle(lanes, ran, result.state);
    });
  }

  return (
    <>
      {children(views, { retry, skip, busy, log, retryFrom, skipStep, failure })}
      {views.map((view) => view.retry ? (
        <span key={view.id}>
          {/* Spec 062 D1: the Search lane shows this on its card; a group lane here, next to its Retry and Skip. */}
          {view.id !== 'search' && onDetails && (() => { const f = failure(view.id); return f ? (
            <Button size="sm" variant="tertiary" onClick={() => onDetails(f.id)}>{`${view.name} failed at "${f.title}": ${f.msg.slice(0, 160)} — details`}</Button>) : null; })()}
          <Button variant="primary" disabled={busy} onClick={() => { void retry(view.id); }}>{`Retry ${view.name}`}</Button>
          <Button variant="secondary" disabled={busy} onClick={() => skip(view.id)}>{`Skip ${view.name}`}</Button>
        </span>
      ) : null)}
      {skippable.map((st) => (
        <span key={`${st.id}-skip`} className="row">
          <Text variant="body-sm-normal">{`${st.title}. Skip: ${st.skippable}.`}</Text>
          <Button size="sm" variant="secondary" onClick={() => { skips.request(st.id); setState((cur) => ({ ...cur })); }}>Skip</Button>
        </span>
      ))}
      <Modal isOpen={open} title={intro ? intro.title : deployConfirmTitle(lanes)} confirmButtonText={intro ? 'Next' : 'Deploy'} cancelButtonText="Cancel"
        footer={intro ? (
          <div className="row">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button variant="primary" disabled={intro.nextDisabled} onClick={() => { void intro.onNext(); }}>Next</Button>
          </div>
        ) : demo ? (
          <div className="row">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            {onDemoDeploy && <Button variant="secondary" onClick={onDemoDeploy}>Deploy on demo data</Button>}
            <Button variant="primary" disabled>Deploy</Button>
          </div>
        ) : undefined}
        onConfirm={() => (intro ? (intro.nextDisabled ? undefined : intro.onNext()) : confirm())} onClose={onClose}>
        {intro ? intro.body : <>
        <Text>These changes are written to Cribl configuration. Each group is committed and deployed to its workers.</Text>
        <Table density="compact" appearance="flat" aria-label="Deploy confirmation"
          items={rowsOf(rows.map((row, i) => ({ id: i, where: row.where, text: row.text })), [...CONFIRM_COLS])}
          visibleColumns={vis([...CONFIRM_COLS])}
          columns={cols([
            { id: 'where', label: 'Where' },
            { id: 'text', label: 'What changes' },
          ])} />
        {onReviewAll && <div className="row"><Button size="sm" variant="tertiary" onClick={onReviewAll}>Review every change</Button></div>}
        {notes.map((n) => <Text key={n} variant="body-sm-normal">{n}</Text>)}
        <Alert appearance="warning" title="Overwrites are not undone automatically">{FAIL_BODY}</Alert>
        {demo && <Text>Demo data {'—'} open Pulse in Cribl to deploy.</Text>}
        </>}
      </Modal>
    </>
  );
}
