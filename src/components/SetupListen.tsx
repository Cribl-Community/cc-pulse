import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Button, Modal, Table, Tag, Text } from '@capra/core';
import { ReloadOutlined } from '@capra/icons';
import { runSearch } from '../lib/api';
import { extendedEndS, extendPlan, LISTEN_KEY, measurePlan, rerunListenPlan, setupListenPlan, type Step } from '../lib/deploy';
import { listenQuery, listenReady, PROBE_EXTEND_MIN, sourceKeys, splitListenRows, type KeyTotal, type ProbeRow, type SourceTotal } from '../lib/keyProbe';
import { canExtend, canStart, keysNaming, startMode, startModeOf, listenWhat, rerunWin, listenFlags, listenGroups, listenLine, listenProgress, newListenWindow, perMinute, startAutoRefresh, updatedAgo, type ListenWin } from '../lib/listenStep';
import { runSteps, type PlanState } from '../lib/plan';
import type { AppSettings } from '../lib/settings';
import { Section } from './ui';
import { cols, rowsOf, vis } from '../lib/table';

export type ListenTarget = { group: string; inputs: string[] };
type Ask = null | 'listen' | 'extend';
const COLS = ['input', 'group', 'perMin', 'keys', 'status'];


/**
 * Spec 080 D6, step 2 of the Setup guide (mockup A). Runs the Stream-only Listen plan behind a confirmation, then shows
 * per source the events/min, the keys that name senders and the early flags. Refresh runs the probe (one ad-hoc
 * search); while the step is open it refreshes itself every PROBE_REFRESH_S. Next waits for listenReady.
 * The window comes from KV setup/listen (`win`, read by Setup), so a reload resumes here.
 */
export function SetupListen({ demo, settings, targets, win: winIn, onWin, readWin, nav, askExtend, onAsked, extraRules, rerun, deployed = [] }: {
  demo: boolean; settings: AppSettings; targets: ListenTarget[]; win: ListenWin | null; onWin: (w: ListenWin) => void;
  /** Spec 089: the re-run (app KV setup/guide), or null on a first run. */
  rerun?: { startedAt: number } | null;
  /** Spec 089 D6: the groups with a deployments/<group> record. In a re-run they only get the probe (measurePlan). */
  deployed?: string[];
  /** Reads KV setup/listen (a GET). */
  readWin: () => Promise<ListenWin | null>;
  nav: (o: { nextDisabled: boolean }) => ReactNode;
  /** Spec 088 D7: arrived from a short source's *Listen 10 min more…*: open the extend confirmation once. */
  askExtend?: boolean; onAsked?: () => void;
  /** Rules written in the step-3 drawer, by group: Listen more keeps probing them. */
  extraRules?: Record<string, string[]>;
}) {
  const [rows, setRows] = useState<ProbeRow[]>([]);
  const [totals, setTotals] = useState<SourceTotal[]>([]);
  const [keyTotals, setKeyTotals] = useState<KeyTotal[]>([]);
  const [updatedMs, setUpdatedMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [ask, setAsk] = useState<Ask>(null);
  const [plan, setPlan] = useState<{ kind: 'listen' | 'extend'; steps: Step[]; state: PlanState; failed?: string } | null>(null);
  const alive = useRef(true);
  // Spec 089 D6: in a re-run, a window from before it (the first run's) is never reused; one started during it is.
  const win = rerun ? rerunWin(winIn, rerun.startedAt) : winIn;
  const ticked = targets.map((t) => t.group);
  const groups = win ? listenGroups(win, ticked) : ticked;
  const nowS = Math.floor(nowMs / 1000);
  // Spec 088 D7: arrived from a short source's *Listen 10 min more…*: the extend confirmation opens once, while the
  // window can still be extended. Closing or confirming it clears the request (onAsked).
  const extendOpen = ask === 'extend' || (!!askExtend && !!win && canExtend(win, nowS));
  const closeAsk = () => { setAsk(null); if (askExtend) onAsked?.(); };

  const refresh = async () => {
    if (!win || demo) return;
    setLoading(true);
    try {
      const end = Math.min(Math.floor(Date.now() / 1000) + 60, win.endS + 60);
      const res = splitListenRows(await runSearch(listenQuery(settings.dataset, win.startS, end, true, false), String(win.startS - 60), String(end), 120_000, 10_000));
      if (!alive.current) return;
      setRows(res.rows); setTotals(res.totals); setKeyTotals(res.keyTotals); setUpdatedMs(Date.now()); setErr('');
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
    if (demo) void import('../lib/demo').then((d) => { if (alive.current) { const r = d.probeResult(); setRows(r.rows as unknown as ProbeRow[]); setTotals(r.totals as unknown as SourceTotal[]); setKeyTotals(r.keyTotals as unknown as KeyTotal[]); setUpdatedMs(Date.now()); } });
    // D11: a reload resumes from KV setup/listen. A window already in hand (just started, or read before) is kept.
    // Spec 089 D6: in a re-run, only a window started during the re-run resumes (rerunWin drops an older one).
    if (!demo && !win) void readWin().then((w) => {
      if (alive.current && w && typeof w.startS === 'number' && typeof w.endS === 'number' && (!rerun || rerunWin(w, rerun.startedAt))) onWin(w);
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
  // Spec 089 D6: in a re-run the Listen plan is per group (startModeOf): the deployed groups only get the probe.
  const perGroup = !!rerun && mode === 'listen';
  const probeOnly = perGroup ? startGroups.filter((g) => startModeOf(g, deployed) === 'measure') : [];
  const installs = perGroup ? startGroups.filter((g) => startModeOf(g, deployed) === 'listen') : startGroups;
  const PROBE_TEXT = (gs: string[]) => `Pulse sets the pack variables PULSE_PROBE_UNTIL (now + 5 minutes) and PULSE_PROBE_RULES, then commits and deploys: ${gs.join(', ')}. The pack and route already there are left as they are.`;
  const INSTALL_TEXT = (gs: string[]) => `Pulse installs or upgrades its pack, creates the Lake dataset ${settings.dataset} and the destination ${settings.destination} if they are missing, sets its route at the top of the routing table and turns listen mode on for 5 minutes, then commits and deploys: ${gs.join(', ')}.`;

  const run = async (kind: 'listen' | 'extend') => {
    closeAsk();
    const startS = Math.floor(Date.now() / 1000);
    // The window a new plan records, naming the groups so a reload (nothing ticked yet) resumes on them. The Listen
    // plan's probe-vars steps fill its `rules` (spec 090 A2) before its listen-window step saves it in KV setup/listen.
    const fresh = newListenWindow(startS, startGroups);
    const listening = kind === 'listen' && mode === 'listen';
    // The record the extend plan saved (its new end and every group's rules, spec 090 A2).
    const extended: { w?: ListenWin } = {};
    const steps = kind === 'extend' ? extendPlan(groups, { window: win ?? undefined, extra: extraRules, onWindow: (w) => { extended.w = w; } })
      : listening ? (rerun
        // Spec 089 D6: per group, a deployed group gets the probe only, a new one the Listen plan; unticked groups nothing.
        ? rerunListenPlan(targets, deployed, settings, fresh, { extra: extraRules })
        : setupListenPlan(targets, settings, fresh, { extra: extraRules })) : measurePlan(startGroups, { nowS: startS, ...(extraRules ? { extra: extraRules } : {}) });
    setPlan({ kind, steps, state: {} });
    const r = await runSteps(steps, 0, {}, (state) => { if (alive.current) setPlan((p) => (p ? { ...p, state } : p)); });
    if (!alive.current) return;
    if (r.failedAt >= 0) { setPlan((p) => (p ? { ...p, failed: steps[r.failedAt].title } : p)); return; }
    setPlan(null);
    // The step goes on with what the plan saved: the Listen window with its rules, the extended window with its rules,
    // else the record read back from KV (measure saves its own window there).
    const saved: ListenWin | null = listening ? fresh : extended.w ?? await readWin().catch(() => null);
    if (!alive.current) return;
    onWin(saved && typeof saved.startS === 'number' && typeof saved.endS === 'number' ? saved
      : kind === 'listen' ? fresh : { ...win!, endS: extendedEndS(win!) });
  };

  const sources = sourceKeys(rows, totals, {}, [], true, { keyTotals });
  const ready = !!win && listenReady(win.startS, nowS, totals, keyTotals);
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
                : `${ended ? 'Listening has stopped. To hear more, start a new 5-minute window. ' : ''}${perGroup
                  ? [installs.length ? `Pulse installs its pack and route on ${installs.join(', ')} in listen mode for 5 minutes.` : '',
                    probeOnly.length ? `Pulse turns listen mode back on for 5 minutes on ${probeOnly.join(', ')}; its pack and route stay as they are.` : ''].filter(Boolean).join(' ')
                  : mode === 'listen'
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
          {perGroup ? <>
            {/* Spec 089 D6: each group with what Listen does on it, then only the texts that match rerunListenPlan. */}
            <ul className="plan" aria-label="What Listen does on each group">
              {startGroups.map((g) => <li key={g}><Text>{`${g}: ${listenWhat(g, deployed)}`}</Text></li>)}
            </ul>
            {installs.length > 0 && <Text>{INSTALL_TEXT(installs)}</Text>}
            {probeOnly.length > 0 && <Text>{PROBE_TEXT(probeOnly)}</Text>}
          </> : <Text>{mode === 'listen' ? INSTALL_TEXT(startGroups) : PROBE_TEXT(startGroups)}</Text>}
          <Text>No saved search, alert or roll call is deployed. The pack variables change on these groups; overwrites are not undone automatically.</Text>
          <Text variant="body-sm-normal" color="subtle">{`The listen window is kept in app KV ${LISTEN_KEY}.`}</Text>
        </div>
      </Modal>
      <Modal isOpen={extendOpen} title={`Listen ${PROBE_EXTEND_MIN} min more?`} size="md"
        confirmButtonText={`Listen ${PROBE_EXTEND_MIN} min more`} onConfirm={() => { void run('extend'); }} onClose={closeAsk}>
        <Text>{`Pulse sets the pack variable PULSE_PROBE_UNTIL ${win ? `to ${new Date(extendedEndS(win) * 1000).toISOString().slice(11, 16)} UTC ` : ''}on ${groups.join(', ')}, then commits and deploys. Listening still stops by itself.`}</Text>
      </Modal>
      {nav({ nextDisabled: !demo && !ready })}
    </>
  );
}
