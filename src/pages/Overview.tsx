import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RetireModal } from '../components/RetireModal';
import { Alert, Button, Checkbox,CustomTooltipTrigger, EmptyState, Modal, Skeleton, Tag, Text, Toast, Tooltip } from '@capra/core';
import { RestartBanner } from '../components/RestartBanner';
import { NewSince } from '../components/NewSince';
import { newCount, useNoveltyCtx } from '../noveltyContext';
import { sourceKeyOf } from '../lib/novelty';
import { Copilot } from '@capra/icons';
import { NextStepsCard } from '../components/NextStepsCard';
import { guideSources, useNextSteps } from '../components/useNextSteps';
import { AskBar } from '../components/AskBar';
import { UpgradeBanner } from '../components/DeployStatus';
import { useDeployStatus } from '../components/useDeployStatus';
import { REVIEW_STATE } from '../lib/deployStatus';
import { PlanRunner } from '../components/PlanRunner';
import { CritTag, Metric, Page, Question, Section, SignalTag, ActivitySpark, StateTag, assetPath, groupPath, srcName } from '../components/ui';
import { FleetHeartbeat, TileWall, WallLegend } from '../components/vitals';
import { ackOverride, lookupSteps, setOverride } from '../lib/deploy';
import { sourceIdentity } from '../lib/identity';
import { critOf, type Inventory } from '../lib/inventory';
import { senderLabel, senderPlain } from '../lib/senderNames';
import { ALARM, countStates, diagnose, fmtDur, fmtPct, isLive, isUp, pressure, type Entity } from '../lib/model';
import { longestSilentMissing, worstSource, worstTeam, UNASSIGNED_TEAM } from '../lib/questions';
import { usePulse } from '../state';
import { installThemeBridge, type HostTheme } from '../host-theme';
import { effectiveRollup } from '../lib/settings';
import { rollupView } from '../lib/healthData';
import { PAUSE_FIX, pausedDetail, pausedShort } from '../lib/health';
import { useSetupGuide } from '../lib/setupGuide';
import { useScopeUrlOnMount, useTimeScope } from '../scopeContext';
import { delta, deltaHidden, deltaHint, withRange } from '../lib/timescope';
import { formatTs } from '../lib/timefmt';
import { normalizeLoad, rollCallDay } from '../lib/cadence';
import { snapshotAtMost, snapshotEvery } from '../lib/loadLabels';
import { reasonMessage } from '../lib/snapshot';
import { NEXT_CYCLE } from '../lib/overrideApply';
import { useNotSeen } from '../components/useNotSeen';
import { notSeenLabel } from '../lib/notSeen';

/** Sums several activity series into one, used only to draw a Question card's sparkline. */
function sumSeries(series: (number[] | undefined)[]): number[] | undefined {
  const lists = series.filter((s): s is number[] => !!s?.length);
  if (!lists.length) return undefined;
  const len = Math.max(...lists.map((s) => s.length));
  return Array.from({ length: len }, (_, i) => lists.reduce((sum, s) => sum + (s[i] ?? 0), 0));
}

const NO_GROUPS: { id: string }[] = [];

/** Label, with the received name in subtle text when a display name is set. */
function SenderMark({ asset, inv }: { asset: string; inv: Inventory }) {
  const { label, received } = senderLabel(asset, inv);
  return <>{label}{received ? <>{' '}<Text variant="body-xs-normal" color="subtle">{received}</Text></> : null}</>;
}

/** Same mark, with the link on the received name (assetPath). Flex rows supply the gap, so no extra space. */
function SenderLink({ asset, inv, to, className }: { asset: string; inv: Inventory; to: string; className?: string }) {
  const { label, received } = senderLabel(asset, inv);
  const link = <Link className={className} to={to}>{label}</Link>;
  return received ? <>{link}<Text variant="body-xs-normal" color="subtle">{received}</Text></> : link;
}

export function Overview() {
  useScopeUrlOnMount();
  const { fleet, activity, heartbeat, inventory, loading, error, updatedAt, refresh, settings, demo, truncated, setup, newestDeployment } = usePulse();
  const navigate = useNavigate();
  const { openGuide } = useSetupGuide();
  // Spec 043 §5: the upgrade banner and the readsOld notice. Reads deployments/search only (GET), never writes.
  const { deployments } = usePulse();
  // Refresh reads it again too (R10); the auto-refresh timer does not.
  const [statusReads, setStatusReads] = useState(0);
  const deployStatus = useDeployStatus({ settings, records: deployments, groups: NO_GROUPS, saved: false, reads: statusReads });
  const refreshAll = () => { setStatusReads((n) => n + 1); void refresh(); };
  const toReview = () => navigate('/settings/setup', { state: REVIEW_STATE });
  const upgradeBanner = <UpgradeBanner status={deployStatus} onReview={toReview} />;
  const [theme, setTheme] = useState<HostTheme>(() => (typeof document !== 'undefined' && document.body?.classList.contains('dark') ? 'dark' : 'light'));
  useEffect(() => installThemeBridge(setTheme), []);
  const first = loading && !updatedAt;
  const { scope } = useTimeScope();
  const c = countStates(fleet);
  const live = fleet.filter(isLive), up = live.filter(isUp);
  // Spec 082: the shell's one novelty pass (NoveltyProvider, demo → no groups); the nav count reads the same items.
  const novelty = useNoveltyCtx();
  const newN = newCount(novelty.items).all;
  const newTag = newN > 0 ? <Tag color="info">{`New ${newN}`}</Tag> : undefined;
  const [ask, setAsk] = useState<string>();
  const [lookupOpen, setLookupOpen] = useState(false);
  const [ack, setAck] = useState<Entity>();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string>();

  const attention = useMemo(() => fleet.filter((e) => ALARM.includes(e.state))
    .map((e) => ({ e, crit: critOf(inventory[e.asset]), why: diagnose(e, fleet, settings.learning, inventory) }))
    .sort((a, b) => ALARM.indexOf(a.e.state) - ALARM.indexOf(b.e.state) || a.crit - b.crit || pressure(b.e) - pressure(a.e)), [fleet, inventory, settings.learning]);
  const p1Missing = attention.filter((a) => a.e.state === 'missing' && a.crit === 1).length;
  const pulse = usePulse(), { availability, stateSource, stateAsOf, stateReason, stateAge } = pulse;
  // Spec 034 F8: the snapshot was rejected → say why, how old it is, and offer the one on-demand compute.
  const isDaily = settings.searchLoad === 'daily';
  const snapshotRejected =!demo && !!stateReason && stateSource !== 'snapshot';
  // The age of the stale rows keeps ticking; `now` is state so render stays pure (react(purity)), as in TimeScope.
  const [nowS, setNowS] = useState(() => Date.now() / 1000);
  useEffect(() => { const t = setInterval(() => setNowS(Date.now() / 1000), 30000); return () => clearInterval(t); }, []);
  // Spec 084 D11b: known senders (_seen) missing from the snapshot, counted and listed as "not seen since …".
  const { rows: notSeen, reload: reloadNotSeen } = useNotSeen(nowS);
  const [pick, setPick] = useState<string[]>([]);
  const [retireOpen, setRetireOpen] = useState(false);
  const ticked = notSeen.filter((r) => pick.includes(r.key));

  // Spec 025: where the asset state comes from, next to "Updated". A reason tooltip explains a live fallback.
  // T2: a rejected snapshot keeps the last rows for this dataset, labelled as such with their age, never as Live.
  const sourceText = stateSource === 'stale' && stateAsOf !== undefined
    ? `From the last snapshot, as of ${formatTs(stateAsOf, scope.tz)} · ${fmtDur(Math.max(0, nowS - stateAsOf))} old`
    : stateSource === 'snapshot' && stateAsOf !== undefined
    ? (isDaily ? `Roll call as of ${formatTs(stateAsOf, scope.tz)} ${rollCallDay(stateAsOf, nowS, scope.tz)} · once a day`
      : `Snapshot as of ${formatTs(stateAsOf, scope.tz)} · ${snapshotEvery(normalizeLoad(settings.searchLoad))}, ${snapshotAtMost(normalizeLoad(settings.searchLoad))}`) : 'Live';
  const rollupBehind = effectiveRollup(pulse.settings) === 'auto' && pulse.rollupVerdict?.use === false;
  // Spec 063 D3: rollup mode with rollup_ok false holds every incident: the header and the summary bar say so.
  const rv = rollupView({ setting: effectiveRollup(settings), stateReadsRollup: pulse.stateReadsRollup, stateRollupOk: pulse.stateRollupOk,
    verdict: pulse.rollupVerdict, readyAtS: pulse.rollupReadyAtS, ready: pulse.rollupReady });
  const paused = !demo && rv.paused;
  const checkNow = isDaily && !demo
    ? <> <Text variant="body-xs-normal" color="subtle">·</Text> <Tooltip title="Runs one search over 24 h" placement="bottom"><CustomTooltipTrigger>
        <Button variant="tertiary" size="sm" pending={!!pulse.computing} onClick={() => { if (!pulse.computing) void pulse.computeNow(); }}>Check now</Button>
      </CustomTooltipTrigger></Tooltip></> : null;
  const chartsGate = isDaily && !pulse.historyLoaded
    ? <div className="charts-gate"><Text variant="body-xs-normal" color="subtle">Charts read 24 h of raw data: 3 searches.</Text>{' '}
        <Button variant="secondary" size="sm" onClick={() => void pulse.loadCharts()}>Load charts</Button></div> : null;
  const sourceLabel = <><Text variant="body-xs-normal" color="subtle">{sourceText}</Text>{checkNow}
    {rollupBehind && <Text variant="body-xs-normal" color="subtle"> · Rollup behind: reading raw data</Text>}
    {paused && <Text variant="body-xs-normal" color="subtle">{` · ${pausedShort(nowS * 1000, rv.rollupReadyAtMs)}`}</Text>}</>;
  const sourceLine = stateReason && stateSource !== 'snapshot'
    ? <Tooltip title={reasonMessage(stateReason)} placement="bottom"><CustomTooltipTrigger><span tabIndex={0}>{sourceLabel}</span></CustomTooltipTrigger></Tooltip>
    : sourceLabel;
  // spec 014 §5: Overview carries the Availability Metric only (013 put no Incidents Metric here).
  const availDelta = deltaHidden(pulse) ? undefined : delta(availability, pulse.prevAvailability, 'ratio');

  // Plain-language headline for the AI summary card: the biggest shared-cause cluster first, then the worst single asset.
  // Shared stays "label [received] short." Worst stays "label [received][ (team)]: short."
  const sentences = useMemo((): ReactNode[] => {
    if (!fleet.length) return ['Pulse has no senders to watch yet.'];
    if (!attention.length) return [`All ${up.length} learned sender${up.length === 1 ? ' is' : 's are'} reporting${c.covered ? `; ${c.covered} silent sender${c.covered > 1 ? 's are' : ' is'} covered by an HA peer` : ''}.`, 'Nothing needs you right now.'];
    const shared = attention.find((a) => ['shared', 'source', 'group'].includes(a.why.verdict));
    const worst = attention[0];
    const first = `${c.missing} sender${c.missing === 1 ? '' : 's'} missing${c.late + c.delayed ? `, ${c.late + c.delayed} late or delayed` : ''}.`;
    const second = shared ? <><SenderMark asset={shared.e.asset} inv={inventory} /> {shared.why.short}.</>
      : worst ? <><SenderMark asset={worst.e.asset} inv={inventory} />{inventory[worst.e.asset]?.team ? ` (${inventory[worst.e.asset]!.team})` : ''}: {worst.why.short}.</> : undefined;
    return second ? [first, second] : [first];
  }, [attention, fleet.length, up.length, c, inventory]);

  const weakSources = useMemo(() => [...new Set(fleet.map((e) => `${e.group}|${e.input}`))].map((k) => {
    const l = fleet.filter((e) => `${e.group}|${e.input}` === k); return { k, input: l[0].input, id: sourceIdentity(l.map((e) => ({ asset: e.asset, key_src: e.key_src }))) };
  }).filter((s) => s.id.health === 'weak' || s.id.health === 'source'), [fleet]);
  // Spec 044 §2: next steps from data already loaded; nowMs follows the existing 30 s tick, no new timer.
  const guideSrc = useMemo(() => guideSources(fleet), [fleet]);
  const steps = useNextSteps({ setup, deployedAt: newestDeployment?.at, nowMs: Math.floor(nowS * 1000), targets: settings.notify?.targets ?? [],
    email: settings.notify?.email ?? '', routeTargets: (settings.notify?.routes ?? []).flatMap((r) => r.targets), sources: guideSrc,
    rollup: { setting: effectiveRollup(settings), deployedMode: rv.deployedMode, ready: pulse.rollupReady } });
  const stepsCard = <NextStepsCard items={steps.list} onDismiss={steps.onDismiss}
    onAction={(n) => { if (n.id === 'wait-heartbeats') { refreshAll(); return true; } }} />;
  const signals = fleet.filter((e) => e.signal && isLive(e));
  const lookupMissing = !!error && /lookup/i.test(error);

  // Row 3: the three Question cards, derived from the fleet already held in state.tsx (src/lib/questions.ts, unit-tested).
  const q1 = useMemo(() => longestSilentMissing(fleet, inventory), [fleet, inventory]);
  const q1Label = q1.top ? senderLabel(q1.top.asset, inventory) : undefined;
  const q2 = useMemo(() => worstSource(fleet), [fleet]);
  const q3 = useMemo(() => worstTeam(fleet, inventory), [fleet, inventory]);
  const q2List = q2 ? fleet.filter((e) => e.group === q2.group && e.input === q2.input) : [];
  const q3List = fleet.filter((e) => ALARM.includes(e.state) && (inventory[e.asset]?.team || UNASSIGNED_TEAM) === q3?.team);

  // Spec 034 §4: shown ahead of everything else, including the not-deployed screen and in place of the "Waiting"
  // Alert: a rejected snapshot leaves the entities empty, so setup alone would hide Compute now.
  // Same Button the Alert builds from { label, onClick } (secondary, sm), plus `pending` while a compute runs.
  const snapshotAlert = snapshotRejected && stateReason ? <div className="span-12">
    <Alert appearance="warning" title="Snapshot not used" action={<Button variant="secondary" size="sm" pending={!!pulse.computing}
      onClick={() => { if (!pulse.computing) void pulse.computeNow(); }}>Compute now</Button>}>
      {reasonMessage(stateReason)}{' '}
      {stateAge !== undefined ? `The last snapshot is ${fmtDur(stateAge)} old.` : 'There is no snapshot yet.'}
    </Alert>
  </div> : null;

  async function doAck() {
    if (!ack) return; setBusy(true);
    try {
      const change = ackOverride(ack);
      await setOverride(change);
      pulse.applyOverride(change); // T3: shown as Acknowledged at once, no recompute
      setMsg(`${senderPlain(ack.asset, inventory)} acknowledged. It alerts again the next time it goes silent. ${NEXT_CYCLE}`);
    }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); setAck(undefined); }
  }

  if (setup === 'not-deployed') {
    return (
      <Page crumbs={[{ label: 'Overview' }]} sub="Who stopped sending to your Cribl sources, and why">
        {snapshotAlert}
        <div className="span-12">
          <EmptyState size="lg" illustration="EmptyFolder" theme={theme} title="Pulse isn't watching anything yet" description="Deploy Pulse to a worker group to start learning who sends to your sources.">
            <Button variant="primary" onClick={() => navigate('/settings/setup')}>Set up Pulse</Button>
            <Button variant="tertiary" onClick={openGuide}>What does Pulse do?</Button>
          </EmptyState>
        </div>
      </Page>
    );
  }

  // Spec 043 §3: a release since the deployed one reads columns the deployed searches don't produce yet. Say so
  // instead of drawing cards from data this version can't read.
  if (deployStatus?.readsNew) {
    return (
      <Page crumbs={[{ label: 'Overview' }]} sub="Who stopped sending to your Cribl sources, and why">
        {upgradeBanner}
        <div className="span-12">
          <Alert appearance="warning" title="Deploy needed: this version reads new columns" action={{ label: 'Open Setup', onClick: toReview }}>
            {`The searches in Cribl Search were written by Pulse ${deployStatus.banner?.from ?? 'an earlier version'}. Deploy from Setup so this page can read them; nothing changes in Cribl until you do.`}
          </Alert>
        </div>
      </Page>
    );
  }

  return (
    <Page timed crumbs={[{ label: 'Overview' }]} titleTag={newTag} sub="Who stopped sending to your Cribl sources, and why" updatedAt={updatedAt} sourceLine={sourceLine} onRefresh={refreshAll} refreshing={loading}>
      {snapshotAlert}
      <RestartBanner />
      {upgradeBanner}
      {paused && <div className="span-12">
        <Alert appearance="warning" title="Alerts are paused" action={{ label: PAUSE_FIX.label, onClick: () => navigate(PAUSE_FIX.to) }}>
          {pausedDetail(nowS * 1000, rv.rollupReadyAtMs)}
        </Alert>
      </div>}
      {stepsCard}
      {error && !lookupMissing && <div className="span-12"><Alert appearance="warning" title="Could not load Pulse data">{error}</Alert></div>}
      {lookupMissing && <div className="span-12">
        <Alert appearance="warning" title="Pulse needs its lookups in Cribl Search" action={{ label: 'Set up now', onClick: () => setLookupOpen(true) }}>
          Pulse reads and writes a few lookups (overrides, inventory) that don't exist yet in this instance.
        </Alert>
        <Modal isOpen={lookupOpen} title="Pulse needs its lookups in Cribl Search" onClose={() => setLookupOpen(false)} footer={null}>
          <PlanRunner title="Pulse needs its lookups in Cribl Search" steps={lookupSteps()} onDone={() => { setLookupOpen(false); void refresh(); }} />
        </Modal>
      </div>}
      {demo && <div className="span-12"><Alert appearance="info" title="Demo data">Running outside Cribl, so these senders are made up.</Alert></div>}
      {msg && <div className="span-12"><Alert appearance="info" title="Acknowledgement">{msg}</Alert></div>}

      {/* Spec 082 D9: new sources and senders, only when there is one. The Toast provider stays mounted so Undo outlives the Section. */}
      <Toast.Provider />
      <NewSince items={novelty.items} acknowledge={novelty.acknowledge} undo={novelty.undo} demo={demo} nowS={nowS}
        inputOf={(i) => fleet.find((e) => e.group === i.group && e.asset === i.asset && sourceKeyOf(e.input) === i.input)?.input ?? i.input} />

      {/* Row 1: AI summary + the three headline Metrics. */}
      <div className="ai-summary span-6">
        <div className="ai-summary-head"><span className="ai-ico"><Copilot size="sm" /></span><Text as="h2" variant="heading-xs" color="subtle">Summary</Text></div>
        {first ? <Skeleton title={false} paragraph={{ rows: 2 }} /> : sentences.map((s, i) => <Text key={i} variant="body-md-normal">{s}</Text>)}
        <div className="ai-summary-actions">
          <Button variant="primary" leadingIcon={Copilot} onClick={() => setAsk(attention.length ? 'Why are these senders missing, and what should I check first?' : '')}>Ask Pulse</Button>
          <Button variant="secondary" onClick={() => setAsk('Give me a deeper breakdown of what needs attention across the fleet right now.')}>Deeper insights</Button>
        </div>
      </div>
      <Metric span={2} loading={first} label="Reporting now" value={live.length ? `${Math.round((100 * up.length) / live.length)}%` : '—'} hint="now" />
      <Metric span={2} loading={first} label="Missing" value={c.missing} hint={notSeen.length ? `now · ${notSeen.length} more not seen` : 'now'} tag={p1Missing ? { label: `${p1Missing} P1`, color: 'danger' } : undefined} />
      <Metric span={2} loading={first} label={withRange('Availability', scope)} value={availability === undefined ? '—' : fmtPct(availability)}
        delta={availDelta} deltaHint={deltaHint(pulse.win)} />
      {ask !== undefined && <div className="span-12"><AskBar initial={ask} onClose={() => setAsk(undefined)} /></div>}

      {/* Row 2: the fleet heartbeat, collapsible, with its own mini-stats. */}
      <Section id="overview-heartbeat" span={12} collapsible incomplete={!!truncated?.heartbeat} title="Fleet heartbeat" description="events every 5 minutes across every watched source"
        stats={[{ label: 'Reporting', value: up.length }, { label: 'Missing', value: c.missing }, { label: 'Late or delayed', value: c.late + c.delayed }, { label: 'Covered or acked', value: c.covered + c.acked }]}>
        {chartsGate ?? (heartbeat ? <FleetHeartbeat points={heartbeat} /> : <Skeleton />)}
        {!chartsGate && <div className="legend"><span><i className="lg-beat" />events</span><span><i className="lg-live" />senders reporting</span><span><i className="lg-drop" />fewer senders</span></div>}
      </Section>

      {/* Row 3: the three Question cards. */}
      <Question span={4} loading={first} question="Who stopped sending?" value={q1.count} unit={q1.count === 1 ? 'sender' : 'senders'}
        spark={q1.top ? activity[q1.top.key] : undefined} top={q1Label?.label} topReceived={q1Label?.received} to="/senders?state=missing" />
      <Question span={4} loading={first} question="Which source is losing senders?" value={q2?.count ?? 0} unit={(q2?.count ?? 0) === 1 ? 'sender' : 'senders'}
        spark={sumSeries(q2List.map((e) => activity[e.key]))} top={q2 ? srcName(q2.input) : undefined} to={q2 ? groupPath(q2.group, q2.input) : '/groups'} />
      <Question span={4} loading={first} question="Who owns the gaps?" value={q3?.count ?? 0} unit="open"
        spark={sumSeries(q3List.map((e) => activity[e.key]))} top={q3 ? (q3.team === UNASSIGNED_TEAM ? 'Unassigned' : q3.team) : undefined}
        to={`/senders?team=${encodeURIComponent(q3?.team ?? UNASSIGNED_TEAM)}`} />

      {/* Row 4: Needs attention (flat rows, no stripe) beside the fleet tile wall. */}
      <Section span={7} incomplete={!!truncated?.activity} title="Needs attention" description="missing first, then criticality, then how far past tolerance" action={<Link className="lk" to="/incidents">Incident history</Link>}
        loading={first} empty={!first && attention.length === 0 ? (fleet.length === 0 ? { title: 'No senders yet', description: 'Senders appear here once Pulse receives its first heartbeats.' } : { title: 'Every sender is reporting', description: 'No sender is late, delayed or missing against its learned cadence.' }) : undefined}>
        {chartsGate}
        <div className="attn-list">{attention.slice(0, 12).map(({ e, why }) => (
          <div key={e.key} className="attn-row">
            <div className="attn-main">
              <div className="attn-title"><SenderLink asset={e.asset} inv={inventory} to={assetPath(e)} className="lk" /><StateTag state={e.state} />{inventory[e.asset]?.criticality && <CritTag info={inventory[e.asset]} />}<SignalTag signal={e.signal === 'delayed' && e.state === 'delayed' ? '' : e.signal} /></div>
              <Text variant="body-xs-normal" color="subtle">{srcName(e.input)} on {e.group}, {why.short}{inventory[e.asset]?.team ? `, ${inventory[e.asset]!.team}` : ''}</Text>
            </div>
            <div className="attn-side">
              <ActivitySpark values={activity[e.key]} silentS={e.silent_s} width={130} height={28} />
              <div className="attn-silent"><b>{e.state === 'delayed' ? fmtDur(e.lag_now_s) : fmtDur(e.silent_s)}</b><Text variant="body-xs-normal" color="subtle">{e.state === 'delayed' ? 'behind' : `of ${fmtDur(e.tolerance_s)}`}</Text></div>
              {e.state === 'missing' && <Button size="sm" variant="secondary" onClick={() => setAck(e)}>Ack</Button>}
            </div>
          </div>))}
          {attention.length > 12 && <Link className="lk" to="/senders">{attention.length - 12} more in Senders</Link>}</div>
      </Section>

      <Section span={5} title="Fleet" description={`${fleet.length} sender${fleet.length === 1 ? '' : 's'}`} action={<Link className="lk" to="/groups">Worker groups</Link>}
        loading={first} empty={!first && !fleet.length ? { title: 'No worker group sends Pulse heartbeats yet.', cta: <Link className="lk" to="/settings/setup">Open Setup</Link> } : undefined}>
        {chartsGate}
        <div className="stack">{fleet.length ? <TileWall fleet={fleet} inventory={inventory} /> : null}<WallLegend /></div>
        {(signals.length > 0 || weakSources.length > 0) && <div className="stack-sm" style={{ marginTop: 'var(--spacing-md)' }}>
          {signals.slice(0, 5).map((e) => <div key={e.key} className="row" style={{ minWidth: 0 }}><SenderLink asset={e.asset} inv={inventory} to={assetPath(e)} className="lk ellip" /><span className="sp" /><SignalTag signal={e.signal} /></div>)}
          {weakSources.slice(0, 4).map((s) => <div key={s.k} className="stack-sm"><div className="row" style={{ minWidth: 0 }}><Link className="lk ellip" to={`/sender-names?source=${encodeURIComponent(s.k)}`}>{srcName(s.input)}</Link><span className="sp" /><Text variant="body-xs-normal" color="subtle">{s.id.health === 'source' ? 'no sender name' : 'unreliable names'}</Text></div></div>)}
          {weakSources.length > 0 && <Link className="lk" to="/sender-names">Fix sender names</Link>}
        </div>}
      </Section>

      {notSeen.length > 0 && <Section span={12} title={`Not seen (${notSeen.length})`} description="known senders from the last 30 days that are not in the latest snapshot"
        action={<div className="row"><Button size="sm" variant="secondary" disabled={!ticked.length} onClick={() => setRetireOpen(true)}>Retire…</Button><Link className="lk" to="/senders">Senders</Link></div>}>
        <div className="attn-list">{notSeen.slice(0, 12).map((r) => (
          <div key={r.key} className="attn-row">
            <Checkbox checked={pick.includes(r.key)} aria-label={`Select ${r.asset}`} onChange={() => setPick((p) => (p.includes(r.key) ? p.filter((k) => k !== r.key) : [...p, r.key]))} />
            <div className="attn-main">
              <div className="attn-title"><SenderLink asset={r.asset} inv={inventory} to={assetPath({ asset: r.asset, input: r.input, group: r.worker_group })} className="lk" /></div>
              <Text variant="body-xs-normal" color="subtle">{srcName(r.input)} on {r.worker_group}, {notSeenLabel(r.last_seen, nowS, scope.tz)}</Text>
            </div>
          </div>))}
          {notSeen.length > 12 && <Link className="lk" to="/senders">{notSeen.length - 12} more in Senders</Link>}</div>
      </Section>}

      <RetireModal isOpen={retireOpen} senders={ticked.map((r) => ({ input: r.input, asset: r.asset, last_seen: r.last_seen }))} names={ticked.map((r) => senderPlain(r.asset, inventory))}
        onClose={() => setRetireOpen(false)} onDone={(ok) => { if (ok) { setPick([]); reloadNotSeen(); setMsg('Retired.'); } }} />

      <Modal isOpen={!!ack} title={ack ? `Acknowledge ${senderPlain(ack.asset, inventory)}?` : 'Acknowledge?'} confirmButtonText="Acknowledge" onConfirm={() => void doAck()} onClose={() => setAck(undefined)}>
        <Text>No more alerts for this silence. The acknowledgement ends on its own when {ack ? senderPlain(ack.asset, inventory) : ''} sends again, or after a day, so the next silence alerts normally. Pulse updates the lookup pulse_overrides.csv.</Text>
        {busy && <Skeleton />}
      </Modal>
    </Page>
  );
}
