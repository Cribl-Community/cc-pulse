import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Button, Modal, Table, Tag, Text } from '@capra/core';
import { ReloadOutlined } from '@capra/icons';
import { runSearch } from '../lib/api';
import { extendedEndS, extendPlan, listenPlan, LISTEN_KEY, measurePlan, saveListenWindow, type Step } from '../lib/deploy';
import { listenQuery, listenReady, PROBE_EXTEND_MIN, sourceKeys, splitListenRows, type ProbeRow, type SourceTotal } from '../lib/keyProbe';
import { canExtend, canStart, keysNaming, startMode, listenFlags, listenGroups, listenLine, listenProgress, newListenWindow, perMinute, startAutoRefresh, updatedAgo, type ListenWin } from '../lib/listenStep';
import { runSteps, type PlanState } from '../lib/plan';
import type { AppSettings } from '../lib/settings';
import { Section } from './ui';
import { cols, rowsOf, vis } from '../lib/table';

export type ListenTarget = { group: string; inputs: string[] };
type Ask = null | 'listen' | 'extend';
const COLS = ['input', 'group', 'perMin', 'keys', 'status'];

/** The steps of one Listen plan over every ticked group (each with its own sources): the shared Lake dataset step
 *  once at the start, one listen-window step at the end. */
function listenSteps(targets: ListenTarget[], settings: AppSettings, nowS: number): Step[] {
  const all = targets.map((t) => listenPlan([t.group], t.inputs, settings, { nowS }));
  const windowStep = all[0]?.find((st) => st.id === 'listen-window');
  const datasetStep = all[0]?.find((st) => st.id === 'dataset');
  const w = newListenWindow(nowS, targets.map((t) => t.group));
  // The window also names the groups, so a reload (where nothing is ticked yet) resumes on them.
  const keep: Step[] = windowStep ? [{ ...windowStep, run: async () => { await saveListenWindow(w); return `${w.startS} to ${w.endS}`; } }] : [];
  return [...(datasetStep ? [datasetStep] : []), ...all.flatMap((p) => p.filter((st) => st.id !== 'listen-window' && st.id !== 'dataset')), ...keep];
}

/**
 * Spec 080 D6, step 2 of the Setup guide (mockup A). Runs the Stream-only Listen plan behind a confirmation, then shows
 * per source the events/min, the keys that name senders and the early flags. Refresh runs the probe (one ad-hoc
 * search); while the step is open it refreshes itself every PROBE_REFRESH_S. Next waits for listenReady.
 * The window comes from KV setup/listen (`win`, read by Setup), so a reload resumes here.
 */
export function SetupListen({ demo, settings, targets, win, onWin, readWin, nav }: {
  demo: boolean; settings: AppSettings; targets: ListenTarget[]; win: ListenWin | null; onWin: (w: ListenWin) => void;
  /** Reads KV setup/listen (a GET). */
  readWin: () => Promise<ListenWin | null>;
  nav: (o: { nextDisabled: boolean }) => ReactNode;
}) {
  const [rows, setRows] = useState<ProbeRow[]>([]);
  const [totals, setTotals] = useState<SourceTotal[]>([]);
  const [updatedMs, setUpdatedMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [ask, setAsk] = useState<Ask>(null);
  const [plan, setPlan] = useState<{ kind: 'listen' | 'extend'; steps: Step[]; state: PlanState; failed?: string } | null>(null);
  const alive = useRef(true);
  const ticked = targets.map((t) => t.group);
  const groups = win ? listenGroups(win, ticked) : ticked;
  const nowS = Math.floor(nowMs / 1000);

  const refresh = async () => {
    if (!win || demo) return;
    setLoading(true);
    try {
      const end = Math.min(Math.floor(Date.now() / 1000) + 60, win.endS + 60);
      const res = splitListenRows(await runSearch(listenQuery(settings.dataset, win.startS, end), String(win.startS - 60), String(end), 120_000, 10_000));
      if (!alive.current) return;
      setRows(res.rows); setTotals(res.totals); setUpdatedMs(Date.now()); setErr('');
    } catch (e) {
      if (alive.current) setErr(`Could not read what Pulse has heard: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      if (alive.current) setLoading(false);
    }
  };
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    alive.current = true;
    if (demo) void import('../lib/demo').then((d) => { if (alive.current) { const r = d.probeResult(); setRows(r.rows as unknown as ProbeRow[]); setTotals(r.totals as unknown as SourceTotal[]); setUpdatedMs(Date.now()); } });
    // D11: a reload resumes from KV setup/listen. A window already in hand (just started, or read before) is kept.
    if (!demo && !win) void readWin().then((w) => {
      if (alive.current && w && typeof w.startS === 'number' && typeof w.endS === 'number') onWin(w);
    }, () => undefined);
    return () => { alive.current = false; };
  }, []); // eslint-disable-line
  // "Updated N s ago" and Next follow the clock.
  useEffect(() => { const t = setInterval(() => setNowMs(Date.now()), 1000); return () => clearInterval(t); }, []);
  // The probe: now, then every PROBE_REFRESH_S while the step is open (the teardown clears the timer on unmount).
  useEffect(() => (win && !demo ? startAutoRefresh(() => { void refreshRef.current(); }) : undefined), [win?.startS, win?.endS, demo]); // eslint-disable-line

  // A new window: none yet, or the one in KV has ended (an old Listen window or one from Measure keys). Extending an
  // ended window would set PULSE_PROBE_UNTIL in the past, so the step starts a new one instead.
  const ended = !!win && nowS >= win.endS;
  const mode = startMode(win, ticked);
  const startGroups = mode === 'listen' ? ticked : groups;

  const run = async (kind: 'listen' | 'extend') => {
    setAsk(null);
    const startS = Math.floor(Date.now() / 1000);
    const steps = kind === 'extend' ? extendPlan(groups, { window: win ?? undefined })
      : mode === 'listen' ? listenSteps(targets, settings, startS) : measurePlan(startGroups, { nowS: startS });
    setPlan({ kind, steps, state: {} });
    const r = await runSteps(steps, 0, {}, (state) => { if (alive.current) setPlan((p) => (p ? { ...p, state } : p)); });
    if (!alive.current) return;
    if (r.failedAt >= 0) { setPlan((p) => (p ? { ...p, failed: steps[r.failedAt].title } : p)); return; }
    setPlan(null);
    onWin(kind === 'listen' ? newListenWindow(startS, startGroups) : { ...win!, endS: extendedEndS(win!) });
  };

  const sources = sourceKeys(rows, totals, {});
  const ready = !!win && listenReady(win.startS, nowS, totals);
  const items = sources.map((s) => ({ id: `${s.worker_group}/${s.input}`, input: s.input, group: s.worker_group, perMin: perMinute(s.events, s.slots).toLocaleString(),
    keys: keysNaming(s), status: listenFlags(s) }));
  const running = !!plan && !plan.failed && Object.values(plan.state).length < plan.steps.length;

  return (
    <>
      <Section span={12} title="Listen" description="Pulse is installed on the worker groups you chose, in listen mode. For 5 minutes it tries every sender key on the events it really receives and counts the senders each key gives. Nothing alerts yet and no Search job runs on a schedule. You can close this tab: listening stops by itself.">
        <div className="stack">
          {demo && <Alert appearance="info" title="Demo">The demo has no Cribl behind it, so these are canned counts for six sources. Go on to the next step.</Alert>}
          {!demo && canStart(win, nowS) && !plan && (
            <Alert appearance="info" title={ended ? 'Listen again' : 'Start listening'} action={startGroups.length ? { label: 'Start listening…', onClick: () => setAsk('listen') } : undefined}>
              {!startGroups.length ? 'Tick at least one worker group in the previous step first.'
                : `${ended ? 'Listening has stopped. To hear more, start a new 5-minute window. ' : ''}${mode === 'listen'
                  ? `Pulse installs its pack and route on ${startGroups.join(', ')} in listen mode for 5 minutes.`
                  : `Pulse turns listen mode back on for 5 minutes on ${startGroups.join(', ')}.`} No saved search, alert or roll call is deployed yet.`}
            </Alert>)}
          {plan && (
            <Alert appearance={plan.failed ? 'danger' : 'info'} title={plan.failed ? `Failed at "${plan.failed}"` : plan.kind === 'listen' ? 'Starting to listen…' : 'Listening longer…'}
              action={plan.failed ? { label: 'Try again', onClick: () => setAsk(plan.kind) } : undefined}>
              <ol className="plan">
                {plan.steps.map((st) => <li key={st.id}><Text variant="body-sm-normal">{`${st.title}: ${plan.state[st.id]?.s ?? 'waiting'}${plan.state[st.id]?.msg ? ` (${plan.state[st.id]?.msg})` : ''}`}</Text></li>)}
              </ol>
            </Alert>)}
          {(win || demo) && <>
            {win && !demo && <div className="setup-listen-bar">
              <div className="stack-sm">
                <Text variant="body-sm-semibold">{listenLine(win, nowS, groups)}</Text>
                <div className="setup-listen-progress" role="progressbar" aria-label="Listen window" aria-valuenow={listenProgress(win, nowS)} aria-valuemin={0} aria-valuemax={100}>
                  <i style={{ width: `${listenProgress(win, nowS)}%` }} />
                </div>
                {ready && nowS < win.endS && <Text variant="body-sm-normal" color="subtle">You can go to the next step now; more minutes give steadier counts.</Text>}
              </div>
              <span className="sp" />
              {canExtend(win, nowS) && <Button variant="tertiary" disabled={running} onClick={() => setAsk('extend')}>{`Listen ${PROBE_EXTEND_MIN} min more`}</Button>}
              <Text variant="body-sm-normal" color="subtle">{updatedMs ? updatedAgo(updatedMs, nowMs) : loading ? 'Reading…' : 'Not read yet'}</Text>
              <Button variant="secondary" leadingIcon={ReloadOutlined} pending={loading} onClick={() => { void refresh(); }}>Refresh</Button>
            </div>}
            {err && <Alert appearance="danger" title="Refresh failed">{err}</Alert>}
            <Table density="compact" appearance="flat" aria-label="Sources heard" items={rowsOf(items, COLS)} visibleColumns={vis(COLS)} isLoading={loading && !updatedMs}
              columns={cols([
                { id: 'input', label: 'Source' },
                { id: 'group', label: 'Worker group' },
                { id: 'perMin', label: 'Events / min' },
                { id: 'keys', label: 'Keys that name senders' },
                { id: 'status', label: 'Status', render: (v: ReturnType<typeof listenFlags>) => (
                  <div className="row">{(Array.isArray(v) ? v : []).map((f) => <Tag key={f.label} color={f.tone === 'warning' ? 'warning' : 'default'}>{f.label}</Tag>)}</div>) },
              ])} />
            {!items.length && updatedMs && <Text variant="body-sm-normal" color="subtle">No source heard yet. Workers send their first probe rows within a minute.</Text>}
          </>}
        </div>
      </Section>
      <Modal isOpen={ask === 'listen'} title={`Listen on ${startGroups.length} worker group${startGroups.length === 1 ? '' : 's'}?`} size="md"
        confirmButtonText="Start listening" onConfirm={() => { void run('listen'); }} onClose={() => setAsk(null)}>
        <div className="stack-sm">
          <Text>{mode === 'listen'
            ? `Pulse installs or upgrades its pack, creates the Lake dataset ${settings.dataset} and the destination ${settings.destination} if they are missing, sets its route at the top of the routing table and turns listen mode on for 5 minutes, then commits and deploys: ${startGroups.join(', ')}.`
            : `Pulse sets the pack variables PULSE_PROBE_UNTIL (now + 5 minutes) and PULSE_PROBE_RULES, then commits and deploys: ${startGroups.join(', ')}. The pack and route already there are left as they are.`}</Text>
          <Text>No saved search, alert or roll call is deployed. The pack variables change on these groups; overwrites are not undone automatically.</Text>
          <Text variant="body-sm-normal" color="subtle">{`The listen window is kept in app KV ${LISTEN_KEY}.`}</Text>
        </div>
      </Modal>
      <Modal isOpen={ask === 'extend'} title={`Listen ${PROBE_EXTEND_MIN} min more?`} size="md"
        confirmButtonText={`Listen ${PROBE_EXTEND_MIN} min more`} onConfirm={() => { void run('extend'); }} onClose={() => setAsk(null)}>
        <Text>{`Pulse sets the pack variable PULSE_PROBE_UNTIL ${win ? `to ${new Date(extendedEndS(win) * 1000).toISOString().slice(11, 16)} UTC ` : ''}on ${groups.join(', ')}, then commits and deploys. Listening still stops by itself.`}</Text>
      </Modal>
      {nav({ nextDisabled: !demo && !ready })}
    </>
  );
}
