import { useState } from 'react';
import { Alert, Button, Checkbox, Collapse, Modal, Table, Text, TextField } from '@capra/core';
import { Section } from './ui';
import { api } from '../lib/api';
import type { Step } from '../lib/deploy';
import { removePlan, scanRemoval, type RemovalScan } from '../lib/remove';
import { RunView } from './RunView';
import { laneOf, runLogOf, runRecorder, saveRunLog, type RunLogStep, type RunMeta } from '../lib/runLog';
import { retryLane, runAll, type PlanState } from '../lib/plan';
import { makeSkips } from '../lib/skips';
import { APP_VERSION } from '../lib/appVersion';
import { keptRows, removeLanes, removeSummary, withKept } from '../lib/removeRun';
import { canRemove, demoScan, leftInPlace, removeRows, reviewObjects, type RemoveParts } from '../lib/removeView';
import { cols, rowsOf, vis } from '../lib/table';
import { usePulse } from '../state';

const COLS = ['where', 'text'] as const;
const WARNING = 'Pulse does not undo the Stream removal: to put the route, pack and destination back, deploy again from Setup. '
  + 'The Search removal can be restored from Backups… (a backup is taken first).';

/** Spec 085 D1/D6: Settings → General, last Section. Nothing is read until Remove Pulse… is clicked (no effect reads):
 *  the click runs scanRemoval (GETs only), then opens the confirmation. Remove hands removePlan(scan, parts) to
 *  onConfirm; the run itself (RunView / PlanRunner) is wired by the caller. Demo mode shows the demo fleet, and Remove
 *  stays disabled there. */
export function RemovePulse({ onConfirm }: { onConfirm?: (plan: Step[]) => void }) {
  const { settings, deployments, demo, refresh } = usePulse();
  const [scan, setScan] = useState<RemovalScan>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [parts, setParts] = useState<RemoveParts>({ search: true, stream: true });
  const [text, setText] = useState('');

  async function start() {
    setErr(undefined); setText(''); setParts({ search: true, stream: true });
    if (demo) { setScan(demoScan()); setOpen(true); return; }
    setBusy(true);
    try {
      const groups = (deployments ?? []).map((d) => d.group).filter((g): g is string => typeof g === 'string');
      const s = await scanRemoval({ get: (p) => api(p), deployed: async () => groups },
        { destination: settings.destination, dataset: settings.dataset });
      setScan(s); setOpen(true);
    } catch (e) {
      setErr(`Could not read what Pulse would remove: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setBusy(false); }
  }
  const close = () => { setOpen(false); setText(''); };

  const rows = scan ? removeRows(scan, parts) : [];
  const enabled = canRemove(text, demo, rows.length);
  const confirm = () => {
    if (!scan || !enabled) return;
    const plan = removePlan(scan, parts);
    close();
    onConfirm?.(plan);
    void run(plan, scan, parts);
  };

  // The run: PlanRunner's engine (runAll / retryLane) shown with RunView, saved as runs/last like a deploy run.
  const [run_, setRun] = useState<{ plan: Step[]; scan: RemovalScan; parts: RemoveParts }>();
  const [state, setState] = useState<PlanState>({});
  const [working, setWorking] = useState(false);
  const [meta, setMeta] = useState<RunMeta>();
  const [recorder] = useState(() => {
    let kept: RunLogStep[] = [];
    const r = runRecorder((log) => saveRunLog(withKept(log, kept)));
    return { r, setKept: (k: RunLogStep[]) => { kept = k; } };
  });
  const runPlan = run_?.plan ?? [];
  const keptList = run_ ? keptRows(run_.scan, run_.parts) : [];
  const shown = (st: PlanState, m?: RunMeta) => withKept(runLogOf(runPlan, st, m ?? meta ?? { app: APP_VERSION, startedAt: '' }), keptList);

  async function finish(s: PlanState) {
    const log = recorder.r.end(s);
    if (log) setMeta((() => { const { steps: _s, ...m } = log; void _s; return m; })());
    setState(s);
    await refresh();
  }
  async function run(plan: Step[], sc: RemovalScan, p: RemoveParts) {
    setRun({ plan, scan: sc, parts: p }); setState({}); setWorking(true);
    recorder.setKept(keptRows(sc, p));
    const lanes = removeLanes(sc, p);
    const b = recorder.r.begin({ app: APP_VERSION, trigger: 'Remove Pulse', lanes }, plan, {});
    const { steps: _s, ...m } = b; void _s; setMeta(m);
    try {
      const res = await runAll(plan, {}, setState, makeSkips());
      await finish(res.state);
    } finally { setWorking(false); }
  }
  async function retryFrom(stepId: string) {
    if (working || !run_) return;
    setWorking(true);
    try {
      const res = await retryLane(run_.plan, state, laneOf(stepId), setState, makeSkips(), stepId);
      await finish(res.state);
    } finally { setWorking(false); }
  }
  async function skipStep(stepId: string) {
    if (working || !run_ || state[stepId]?.s !== 'failed') return;
    setWorking(true);
    try {
      const plan = run_.plan;
      const cur = state[stepId];
      const seed: PlanState = { ...state, [stepId]: { ...cur, s: 'skipped', msg: `skipped after an error: ${cur.msg ?? ''}` } };
      setState(seed);
      const lane = laneOf(stepId);
      const i = plan.findIndex((x) => x.id === stepId);
      const nextId = plan.slice(i + 1).find((x) => laneOf(x.id) === lane)?.id;
      const res = nextId ? await retryLane(plan, seed, lane, setState, makeSkips(), nextId) : { state: seed };
      await finish(res.state);
    } finally { setWorking(false); }
  }
  const ended = !!meta?.endedAt && !working;
  const failedAny = runPlan.some((st) => state[st.id]?.s === 'failed');

  return (
    <Section span={12} title="Remove Pulse">
      <div className="stack">
        <Text>Delete Pulse’s saved searches, notifications and lookups, and its Stream route, pack and destination on every group. You confirm what is removed first.</Text>
        <div className="row"><Button variant="secondary" disabled={busy} onClick={() => void start()}>{busy ? 'Reading…' : 'Remove Pulse…'}</Button></div>
        {err && <Alert appearance="danger" layout="inline">{err}</Alert>}
        {run_ && (
          <div className="stack">
            <Text as="h3" variant="heading-xs">Removing Pulse</Text>
            {ended && !failedAny && <Alert appearance="success" title={removeSummary(run_.scan, run_.parts)}>The Pulse records are cleared; other pages show Pulse as not set up.</Alert>}
            {ended && failedAny && <Alert appearance="danger" title="Removal stopped on a failed step">Retry or Skip it from the run below; the other lanes are not affected.</Alert>}
            <RunView log={shown(state)} lanes={removeLanes(run_.scan, run_.parts)} busy={working} onRetry={(id) => void retryFrom(id)} onSkip={(id) => void skipStep(id)} />
          </div>
        )}
      </div>
      {scan && (
        <Modal isOpen={open} size="lg" title="Remove Pulse from this environment?" onClose={close} onConfirm={confirm}
          footer={(
            <div className="row">
              <Button variant="secondary" onClick={close}>Cancel</Button>
              <Button variant="primary" disabled={!enabled} onClick={confirm}>Remove</Button>
            </div>
          )}>
          <div className="stack">
            {demo && <Text>Demo data — open Pulse in Cribl to remove it. Remove is disabled in demo mode.</Text>}
            <div className="row">
              <Checkbox checked={parts.search} onChange={(e) => setParts({ ...parts, search: e.target.checked })}>Search</Checkbox>
              <Checkbox checked={parts.stream} onChange={(e) => setParts({ ...parts, stream: e.target.checked })}>Stream</Checkbox>
            </div>
            {rows.length
              ? <Table density="compact" appearance="flat" aria-label="What is removed"
                  items={rowsOf(rows.map((r, i) => ({ id: i, where: r.where, text: r.text })), [...COLS])}
                  visibleColumns={vis([...COLS])}
                  columns={cols([{ id: 'where', label: 'Where' }, { id: 'text', label: 'What is removed' }])} />
              : <Text color="subtle">Nothing selected: tick Search, Stream or both.</Text>}
            <Collapse title="Review every object">
              <div className="stack-sm">
                {reviewObjects(scan, parts).map((o) => (
                  <Text key={o.where} variant="body-sm-normal">{`${o.where}: ${o.ids.length ? o.ids.join(', ') : 'nothing to delete'}`}</Text>
                ))}
              </div>
            </Collapse>
            <div className="stack-sm">
              <Text variant="body-sm-semibold">Left in place</Text>
              {leftInPlace(scan).map((l) => <Text key={l} variant="body-sm-normal">{l}</Text>)}
            </div>
            <Alert appearance="warning" title="Stream removal is not undone by Pulse">{WARNING}</Alert>
            <TextField label="Type remove pulse to confirm" value={text} onChange={setText} />
          </div>
        </Modal>
      )}
    </Section>
  );
}
