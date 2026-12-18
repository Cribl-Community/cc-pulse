import { useMemo, useRef, useState } from 'react';
import { OpenOnReady } from '../components/OpenOnReady';
import { discoveryFromListen, type Discovery } from '../lib/cadence';
import { useListenCensus } from '../components/useListenCensus';
import { BeforeDeployCard } from '../components/BeforeDeployCard';
import { LoadChoiceBody, LoadChoiceModal, loadBlocked, preselectLoad, type LoadChoice } from '../components/LoadChoiceModal';
import { firstConfirmPage } from '../lib/beforeDeploy';
import type { RollCall } from '../lib/settings';
import type { SearchLoad } from '../lib/cadence';
import { useKeepInProduct } from '../components/useKeepInProduct';
import { summaryTail } from '../lib/beforeDeploy';
import { RECOMMENDED_LOAD } from '../lib/cadence';
import { HealthSummary } from '../components/HealthSection';
import { healthSnapshot, rollupView, watchedHealthGroups } from '../lib/healthData';
import { NextStepsCard } from '../components/NextStepsCard';
import { DemoNextSteps } from '../components/DemoNextSteps';
import { guideSources, useGuideClock, useNextSteps } from '../components/useNextSteps';
import { AddChannelModal } from '../components/AddChannelModal';
import { listTargets } from '../lib/channelsApi';
import { addNotifyTarget, effectiveRollup, isLoadChosen, saveLoadChoice, setNotifyEmail } from '../lib/settings';
import { UpgradeBanner, VersionLine } from '../components/DeployStatus';
import { useDeployStatus } from '../components/useDeployStatus';
import { ReviewDrawer } from '../components/ReviewDrawer';
import { BackupsDrawer } from '../components/BackupsDrawer';
import { DiagnosticsModal } from '../components/DiagnosticsModal';
import { ReplaceEdits } from '../components/ReplaceEdits';
import { useConfirmReads, useReview } from '../components/useReview';
import { changeRows, confirmNotes, DEMO_COUNTS, keepStepId, pauses, reviewCount, withKept, withSearchNeeds } from '../lib/review';
import { alertsPlan, planWithP4RouteWarnings } from '../lib/deploy';
import { withDeployedSince } from '../lib/periodSwitch';
import { switchConfirmation } from '../lib/accuracy';
import { unclassifiedCount } from '../lib/routes';
import { APP_VERSION } from '../lib/appVersion';
import { normalizeLoad } from '../lib/cadence';
import { openReview } from '../lib/deployStatus';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Button, Drawer, EmptyState, IconButton, Menu, Modal, Step as StepItem, Stepper, TabNav, Table, Tag, Text, TextField, ToggleButtonGroup, type Key, type TagColor } from '@capra/core';
import { ChevronDown, EllipsisVertical, ReloadOutlined, SearchOutlined } from '@capra/icons';
import { Deploy } from './Deploy';
import { Alerts } from './Alerts';
import { GUIDE_STEPS, groupsOfSearch, guideIndex, resolveSetupView, setupPath, SETUP_VIEWS, type SetupView } from '../lib/nav';
import { planInputs, SCOPE_BUTTON, scopeBlocked, type DeployScope } from '../lib/deployScope';
import { filterGroups } from '../lib/setupFilter';
import { FleetRunner } from '../components/FleetRunner';
import { useMountedLoad } from '../components/useMountedLoad';
import { SetupAlerts } from '../components/SetupAlerts';
import { SetupSourcesDrawer } from '../components/SetupSourcesDrawer';
import { Page, Section } from '../components/ui';
import { hostMode, hostOrigin } from '../lib/host';
import { api, kvGet, listGroups, listInputs, listPacks, listPackInputs, listPackRoutes, type Input, type PackInput } from '../lib/api';
import { LISTEN_KEY, PACK_ID, PACK_VERSION, type Deployment, type ListenWindow } from '../lib/deploy';
import { SetupListen } from '../components/SetupListen';
import { SetupKeys, type KeysState } from '../components/SetupKeys';
import { SourceDrawer } from '../components/SourceDrawer';
import type { SourceKeys } from '../lib/keyProbe';
import { chosenKeys, finalTarget, KEY_CHANGE_NOTE, keyChangeHead, keyChangeLines, rerunFinal } from '../lib/keysStep';
import { sendersAfter } from '../lib/keyProbe';
import { listenGroups, rerunWin } from '../lib/listenStep';
import { GUIDE_KEY, NOTHING_TO_DEPLOY, RERUN_BODY, RERUN_BUTTON, RERUN_HEADER, RERUN_START, RERUN_TITLE, STAYS_DEPLOYED, deployedNote, isGuided, nothingToDeploy, parseGuideRun, rerunLine, rerunTicks } from '../lib/setup';
import type { SourceCensus } from '../lib/census';
import { loadFleet, type FleetData } from '../lib/setupFleet';
import type { FleetGroup, FleetSource } from '../lib/demo';
import {
  buildRows, buildSummary, CPU_PER_EVS, defaultChoices, demoTargets, formatCpu, formatVolume, summaryLine, warmupPauseRow, watchedSourceCount,
  type Choices,
} from '../lib/setupRows';
import { lookbackSeconds, slotted } from '../lib/kql';
import { fleetPlan } from '../lib/fleetPlan';
import { confirmRows } from '../lib/fleetRun';
import { RunView } from '../components/RunView';
import { LeaveGuard } from '../components/LeaveGuard';
import { firstFailed, lastDeployLine, loadRunLog, type RunLog } from '../lib/runLog';
import { packInputKey, packReachInfo, streamPackForward, type PackRoute } from '../lib/packSources';
import { everyExceptText, isQuickConnect, markQuickConnect, nowQuickConnect } from '../lib/quickConnect';
import { defaultSourceMode } from '../lib/routeFilter';
import { useChanged } from '../lib/changed';
import { cols, vis } from '../lib/table';
import { useTimeScope } from '../scopeContext';
import { usePulse } from '../state';

type Reach = 'yes' | 'maybe' | 'no';
type Src = { key: string; label: string; tickable: boolean; pack?: string; reach?: Reach; routeId?: string; versionBlock?: boolean; quickConnect?: string[] };
type GroupRow = { id: string; workerCount: number; pulse?: string; own: Src[]; packIds: string[]; prev: Deployment | null; qcEnabled: number; wasWatched: string[] };
type Mode = 'all' | 'selected';
/** `rec` is the record signature the choice was seeded from, so a reload reseeds only the groups whose record changed. */
type Choice = { on: boolean; mode: Mode; picked: string[]; rec?: string };

const DASH = '\u2014';
const PACK_READ_ERR = 'Could not read pack sources';
const groupsReadErr = (e: unknown) => `Could not read the worker groups: ${String(e)}`;
const COLS = ['group', 'workers', 'pulse', 'sources', 'volume', 'cpu', 'does', 'actions'];
const EDITED_KEPT = 'pack kept (edited)';
const REPLACE_EDITS = 'Replace edits and upgrade the pack…';
const REDEPLOY ='Dataset and full re-deploy\u2026';
const NO_WORKERS = 'no workers — nothing to deploy to';
/** Only these two deploy lines are subtle text. Every other action, including "up to date", is a Tag. */
const SUBTLE_DEPLOY = new Set(['not in this deploy', NO_WORKERS, STAYS_DEPLOYED]);

/** One table row, the same shape for demo (setupRows) and live groups. Every column holds a non-empty string. */
type View = {
  id: string; group: string; workers: string; pulse: string; tone: TagColor; sources: string; mode: Mode;
  volume: string; cpu: string; does: string; actions: string[]; isDisabled: boolean; selected: boolean;
  /** Spec 089 D5: 'deployed' on a ticked deployed group in a re-run. */
  note?: string;
};

const toneOf = (t: string): TagColor => (t === 'warning' || t === 'success' ? t : 'default');

function pulseLabel(v: string | undefined): { label: string; tone: TagColor } {
  if (!v) return { label: 'not installed', tone: 'default' };
  return v === PACK_VERSION ? { label: `Pulse ${v}`, tone: 'success' } : { label: `Pulse ${v} · update`, tone: 'warning' };
}

/** planText's short step names as the action Tags of the What-the-deploy-does column. */
function actionTags(text: string, installed: string | undefined): string[] {
  const parts = text.split(', ');
  if (!parts.every((p) => p === 'pack' || p === 'dest' || p === 'route')) return [text];
  return parts.map((p) => (p === 'pack' ? (installed ? `upgrade pack → ${PACK_VERSION}` : `install pack ${PACK_VERSION}`) : p === 'dest' ? 'destination' : 'route'));
}

function demoViews(fleet: FleetData, c: Choices, settings: Parameters<typeof buildRows>[2]): View[] {
  return buildRows(fleet, c, settings).map((r) => ({
    id: r.key, group: r.name, workers: String(r.workers), pulse: r.pulse.label, tone: toneOf(r.pulse.tone),
    sources: r.sources, mode: r.mode === 'all' ? 'all' : 'selected', volume: r.volume, cpu: r.cpu,
    does: r.actions.join(', '), actions: r.actions, isDisabled: !r.selectable, selected: r.selected,
  }));
}
const STAYS = "This source stays inside the pack. Pulse's route is on the worker group, so it only sees events the pack sends to the worker group routes.";
const OWNER = 'Add a route with targetContext group (Send to Worker Group Routes), which needs Stream 4.17+, or move the source out of the pack.';

/** One read for the page. Unknown (or a failed read) is not treated as an old Stream. */
let versionOnce: Promise<string | undefined> | null = null;
function loadVersionOnce(): Promise<string | undefined> {
  if (!versionOnce) {
    versionOnce = (async () => {
      try {
        const body = await api<{ version?: string; items?: { version?: string }[] }>('/system/info');
        const v = body?.version ?? body?.items?.[0]?.version;
        return typeof v === 'string' ? v : undefined;
      } catch { return undefined; }
    })();
  }
  return versionOnce;
}

/**
 * One group's pack sources. A thrown read stays thrown: an empty list would look like
 * "this pack has no sources" and filterPicked would drop the record's keys.
 * Cribl-pulse is not in packIds, so it is never read.
 */
async function readPackSources(g: GroupRow): Promise<Src[]> {
  const version = await loadVersionOnce();
  if (!g.packIds.length) return [];
  const lists = await Promise.all(g.packIds.map(async (pack) => {
    const [inputs, routes] = await Promise.all([
      listPackInputs(g.id, pack),
      listPackRoutes(g.id, pack),
    ]);
    return classifyPack(pack, inputs, routes as PackRoute[], version);
  }));
  return lists.flat();
}

/** Group plus the pack ids this read closed over, so a later pack set is a different read. */
function packCacheKey(g: GroupRow): string {
  return `${g.id}\0${[...g.packIds].sort().join('\0')}`;
}

function classifyPack(pack: string, inputs: PackInput[], routes: PackRoute[], version: string | undefined): Src[] {
  const forward = streamPackForward(version);
  return inputs.map((i) => {
    const key = packInputKey(i.type, pack, i.id);
    if (!forward) return { key, label: key, tickable: false, pack, reach: 'no', versionBlock: true };
    const info = packReachInfo(routes, key);
    if (info.reach === 'yes') return { key, label: key, tickable: true, pack, reach: 'yes' };
    if (info.reach === 'maybe') return { key, label: key, tickable: true, pack, reach: 'maybe', routeId: info.routeId };
    return { key, label: key, tickable: false, pack, reach: 'no' };
  });
}

function ownKey(g: GroupRow, key: string): boolean {
  return g.own.some((s) => s.key === key);
}

/** Source ids a demo group can take from Copy: unlocked own inputs, and pack sources that reach the group. */
function demoListed(g: FleetGroup): Set<string> {
  const allow = new Set<string>();
  for (const s of g.sources) if (!s.locked) allow.add(s.id);
  for (const s of g.packSources) {
    if (s.locked || s.staysInPack || s.reach === 'no') continue;
    allow.add(s.id);
  }
  return allow;
}

/** Drop a previous id only once this group's pack sources are known and the id is not tickable. */
function filterPicked(g: GroupRow, extra: Src[], picked: string[]): string[] {
  const allow = new Set<string>();
  for (const s of g.own) if (s.tickable) allow.add(s.key);
  for (const s of extra) if (s.tickable) allow.add(s.key);
  return picked.filter((k) => allow.has(k));
}

/**
 * The group's own ticks after a Drawer Apply or an Include: filterPicked, but a source the record watched that now
 * uses QuickConnect (spec 086 D5) stays while it is still ticked. Dropping it is the user's untick, never automatic.
 */
function keepPicked(g: GroupRow, extra: Src[], picked: string[]): string[] {
  const allow = new Set(filterPicked(g, extra, picked));
  return picked.filter((k) => allow.has(k) || g.wasWatched.includes(k));
}

/** A group with a record starts from that record. Pack keys stay until that group's pack list is classified. */
function seed(g: GroupRow, fresh: Mode): Choice {
  if (!g.prev) return { on: false, mode: fresh, picked: [], rec: recSig(g) };
  const picked = g.packIds.length === 0 ? g.prev.inputs.filter((k) => ownKey(g, k)) : [...g.prev.inputs];
  return { on: false, mode: defaultSourceMode(g.prev), picked, rec: recSig(g) };
}

function recSig(g: GroupRow): string {
  return `${g.id}:${g.prev?.at ?? ''}:${(g.prev?.inputs ?? []).join(',')}`;
}

/**
 * Choices after the rows are (re)read. The first read seeds every group. A reload after a run keeps
 * a group's choice when its record is the same, and reseeds it from the new record when that group
 * was deployed, keeping it included so the rebuilt plan says what is left for it (up to date).
 */
function reseed(rows: GroupRow[], cur: Record<string, Choice> | null, fresh: Mode): Record<string, Choice> {
  const next: Record<string, Choice> = {};
  for (const g of rows) {
    const had = cur?.[g.id];
    if (had && had.rec === recSig(g)) { next[g.id] = had; continue; }
    const s = seed(g, fresh);
    next[g.id] = had ? { ...s, on: had.on && g.workerCount > 0 } : s;
  }
  return next;
}

/** Reads each group's packs, global inputs, and deployment record. Nothing is written. Pack sources wait until opened. */
function loadRows(): Promise<GroupRow[]> {
  return listGroups().then((gs) => Promise.all(gs.map(async (g) => {
    const [packs, inputs, prev] = await Promise.all([
      listPacks(g.id).catch(() => [] as { id: string; version?: string }[]),
      listInputs(g.id).catch(() => [] as Input[]),
      kvGet<Deployment | null>(`deployments/${g.id}`, null).catch(() => null),
    ]);
    return {
      id: g.id,
      workerCount: g.workerCount ?? 0,
      pulse: packs.find((p) => p.id === PACK_ID)?.version,
      own: markQuickConnect(inputs.map((i) => ({ id: i.id, type: i.type, picked: false, locked: false })), inputs)
        .map((s) => ({ key: `${s.type}:${s.id}`, label: `${s.type}:${s.id}`, tickable: !s.locked, ...(s.quickConnect ? { quickConnect: s.quickConnect } : {}) })),
      packIds: packs.map((p) => p.id).filter((id) => id !== PACK_ID),
      prev,
      qcEnabled: inputs.filter((i) => !i.disabled && isQuickConnect(i)).length,
      wasWatched: nowQuickConnect(prev?.inputs, inputs),
    };
  })));
}

/** ev/s for the watched keys, same match as Deploy: input equals the key, or starts with key + ':'. */
function evPerSec(fleet: { group: string; input: string; events_1h: number }[], group: string, keys: string[]) {
  let n = 0;
  for (const key of keys) {
    const hits = fleet.filter((e) => e.group === group && (e.input === key || e.input.startsWith(`${key}:`)));
    if (hits.length) n += Math.round(hits.reduce((t, e) => t + e.events_1h, 0) / 3600);
  }
  return n;
}

function planText(id: string, on: boolean, plan: ReturnType<typeof fleetPlan>) {
  if (!on) return 'not in this deploy';
  const bad = plan.invalid.find((x) => x.group === id);
  if (bad) return bad.reason;
  const lane = plan.lanes.find((l) => l.id === id);
  if (lane?.unchanged) return 'up to date';
  const ids = new Set((lane?.steps ?? []).map((s) => s.id.split('/')[1]));
  const bits = ['pack', 'dest', 'route'].filter((k) => ids.has(k));
  return bits.join(', ') || DASH;
}

function listed(g: GroupRow, extra: Record<string, Src[]>): Src[] {
  return [...g.own, ...(extra[g.id] ?? [])];
}

/**
 * A live group in the Drawer's shape (the demo FleetGroup): own inputs, then its classified pack
 * sources with their reach. A source that is not tickable (stays in its pack, or Stream is too old) is locked.
 */
function liveDrawerGroup(g: GroupRow, extra: Src[], fleet: { group: string; input: string; events_1h: number }[], c: Choice | undefined): FleetGroup {
  const one = (s: Src): FleetSource => ({
    id: s.key, type: s.key.split(':')[0], evs: evPerSec(fleet, g.id, [s.key]), picked: !!c?.picked.includes(s.key),
    ...(s.pack ? { pack: s.pack, reach: s.reach ?? 'yes' } : {}),
    ...(s.tickable ? {} : { locked: true }),
    ...(s.quickConnect ? { quickConnect: s.quickConnect } : {}),
    ...(g.wasWatched.includes(s.key) ? { wasWatched: true } : {}),
    ...(s.versionBlock ? { versionBlock: true } : {}),
    ...(s.routeId ? { routeId: s.routeId } : {}),
  });
  return {
    id: g.id, workers: g.workerCount, pulse: g.pulse, mode: c?.mode ?? 'selected', selected: !!c?.on,
    sources: g.own.map(one), packSources: extra.map(one),
  };
}

export function Setup() {
  const { settings, fleet, inventory, refresh, deployments, setup: setupState, newestDeployment, setSettings, stateSource, stateReason, rollupVerdict, rollupOldestS, loading: pulseLoading,
    run, runLoaded, startRerun, endRerun, rollupReadyAtS, rollupReady, stateReadsRollup, stateRollupOk } = usePulse();
  const { scope: timeScope } = useTimeScope();
  // Spec 063: the deployed mode (what pulse_state reads), its rollup_ok and the warm-up end, from data already loaded.
  const rv = rollupView({ setting: effectiveRollup(settings), stateReadsRollup, stateRollupOk, verdict: rollupVerdict, readyAtS: rollupReadyAtS, ready: rollupReady });
  /** Spec 044 §4: the snapshot the Overview reads, for lake.fresh, search.rollup and identity.sources (no request). */
  // Spec 063: in rollup mode, rollupOk is pulse_state's own rollup_ok (rollupView), not only the newest bucket.
  const healthSnap = useMemo(() => {
    const snap = healthSnapshot({ fleet, stateSource, stateReason, rollupVerdict });
    return snap && rv.rollupOk !== undefined ? { ...snap, rollupOk: rv.rollupOk } : snap;
  }, [fleet, stateSource, stateReason, rollupVerdict, rv.rollupOk]);
  // Spec 044 §2: the Next steps card; "Add a channel" opens AddChannelModal here so `choices` survives.
  const [channelIds, setChannelIds] = useState<string[] | null>(null);
  // Spec 058 D2: Email me… opens the same modal on its Email choice.
  const [channelInitial, setChannelInitial] = useState<'email' | undefined>();
  // §2: the nudge's minutes follow the page's refresh, with no timer of their own: Refresh (reloadAll), the end of
  // a refresh cycle (pulseLoading, a new fleet) and a deploy (a newer deployedAt) each move the clock to now.
  const [guideNow, bumpGuideNow] = useGuideClock([pulseLoading, fleet, newestDeployment?.at]);
  const guideSrc = useMemo(() => guideSources(fleet), [fleet]);
  const steps = useNextSteps({ setup: setupState, deployedAt: newestDeployment?.at, nowMs: guideNow, targets: settings.notify?.targets ?? [],
    email: settings.notify?.email ?? '', routeTargets: (settings.notify?.routes ?? []).flatMap((r) => r.targets), sources: guideSrc,
    rollup: { setting: effectiveRollup(settings), deployedMode: rv.deployedMode, ready: rollupReady } });
  const openAddChannel = async (initial?: 'email') => {
    let ids: string[] = [];
    try { ids = (await listTargets()).map((x) => x.id); } catch { /* the modal still opens; a clash is caught by Cribl */ }
    setChannelInitial(initial);
    setChannelIds(ids);
  };
  const [rows, setRows] = useState<GroupRow[] | null>(null);
  const [groupsErr, setGroupsErr] = useState('');
  const [err, setErr] = useState('');
  const [fresh, setFresh] = useState<Mode>('all');
  const [choices, setChoices] = useState<Record<string, Choice> | null>(null);
  const [q, setQ] = useState('');
  const [copyTo, setCopyTo] = useState<string[]>([]);
  const [dropped, setDropped] = useState<number | null>(null);
  const [packExtra, setPackExtra] = useState<Record<string, Src[]>>({});
  const [schedulesOn, setSchedulesOn] = useState(true);
  // Spec 068 D4: what the next Deploy deploys. Each Deploy button sets it, so the plan, the confirmation and the run view agree.
  const [scope, setScope] = useState<DeployScope>('all');
  const [guideOff, setGuideOff] = useState(false);
  const [params, setParams] = useSearchParams();
  const [ask, setAsk] = useState(false);
  // Successful pack reads for this visit only. Leaving Settings unmounts Setup, so the next
  // visit reads again (a pack added later, or a source the first read missed). A rejected
  // read is removed, so the next include or open tries the same packs again.
  const packCache = useRef(new Map<string, Promise<Src[]>>());
  // Demo (plain npm run dev): the fixed fleet from loadFleet(), rows from setupRows. Nothing is written.
  const [demo] = useState(() => hostMode() === 'demo');
  const [demoFleet, setDemoFleet] = useState<FleetData | null>(null);
  const [searchInfo, setSearchInfo] = useState<FleetData['search'] | null>(null);
  const [demoChoices, setDemoChoices] = useState<Choices | null>(null);
  const [showPlan, setShowPlan] = useState(false);
  // Spec 062 D1/D3: the run view opens on the live plan (or run), or on the kept last run (runs/last), at a step.
  const [planSource, setPlanSource] = useState<'live' | 'last'>('live');
  const [planFocus, setPlanFocus] = useState<string | undefined>(undefined);
  const [lastRun, setLastRun] = useState<RunLog | null>(null);
  // Spec 080 D11: the listen window (app KV setup/listen). The Listen step reads it when it opens, so a reload resumes there.
  const [listenWin, setListenWin] = useState<ListenWindow | null>(null);
  const readListenWin = () => kvGet<ListenWindow | null>(LISTEN_KEY, null);
  // Spec 080 D6 step 3: what the Sender keys step read, and the keys the user picked over the recommendation, by sourceId
  // (`<group>/<input>`): the same input id on two worker groups is two sources with two choices.
  const [keysState, setKeysState] = useState<KeysState | null>(null);
  const [extraRules, setExtraRules] = useState<Record<string, string[]>>({});
  const [keyPicks, setKeyPicks] = useState<Record<string, string>>({});
  const [detailSrc, setDetailSrc] = useState<SourceKeys | null>(null);
  // Spec 068 D2/D3: a first run (nothing deployed yet) is guided: Stream, Listen, Sender keys, Search, then Deploy.
  // Spec 089: a re-run (app KV setup/guide, read by the provider) is guided too.
  const rerun = parseGuideRun(run);
  // Spec 089: in a re-run each source starts from the key Pulse uses today; on a first run, from the recommendation.
  const chosenNow = keysState ? chosenKeys(keysState.sources, keyPicks, !!rerun) : {};
  // Spec 089 D6 (review fix): the Sender keys step drops a first-run window in a re-run too, like the Listen step, so
  // opening ?view=keys before listening again never shows the old window's probe data.
  const keysWin = rerun ? rerunWin(listenWin, rerun.startedAt) : listenWin;
  const readKeysWin = () => readListenWin().then((w) => (rerun ? rerunWin(w, rerun.startedAt) : w));
  const guided = isGuided({ guideOff, loading: pulseLoading || runLoaded === false, newest: newestDeployment, run: rerun });
  const [rerunAsk, setRerunAsk] = useState(false);
  // Spec 089 D9: the keys that change in this re-run (`<group>/<input>: <old> → <new>`), for the Deploy confirmation.
  const keyChanges = rerun && keysState ? keyChangeLines(keysState.sources, chosenNow) : [];
  /** The 078 load picker counts the senders after the choice, per source (not the last hour's heartbeats). */
  const afterCensus: SourceCensus[] | undefined = keysState?.sources.length
    ? keysState.sources.map((s) => ({ worker_group: s.worker_group, input: s.input, senders: sendersAfter([s], chosenNow).after,
      perMinute: 0, churn: 0, srcs: [], suspect: false }))
    : undefined;
  // A run started from this page (Deploy, Retry, Retry from here, Skip): the run view keeps showing it once it ends,
  // instead of the rebuilt plan with every step waiting, until the window is closed.
  const [followRun, setFollowRun] = useState(false);
  const openRun = (source: 'live' | 'last', focus?: string) => { setPlanSource(source); setPlanFocus(focus); setFollowRun(false); setShowPlan(true); };
  const closeRun = () => { setShowPlan(false); setFollowRun(false); };
  const [sortDir, setSortDir] = useState<'ascending' | 'descending'>('ascending');
  // Drawer "Sources on <group>" (demo and live): the group it is open on, and a counter so each open mounts fresh ticks.
  const [drawer, setDrawer] = useState<{ id: string; n: number } | null>(null);
  const [deployDrawer, setDeployDrawer] = useState<string | null>(null);
  const [showBackups, setShowBackups] = useState(false);
  const [showDiag, setShowDiag] = useState(false);
  const [replaceFor, setReplaceFor] = useState<string | null>(null);
  // Start the reads once, after mount (useMountedLoad runs them in useEffect). A result that lands after
  // unmount is dropped: alive() is false then. Selection is derived during render (useChanged), not in an effect.
  const isMounted = useMountedLoad((alive) => {
    if (demo) {
      void loadFleet().then((f) => {
        if (!alive()) return;
        setDemoFleet(f); setDemoChoices(defaultChoices(f)); setSearchInfo(f.search);
      }).catch((e: unknown) => { if (alive()) setErr(String(e)); });
      return;
    }
    void loadRows().then((r) => { if (alive()) { setRows(r); setGroupsErr(''); } }).catch((e: unknown) => { if (alive()) setGroupsErr(groupsReadErr(e)); });
    void loadVersionOnce();
    // Live first paint goes through loadFleet() too (spec 039 §2), so the Search section shows its
    // `<n> saved searches · <m> lookups` line and the outdated tag on open, not only after Refresh.
    // A failure here only leaves that line hidden: the rows above report their own read error.
    // groups: false — loadRows() above already reads every group; only the Search status is needed here.
    void loadFleet({ groups: false }).then((f) => { if (alive()) setSearchInfo(f.search); }, () => undefined);
    // Spec 062 D3: the last run's outcome (app KV runs/last), shown under the summary bar.
    void loadRunLog().then((l) => { if (alive()) setLastRun((cur) => cur ?? l); }, () => undefined);
  });

  // Spec 043 §1/§5: the version line, two loads running, the upgrade banner. Reads only (GET): on mount, and again
  // after every run or Retry (FleetRunner's onDone, before its onSettle), a restore, Replace edits and Refresh, so
  // what was just deployed no longer shows as waiting.
  const [statusReads, setStatusReads] = useState(0);
  const statusGroups = useMemo(() => (demo ? demoFleet?.groups : rows)?.map((g) => ({ id: g.id, pack: g.pulse ?? null })) ?? null, [demo, demoFleet, rows]);
  const deployStatus = useDeployStatus({ settings, records: deployments, groups: statusGroups, reads: statusReads });
  // Spec 043 §4: the review Drawer (Review changes, the banners, the confirmation). Keep mine is page state only.
  const review = useReview({ demo, status: deployStatus, settings, groups: statusGroups });
  const installed = deployStatus?.review.installed ?? null;
  // Spec 044 §3 (D5/D6): both choices open in place; the Modals render below, so `choices` is never re-initialised.
  const [loadOpen, setLoadOpen] = useState(false);
  // D7: the confirmation's first page (the load choice) is a page of the same Modal, never a second one.
  const [pick, setPick] = useState<SearchLoad>(RECOMMENDED_LOAD);
  const [touched, setTouched] = useState(false);
  const setPicked = (l: SearchLoad) => { setTouched(true); setPick(l); };
  const [pickRc, setPickRc] = useState<RollCall | null>(null);
  // Spec 081 D10/D11: the census over the Listen window, and the Discovery built from it with the chosen keys.
  const listenRows = useListenCensus(ask && guided && !!keysState?.sources.length, settings.dataset, listenWin, slotted(settings));
  const listenDisc: Discovery | undefined = guided && keysState?.sources.length && listenRows
    ? discoveryFromListen(keysState.sources, chosenNow, afterCensus ?? [], listenRows) : undefined;
  const preselect = preselectLoad(settings.searchLoadChosenAt, settings.searchLoad, listenDisc);
  const pickLoad = touched ? pick : preselect; // local state only: the user's tile, else the preselection
  const [pickAck, setPickAck] = useState(false); // spec 046 D8 step 5: the tick for every 5 minutes, never stored
  const [kept, keepInProduct] = useKeepInProduct(demo);
  // Demo has no KV behind it: the choice stays in page state only.
  // Spec 083 D13: the pick was confirmed (the switch warning sits above the button that calls this). Saving it does not
  // set periodSince (review R3): the Setup deploy does (hb-period per group, then the Search plan, which settles
  // periodSince against deployments/search when it runs, and its record), and syncSince carries it into the page.
  const saveLoad = async (c: LoadChoice) => {
    setSettings(demo ? { ...settings, ...c } : await saveLoadChoice({ ...settings, ...c }, c)); setLoadOpen(false);
  };
  const syncSince = () => { if (!demo) void withDeployedSince(settings).then((s) => { if (s.periodSince !== settings.periodSince) setSettings(s); }); };  // Spec 081 F6: the demo deploy records the saved period (page memory), and the status reads its searches back.
  // Spec 083 D13 (review R3): a run also takes the periodSince its deploy saved into the page (syncSince, above).
  const rereadStatus = () => { setStatusReads((n) => n + 1); syncSince(); };
  const demoDeployNow = () => { void import('../lib/demo').then((d) => { d.demoDeploy(normalizeLoad(settings.searchLoad)); setAsk(false); rereadStatus(); }); };

  const sig = rows ? rows.map(recSig).join('|') : '';
  const sigChanged = useChanged(sig);
  const freshChanged = useChanged(fresh);
  if (rows && (choices === null || sigChanged || freshChanged)) {
    if (choices === null || sigChanged) setChoices(reseed(rows, choices, fresh));
    else {
      const next: Record<string, Choice> = {};
      for (const g of rows) next[g.id] = g.prev && choices[g.id] ? choices[g.id] : seed(g, fresh);
      setChoices(next);
    }
  }
  // Spec 089 D5: the groups with a deployments/<group> record (demo: the groups running Pulse). In a re-run, step 1
  // starts from them: once per re-run, the deployed groups with workers are ticked with their watched sources (the
  // record's inputs, as seed() reads them) and every other group starts unticked.
  const deployedGroups = demo ? (demoFleet?.groups ?? []).filter((g) => !!g.pulse).map((g) => g.id)
    : (rows ?? []).filter((g) => !!g.prev).map((g) => g.id);
  /** The final Deploy plan (D6 step 5) for one group: the guide only, with only the keys chosen for that group. The plan
      merges them over the saved keys at run time. After Measure keys (D7) on an existing install there is none. */
  // Spec 089 D9: in a re-run a deployed group gets the final plan only when one of its sources changes its key.
  const finalFor = (group: string) => rerunFinal(finalTarget(guided, keysState?.sources, chosenNow, group),
    { rerun: !!rerun, deployed: deployedGroups.includes(group), group, sources: keysState?.sources, chosen: chosenNow });
  const [seededRun, setSeededRun] = useState<number | null>(null);
  if (rerun && seededRun !== rerun.startedAt) {
    if (demo && demoFleet && demoChoices) {
      const on = rerunTicks(demoFleet.groups.map((g) => ({ id: g.id, workers: g.workers, deployed: !!g.pulse })));
      setDemoChoices({ ...demoChoices, selected: on });
      setSeededRun(rerun.startedAt);
    } else if (!demo && rows && choices) {
      const on = new Set(rerunTicks(rows.map((g) => ({ id: g.id, workers: g.workerCount, deployed: !!g.prev }))));
      const next: Record<string, Choice> = {};
      for (const g of rows) next[g.id] = on.has(g.id) ? { ...seed(g, fresh), on: true } : { ...(choices[g.id] ?? seed(g, fresh)), on: false };
      setChoices(next);
      setSeededRun(rerun.startedAt);
    }
  }
  const choice = choices ?? {};
  const liveTargets = (rows ?? []).filter((g) => choice[g.id]?.on).map((g) => {
    const c = choice[g.id];
    const final = finalFor(g.id);
    return { group: g.id, mode: c.mode, inputs: c.mode === 'all' ? [] : c.picked, prev: g.prev, installed: g.pulse, ...(final ? { final } : {}) };
  });
  const targets = demo ? (demoFleet && demoChoices ? demoTargets(demoFleet, demoChoices) : []) : liveTargets;
  const planLink = { origin: hostOrigin(), base: window.CRIBL_BASE_PATH };
  // Keep mine (§4): alertsPlan(…, { keep }) decides which Search steps go; the fleet plan drops exactly those.
  const keepIds = review.model.edited.filter((r) => review.keep.has(r.id)).map(keepStepId);
  const unclassified = useMemo(() => unclassifiedCount(fleet ?? [], inventory ?? {}), [fleet, inventory]);
  const searchFull = alertsPlan(settings, schedulesOn, undefined, [], planLink);
  const searchKept = keepIds.length ? alertsPlan(settings, schedulesOn, undefined, [], planLink, { keep: keepIds }) : null;
  // One plan per scope (spec 068 D4). No backup, no write (§7): the Search steps get back the needs fleetPlan replaces (search/backup among them).
  // The kept plan's steps themselves, not only their ids: a kept notification has no step of its own, so the Search
  // lane runs the kept plan's code, which skips that write.
  const planFor = (sc: DeployScope) => {
    const inp = planInputs(sc, targets);
    const full = withSearchNeeds(fleetPlan(inp.targets, settings, { alerts: inp.alerts, enabled: schedulesOn, link: planLink }), inp.alerts ? searchFull : []);
    const built = inp.alerts && searchKept ? withKept(full, searchFull.map((st) => st.id), searchKept) : full;
    // Spec 079 D3: each route step whose route lost the unclassified senders (now P4) names them, with the count from
    // the snapshot this page already holds.
    return inp.alerts ? planWithP4RouteWarnings(built, settings.notify?.routes ?? [], unclassified) : built;
  };
  const plans: Record<DeployScope, ReturnType<typeof planFor>> = { all: planFor('all'), stream: planFor('stream'), search: planFor('search') };
  const plan = plans[scope];
  const scopeState = (sc: DeployScope) => {
    const blocked = scopeBlocked(sc, plans[sc].invalid.length, targets.length);
    // Every ticked group is up to date and Search is not in this deploy: there is nothing to run.
    return { blocked, upToDate: !blocked && plans[sc].steps.length === 0 };
  };
  const shown = filterGroups(rows ?? [], q, (g) => g.id);

  function packList(g: GroupRow): Promise<Src[]> {
    const key = packCacheKey(g);
    const hit = packCache.current.get(key);
    if (hit) return hit;
    const slot: { current?: Promise<Src[]> } = {};
    const pending = readPackSources(g).then(
      (extra) => extra,
      (err: unknown) => {
        if (slot.current && packCache.current.get(key) === slot.current) packCache.current.delete(key);
        throw err;
      },
    );
    slot.current = pending;
    packCache.current.set(key, pending);
    return pending;
  }
  /** After a run with nothing left to Retry: read the records and Pulse versions again, so fleetPlan is rebuilt from them. */
  function reloadRows(): Promise<void> {
    return loadRows().then((r) => { if (isMounted()) { setRows(r); setGroupsErr(''); } }, (e: unknown) => { if (isMounted()) setGroupsErr(groupsReadErr(e)); throw e; });
  }
  function remember(id: string, extra: Src[]) {
    setPackExtra((p) => (p[id] ? p : { ...p, [id]: extra }));
  }
  function toggleOn(id: string) {
    const g = rows?.find((r) => r.id === id);
    if (!g?.workerCount || !choices?.[id]) return;
    const wantOn = !choices[id].on;
    const pickedNow = choices[id].picked;
    const recordUnknown = (g.prev?.inputs ?? []).some((k) => !ownKey(g, k));
    const pickedUnknown = pickedNow.some((k) => !ownKey(g, k));
    // Classify before the inputs go to fleetPlan when the record (or the ticks) hold keys that are not group sources.
    const mustLoad = wantOn && g.packIds.length > 0 && !packExtra[id] && (recordUnknown || pickedUnknown);
    const apply = (extra: Src[] | undefined) => {
      setChoices((cur) => {
        if (!cur?.[id]) return cur;
        const picked = wantOn && extra ? keepPicked(g, extra, cur[id].picked) : cur[id].picked;
        return { ...cur, [id]: { ...cur[id], on: wantOn, picked } };
      });
    };
    if (!mustLoad) { apply(packExtra[id]); return; }
    void packList(g).then((extra) => { setErr(''); remember(id, extra); apply(extra); }).catch(() => { setErr(PACK_READ_ERR); });
  }
  function setMode(id: string, mode: Mode) {
    setChoices((c) => c && { ...c, [id]: { ...c[id], mode } });
  }
  function keysFrom(g: GroupRow, extra: Src[], c: Choice): string[] {
    const allow = new Set(filterPicked(g, extra, listed(g, { [g.id]: extra }).map((s) => s.key)));
    if (c.mode === 'all') return [...allow];
    return c.picked.filter((k) => allow.has(k));
  }
  /** Copy the drawer's current ticks onto the checked groups. Ids the target does not list are dropped. */
  function copySources(fromIds?: string[]) {
    // Demo has no live rows: the same drop-and-pick rules write demoChoices, which is what the table reads.
    if (demo) {
      if (!demoFleet || !drawer) return;
      const src = demoFleet.groups.find((g) => g.id === drawer.id);
      if (!src) return;
      const keys = fromIds ?? drawerPicked();
      const targets = copyTo.map((id) => demoFleet.groups.find((g) => g.id === id)).filter((g): g is FleetGroup => !!g);
      let n = 0;
      const patch: Record<string, string[]> = {};
      for (const g of targets) {
        const allow = demoListed(g);
        const keep = keys.filter((k) => allow.has(k));
        n += keys.length - keep.length;
        patch[g.id] = keep;
      }
      setDemoChoices((c) => {
        if (!c) return c;
        const modes = { ...c.modes };
        const picks = { ...c.picks };
        for (const id of Object.keys(patch)) {
          modes[id] = 'pick';
          picks[id] = patch[id];
        }
        return { ...c, modes, picks };
      });
      setDropped(n);
      return;
    }
    const src = drawer ? rows?.find((g) => g.id === drawer.id) ?? null : null;
    if (!src || !choices?.[src.id] || !rows) return;
    const targets = copyTo.map((id) => rows.find((g) => g.id === id)).filter((g): g is GroupRow => !!g);
    const srcChoice = choices[src.id];
    const srcKnown = packExtra[src.id] ?? (src.packIds.length === 0 ? [] : undefined);
    const preview = fromIds ?? (srcKnown ? keysFrom(src, srcKnown, srcChoice) : srcChoice.picked);
    const needs = (fromIds ? false : srcKnown === undefined) || targets.some((g) => g.packIds.length > 0 && !packExtra[g.id] && preview.some((k) => !ownKey(g, k)));
    const allowOf = (g: GroupRow, extra: Src[]) => new Set(filterPicked(g, extra, [...g.own.map((s) => s.key), ...extra.map((s) => s.key)]));
    const apply = (keys: string[], extras: Record<string, Src[]>) => {
      let n = 0;
      const patch: Record<string, string[]> = {};
      for (const g of targets) {
        const keep = keys.filter((k) => allowOf(g, extras[g.id] ?? []).has(k));
        n += keys.length - keep.length;
        patch[g.id] = keep;
      }
      setChoices((cur) => {
        if (!cur) return cur;
        const next = { ...cur };
        for (const id of Object.keys(patch)) next[id] = { ...cur[id], mode: 'selected', picked: patch[id] };
        return next;
      });
      setDropped(n);
    };
    if (!needs && (srcKnown || fromIds)) { apply(preview, packExtra); return; }
    void (async () => {
      try {
        const srcExtra = srcKnown ?? await packList(src);
        remember(src.id, srcExtra);
        const keys = fromIds ?? keysFrom(src, srcExtra, srcChoice);
        const extras: Record<string, Src[]> = { ...packExtra, [src.id]: srcExtra };
        for (const g of targets) {
          if (extras[g.id]) continue;
          extras[g.id] = g.packIds.length > 0 && keys.some((k) => !ownKey(g, k)) ? await packList(g) : [];
          if (extras[g.id].length || g.packIds.length) remember(g.id, extras[g.id]);
        }
        setErr('');
        apply(keys, extras);
      } catch { setErr(PACK_READ_ERR); }
    })();
  }

  const liveViews: View[] = shown.map((g) => {
    const c = choice[g.id] ?? { on: false, mode: 'selected' as Mode, picked: [] as string[] };
    const all = listed(g, packExtra);
    const keys = c.mode === 'all' ? all.filter((s) => s.tickable).map((s) => s.key) : c.picked;
    // A was-watched QuickConnect source is still in the choice until unticked (D5), so it counts, as in the Drawer.
    const total = all.filter((s) => !s.quickConnect || g.wasWatched.includes(s.key)).length;
    // Spec 086 D4: a group set to All (the next deploy watches every source, whatever the record held) says what All
    // skips, as Deploy.tsx does. A group on Pick shows its own "x of y".
    const everyExcept = c.mode === 'all' ? everyExceptText(g.qcEnabled) : undefined;
    const ev = evPerSec(fleet, g.id, keys);
    const p = pulseLabel(g.pulse);
    const none = !g.workerCount;
    const does = none ? NO_WORKERS : planText(g.id, c.on, plans.stream);
    return {
      id: g.id, group: g.id, workers: String(g.workerCount), pulse: p.label, tone: p.tone,
      sources: none ? DASH : everyExcept ?? (c.mode === 'all' ? `All sources (${keys.length})` : `${c.picked.length} of ${total}`), mode: c.mode,
      volume: none ? DASH : formatVolume(ev), cpu: none ? DASH : formatCpu(ev * CPU_PER_EVS),
      does, actions: none ? [NO_WORKERS] : actionTags(does, g.pulse), isDisabled: none, selected: !none && !!c.on,
    };
  });
  const demoShown = demo && demoFleet && demoChoices
    ? filterGroups(demoViews(demoFleet, { ...demoChoices, newDefault: fresh === 'all' ? 'all' : 'pick' }, settings), q, (v) => v.id)
    : [];
  // Spec 043 §9: a group whose pack is edited keeps it ("pack kept (edited)") and can replace the edits on purpose.
  // Live only: the demo fixture's edits belong to the Review Drawer sample, not to the demo rows.
  const editsOf = (id: string) => (demo ? [] : review.model.packEdits.filter((e) => e.group === id));
  const markEdited = (v: View): View => {
    const n = editsOf(v.id).length;
    if (!n || v.isDisabled) return v;
    const installed = v.pulse.replace(/^Pulse /, '').replace(/ · .*$/, '');
    return { ...v, pulse: `Pulse ${installed} · edited on the group`, tone: 'warning',
      does: v.does.replace(/upgrade pack[^,]*/, EDITED_KEPT), actions: v.actions.map((a) => (/^(upgrade pack|pack$)/.test(a) ? EDITED_KEPT : a)) };
  };
  // Spec 089 D5: in a re-run a ticked deployed group is marked 'deployed'; unticked, it stays as it is (no removal).
  const markRerun = (v: View): View => {
    const note = v.isDisabled ? undefined : deployedNote({ rerun: !!rerun, deployed: deployedGroups.includes(v.id), ticked: v.selected });
    if (!note) return v;
    return note === STAYS_DEPLOYED ? { ...v, does: note, actions: [note] } : { ...v, note };
  };
  const items = (demo ? demoShown : liveViews).map(markEdited).map(markRerun)
    .sort((a, b) => (sortDir === 'ascending' ? 1 : -1) * a.id.localeCompare(b.id));
  const groupCount = demo ? demoFleet?.groups.length ?? 0 : rows?.length ?? 0;
  const loading = demo ? demoFleet === null && !err : rows === null && !groupsErr;
  const emptyLive = !demo && !groupsErr && rows !== null && rows.length === 0;

  /** The Table's selection is Include: a row ticked or cleared toggles that group in or out of the deploy. */
  function onSelect(keys: 'all' | Set<Key>) {
    const want = new Set(items.filter((v) => !v.isDisabled && (keys === 'all' || keys.has(v.id))).map((v) => v.id));
    if (demo) {
      setDemoChoices((c) => c && { ...c, selected: [...c.selected.filter((id) => !items.some((v) => v.id === id)), ...want] });
      return;
    }
    for (const v of items) if (!v.isDisabled && v.selected !== want.has(v.id)) toggleOn(v.id);
  }
  /** Demo and live alike: Pick opens the Drawer and only its Apply sets the group to Pick, so Cancel leaves the row as it was. */
  function onMode(id: string, mode: Mode) {
    if (mode === 'selected') { openDrawer(id); return; }
    if (demo) { setDemoChoices((c) => c && { ...c, modes: { ...c.modes, [id]: 'all' } }); return; }
    setMode(id, 'all');
  }
  /** Live reads (and classifies) the group's pack sources first, so the Drawer mounts with every source and its reach. */
  function openDrawer(id: string) {
    if (drawer?.id !== id) { setCopyTo([]); setDropped(null); }
    const next = () => setDrawer((d) => ({ id, n: (d?.n ?? 0) + 1 }));
    if (demo) { next(); return; }
    const g = rows?.find((r) => r.id === id);
    if (!g) return;
    void packList(g).then((extra) => {
      if (!isMounted()) return;
      setErr('');
      remember(g.id, extra);
      next();
    }).catch(() => { if (isMounted()) setErr(PACK_READ_ERR); });
  }
  const liveDrawerRow = !demo && drawer ? rows?.find((g) => g.id === drawer.id) ?? null : null;
  const drawerGroup: FleetGroup | null = !drawer ? null
    : demo ? demoFleet?.groups.find((g) => g.id === drawer.id) ?? null
      : liveDrawerRow ? liveDrawerGroup(liveDrawerRow, packExtra[liveDrawerRow.id] ?? [], fleet, choice[liveDrawerRow.id]) : null;
  // Spec 082 D9: the Overview's Watch it opens this group's sources Drawer (`?sourcesOf=<group>`), once the groups are read.
  const sourcesOf = params.get('sourcesOf');
  function drawerPicked(): string[] {
    if (!drawerGroup) return [];
    const every = [...drawerGroup.sources, ...drawerGroup.packSources];
    if (!demo) {
      const c = choice[drawerGroup.id];
      return c?.mode === 'all' ? every.filter((s) => !s.locked).map((s) => s.id) : c?.picked ?? [];
    }
    if (!demoChoices) return [];
    const mode = demoChoices.modes[drawerGroup.id] ?? (drawerGroup.mode === 'all' ? 'all' : 'pick');
    if (mode === 'all') return every.map((s) => s.id);
    return demoChoices.picks[drawerGroup.id] ?? every.filter((s) => s.picked).map((s) => s.id);
  }
  function applyDrawer(ids: string[]) {
    if (!drawer) return;
    const id = drawer.id;
    if (demo) setDemoChoices((c) => c && { ...c, modes: { ...c.modes, [id]: 'pick' }, picks: { ...c.picks, [id]: ids } });
    else if (liveDrawerRow) {
      const picked = keepPicked(liveDrawerRow, packExtra[id] ?? [], ids);
      setChoices((c) => (c?.[id] ? { ...c, [id]: { ...c[id], mode: 'selected', picked } } : c));
    }
    setDrawer(null);
  }

  /**
   * Refresh: loadFleet() again (demo fleet, or the live Search status); live rows are read again by loadRows().
   * Live asks loadFleet() for no groups, so each group is read once per click (packs, inputs, record) and
   * pack inputs wait until a group's sources are opened (031) — the proxy allows 100 requests/minute.
   */
  function reloadAll() {
    rereadStatus();
    bumpGuideNow(); // the nudge's "Deployed N min ago" refreshes with the page (spec 044 §2)
    setErr('');
    setGroupsErr('');
    packCache.current.clear();
    setPackExtra({});
    void loadFleet({ groups: demo }).then((f) => {
      if (!isMounted()) return;
      if (demo) setDemoFleet(f);
      setSearchInfo(f.search);
    }).catch((e: unknown) => { if (isMounted()) setErr(String(e)); });
    if (!demo) void loadRows().then((r) => { if (isMounted()) { setRows(r); setGroupsErr(''); } }).catch((e: unknown) => { if (isMounted()) setGroupsErr(groupsReadErr(e)); });
  }

  // Spec 043 §4: the plan's rows, then the review's: `<old load> → <new load>` (LOAD_LABEL), `pulse_state: query changed (Pulse x)`.
  const searchInPlan = plan.lanes.some((l) => l.id === 'search' && l.steps.length > 0);
  // Spec 063 D4: say it before it happens when the deploy would publish rollup mode over a rollup still filling.
  const pauseRow = demo ? null : warmupPauseRow({ search: searchInPlan, setting: effectiveRollup(settings), recordedMode: deployStatus?.recordedMode,
    verdict: rollupVerdict, ready: rollupReady, readyAtS: rollupReadyAtS, nowS: guideNow / 1000, lookbackS: lookbackSeconds(settings.learning.LOOKBACK) });
  const modalRows = [...confirmRows(plan.lanes, planInputs(scope, targets).targets, settings.destination), ...(pauseRow ? [pauseRow] : []),
    ...changeRows(searchInPlan ? review.model : { ...review.model, upgrade: null, edited: [] }, review.keep, APP_VERSION)];
  const groupLanes = plan.lanes.filter((l) => l.id !== 'search' && l.id !== 'shared' && l.steps.length > 0).map((l) => l.id);
  // What the confirmation reads when it opens (GET / one search, never a write): the commits, the open incidents.
  const confirmRead = useConfirmReads(ask && !demo, groupLanes,
    searchInPlan && pauses(deployStatus?.review.installed ?? null, normalizeLoad(settings.searchLoad)));
  const reviewLines = confirmNotes({
    search: searchInPlan,
    counts: demo ? DEMO_COUNTS : deployStatus?.review.counts ?? null,
    groups: groupLanes.map((group) => ({ group, commit: confirmRead?.commits.find((c) => c.group === group)?.commit ?? null })),
    installed: demo ? deployStatus?.review.installed ?? 'standard' : deployStatus?.review.installed ?? null,
    target: normalizeLoad(settings.searchLoad),
    open: confirmRead?.open ?? 0,
  });
  // Spec 083 D13: a deploy that switches the refresh period Search runs says, in its confirmation, that the count restarts.
  const switching = searchInPlan && !!installed && installed !== 'mixed' && installed !== normalizeLoad(settings.searchLoad);
  // Spec 089 D9: a re-run's confirmation adds the key changes: the count, each `<group>/<input>: <old> → <new>`, the 074 sentence.
  const keySection = keyChanges.length ? [keyChangeHead(keyChanges.length), ...keyChanges, KEY_CHANGE_NOTE] : [];
  const confirmLines = switching ? [...reviewLines, switchConfirmation('refresh period', Date.now()), ...keySection] : [...reviewLines, ...keySection];
  // Spec 089 D9: nothing differs from today (no Stream step, no key change, Search has nothing waiting).
  const nothing = nothingToDeploy({ rerun: !!rerun, streamSteps: plans.stream.steps.length, invalid: plans.all.invalid.length, keyChanges: keyChanges.length,
    search: { read: !!deployStatus && deployStatus.review.drift !== null && deployStatus.review.pending !== null, waiting: deployStatus?.waiting ?? 0, mixed: !!deployStatus?.mixed } });
  // Summary bars: demo reads the pure setupRows summary; live counts the ticked groups the same way.
  const liveTotals = (() => {
    const t = { groups: 0, sources: 0, cpu: 0 };
    if (!rows) return t;
    const ticked = rows.filter((g) => g.workerCount > 0 && choice[g.id]?.on);
    for (const g of ticked) {
      const c = choice[g.id] ?? { on: false, mode: 'selected' as Mode, picked: [] as string[] };
      const classified = packExtra[g.id];
      const tickablePack = g.packIds.length === 0 ? 0 : classified === undefined ? null : classified.filter((s) => s.tickable).length;
      t.sources += watchedSourceCount({
        mode: c.mode === 'all' ? 'all' : 'pick',
        pickCount: c.picked.length,
        ownInputs: g.own.filter((s) => s.tickable).length,
        tickablePack,
      });
      const keys = c.mode === 'all' ? listed(g, packExtra).filter((s) => s.tickable).map((s) => s.key) : c.picked;
      t.cpu += evPerSec(fleet, g.id, keys) * CPU_PER_EVS;
    }
    t.groups = ticked.length;
    return t;
  })();
  const demoSummary = demo && demoFleet && demoChoices ? buildSummary(demoFleet, { ...demoChoices, search: true }, settings) : null;
  const watched = demoSummary ? { groups: demoSummary.groups, sources: demoSummary.sources } : { groups: liveTotals.groups, sources: liveTotals.sources };
  /** The worker-group part of the summary, with or without the `alerts` word (Stream says none, Overview says it). */
  const baseSummaryFor = (alerts: boolean) => (demo
    ? (demoFleet && demoChoices ? buildSummary(demoFleet, { ...demoChoices, search: alerts }, settings).text : '')
    : rows ? summaryLine({ groups: liveTotals.groups, sources: liveTotals.sources, alerts, cpu: liveTotals.cpu }) : '');
  // Spec 044 §3: the summary bar repeats the two choices (load, alert destinations).
  const loadChosen = isLoadChosen(settings, installed);
  const tail = summaryTail(settings.searchLoad, loadChosen, settings.notify?.targets ?? [], settings.notify?.email ?? '');
  const summaryOf = (sc: DeployScope): string => {
    if (sc === 'search') return tail;
    const base = baseSummaryFor(sc === 'all');
    return base && sc === 'all' ? `${base} \u00b7 ${tail}` : base;
  };
  const planLanes = plan.lanes.filter((l) => l.steps.length > 0);

  // Spec 068 D2/D3: the view is `?view=`; `guided` (above) says whether this is the first-run guide.
  // Spec 080 D6: Listen and Sender keys are steps of the guide only; outside the guide they fall back to Overview,
  // except the Measure keys results (D7: `?view=keys&groups=…`), which show the Sender keys table for those groups.
  const view: SetupView = resolveSetupView(params.toString(), guided);
  const measuredGroups = groupsOfSearch(params.toString());
  const go = (v: SetupView) => setParams((p) => { const n = new URLSearchParams(p); n.set('view', v); return n; });
  const step = guideIndex(view);
  const SUB: Record<SetupView, string> = { overview: 'One plan for the whole fleet', stream: 'The worker groups Pulse watches',
    listen: 'Pulse measures every sender key for a few minutes', keys: 'Choose the key that names the senders of each source',
    search: 'Scheduled detection and notifications in Cribl Search' };
  return (
    <Page crumbs={[{ label: 'Setup' }]} sub={SUB[view]}>
      <FleetRunner demo={demo} onDemoDeploy={demo ? demoDeployNow : undefined} lanes={plan.lanes} steps={plan.steps} rows={modalRows} open={ask} onStart={() => { openRun('live'); setFollowRun(true); }}
        intro={firstConfirmPage(loadChosen) === 'load' ? {
          title: 'How often should Pulse check?',
          body: <LoadChoiceBody value={pickLoad} onChange={setPicked} discovery={listenDisc} onKeysLink={() => setAsk(false)} rollCall={pickRc ?? settings.rollCall} onRollCallChange={setPickRc}
            groups={watched.groups} sources={watched.sources} current={settings.searchLoad} ack={pickAck} onAckChange={setPickAck} census={afterCensus} restartNote={loadChosen} />,
          nextDisabled: loadBlocked(pickLoad, pickAck),
          onNext: async () => {
            await saveLoad({ searchLoad: pickLoad, searchLoadChosenAt: new Date().toISOString(), rollCall: pickRc ?? settings.rollCall });
          },
        } : undefined}
        notes={confirmLines} onReviewAll={() => { setAsk(false); review.show(); }}
        onClose={() => setAsk(false)} onDone={() => { rereadStatus(); void refresh(); }} onSettle={reloadRows} onEnded={rerun ? endRerun : undefined}
        onDetails={(id) => openRun('live', id)} onRunLog={setLastRun}>
        {(views, { busy, log: planLog, retryFrom, skipStep, failure }) => {
          // Once a run settles, FleetRunner rebuilds the plan (every step waiting, no start time); the run the view
          // opened on is the one onRunLog last saved (lastRun), with its end time.
          const runLog = followRun && !busy && !planLog.startedAt && lastRun?.endedAt ? lastRun : planLog;
          const phase = (id: string) => {
            const p = views.find((v) => v.id === id)?.phase;
            return p === 'done' || p === 'running' || p === 'failed' || p === 'skipped' ? p : '';
          };
          const live = items.map((it) => { const ph = phase(it.id); return ph ? { ...it, does: ph, actions: [ph] } : it; });
          const selectedKeys = new Set<Key>(live.filter((v) => v.selected).map((v) => v.id));
          /** One lane's bar (spec 068 D4): its summary, Show the plan, and its Deploy button. The scope is set by the click, never while a run is busy. */
          const deployBar = (sc: DeployScope) => {
            const st = scopeState(sc);
            const pl = plans[sc];
            return (
        <div className="setup-summary-bar" data-scope={sc}>
          <div className="setup-summary-row">
            <span className="nowrap">{summaryOf(sc)}</span>
            <span className="sp" />
            <div className="row">
              <Button variant="secondary" onClick={() => { if (!busy) setScope(sc); openRun('live'); }}>{`Show the plan (${pl.steps.length} steps)`}</Button>
              {/* Spec 089 D9: a re-run with nothing to change: the button says so, and Finish ends the re-run (setup/guide = null). */}
              {nothing && sc === 'all' && !busy
                ? <>
                  <Button variant="primary" disabled>{NOTHING_TO_DEPLOY}</Button>
                  <Button variant="secondary" onClick={() => { endRerun(); go('overview'); }}>Finish</Button>
                </>
                : <Button variant="primary" disabled={st.blocked || st.upToDate || busy} onClick={() => { setScope(sc); setAsk(true); }}>{SCOPE_BUTTON[sc]}</Button>}
            </div>
          </div>
          <span className="ellip muted">{st.upToDate ? (sc === 'all' ? 'Everything is up to date' : 'Up to date') : pl.invalid.map((b) => `${b.group}: ${b.reason}`).join('; ')}</span>
          {/* Spec 062 D3: `Last deploy <time> UTC: <outcome>` from the kept run (runs/last), read on load and updated as runs start and end. */}
          {lastRun && <div className="row">
            <Text variant="body-sm-normal" color="subtle">{busy && !lastRun.endedAt ? 'Deploy running…' : lastDeployLine(lastRun)}</Text>
            <Button size="sm" variant="tertiary" onClick={() => openRun('last', firstFailed(lastRun)?.id)}>Show the past run</Button>
          </div>}
        </div>);
          };
          /** The guide's footer (Setup Config template): Previous on the left, Skip the guide (Cancel on Listen) and Next on
              the right; the last step is Deploy. The Listen step disables Next until listenReady (spec 080 D6). */
          const guideNavFor = (o: { nextDisabled?: boolean } = {}) => guided && (
        <div className="span-12 setup-guide-nav">
          <div>{step > 0 && <Button variant="secondary" onClick={() => go(GUIDE_STEPS[step - 1].view)}>Previous</Button>}</div>
          <div className="row">
            <Button variant="tertiary" onClick={() => { setGuideOff(true); if (rerun) endRerun(); go('overview'); }}>{view === 'listen' ? 'Cancel' : 'Skip the guide'}</Button>
            {step < GUIDE_STEPS.length - 1 && <Button variant="primary" disabled={!!o.nextDisabled} onClick={() => go(GUIDE_STEPS[step + 1].view)}>Next</Button>}
          </div>
        </div>);
          const guideNav = guideNavFor();
          return (
      <>
      <div className="span-12 setup-title-row" data-guide-key={GUIDE_KEY}>
        <Text as="h2" variant="heading-sm">{rerun ? RERUN_HEADER : 'Set up Pulse'}</Text>
        <Button variant="secondary" leadingIcon={ReloadOutlined} onClick={reloadAll}>Refresh</Button>
      </div>
      {guided
        ? <div className="span-12 setup-stepper">
          <Stepper aria-label="Setup steps">
            {GUIDE_STEPS.map((g, i) => <StepItem key={g.view} title={g.title} subtitle={g.subtitle} variant={i < step ? 'complete' : i === step ? 'current' : 'waiting'} />)}
          </Stepper>
          {rerun && <Text variant="body-sm-normal" color="subtle">{rerunLine({ deployed: deployments?.length ?? 0, total: (demo ? demoFleet?.groups : rows)?.length ?? 0, pack: PACK_VERSION })}</Text>}
        </div>
        : <div className="span-12">
          <TabNav aria-label="Setup views" activeKey={view} items={SETUP_VIEWS.map((v) => ({ key: v.key, name: v.name, href: setupPath(v.key) }))} />
        </div>}
      {channelIds && <AddChannelModal existingIds={channelIds} onClose={() => setChannelIds(null)} initial={channelInitial}
        onCreated={async (id) => { setSettings(await addNotifyTarget(settings, id)); }}
        email={settings.notify?.email ?? ''} onEmail={async (recipients) => { setSettings(await setNotifyEmail(settings, recipients)); }} />}
      {loadOpen && <LoadChoiceModal current={settings.searchLoad} chosen={loadChosen} rollCall={settings.rollCall}
        groups={watched.groups} sources={watched.sources} census={afterCensus} onSave={saveLoad} onClose={() => setLoadOpen(false)} />}
      {/* The version line: Running Pulse <APP_VERSION> · deployed: … · Search: … (+ Review changes when anything waits). */}
      <div className="span-12 row"><VersionLine status={deployStatus} onReview={openReview} />
        {view === 'overview' && !rerun && (demo || !!newestDeployment) && <Button variant="secondary" size="sm" onClick={() => setRerunAsk(true)}>{RERUN_BUTTON}</Button>}
      </div>
      {rerunAsk && <Modal isOpen title={RERUN_TITLE} onClose={() => setRerunAsk(false)}
        footer={<><Button variant="secondary" onClick={() => setRerunAsk(false)}>Cancel</Button>
          <Button onClick={() => { setRerunAsk(false); setGuideOff(false); startRerun(); go('stream'); }}>{RERUN_START}</Button></>}>
        <Text variant="body-md-normal">{RERUN_BODY}</Text>
      </Modal>}
      {deployStatus?.mixed && <div className="span-12">
        <Alert appearance="danger" title="Two refresh periods are running">
          {`Two refresh periods are running (${deployStatus.mixed[0]} and ${deployStatus.mixed[1]}): Search runs both. Deploy to finish the switch.`}
        </Alert>
      </div>}
      <UpgradeBanner status={deployStatus} onReview={openReview} />
      {/* Demo reads nothing, so the version line has nothing waiting: the sample review opens from here. */}
      {demo && reviewCount(review.model) > 0 && <div className="span-12 row">
        <Text variant="body-sm-normal" color="subtle">{`Demo data · ${reviewCount(review.model)} changes waiting`}</Text>
        <Button variant="secondary" size="sm" onClick={review.show}>Review changes</Button>
      </div>}
      <ReviewDrawer open={review.open} model={review.model} keep={review.keep} onKeep={review.setKeep} onClose={review.hide} />

      {view === 'overview' && <>
        {/* Demo: the setup state is 'demo' (no nudges), so a scenario picker shows each nudge in its waiting or ready state. */}
        {demo ? <DemoNextSteps onAction={(n) => { if (n.id === 'wait-heartbeats') { reloadAll(); return true; } }} />
          : !guided && <NextStepsCard items={steps.list} onDismiss={steps.onDismiss}
          onAction={(n) => { if (n.id === 'add-channel') { void openAddChannel(); return true; } if (n.id === 'wait-heartbeats') { reloadAll(); return true; } }} />}
        {/* Spec 078 D7: the checks live on Settings → Health; Setup keeps a one-line summary that links there (GETs only). */}
        {newestDeployment && !demo && rows && <HealthSummary args={{
          groups: watchedHealthGroups(rows.map((g) => g.id), deployments),
          packs: Object.fromEntries(rows.map((g) => [g.id, g.pulse ?? null])), bundledPackVersion: PACK_VERSION, snapshot: healthSnap,
          load: settings.searchLoad, rollCall: settings.rollCall, rollupMode: rv.rollupMode, rollupReadyAtMs: rv.rollupReadyAtMs, targets: settings.notify?.targets ?? [],
          routeTargets: (settings.notify?.routes ?? []).flatMap((r) => r.targets), email: settings.notify?.email ?? '', rollup: settings.rollup, rollupOldestS,
          lookback: settings.learning.LOOKBACK, tz: timeScope.tz, settings, link: planLink }} />}
        <Section span={6} title="Stream" action={<Button size="sm" variant="tertiary" onClick={() => go('stream')}>Open Stream</Button>}>
          <div className="stack-sm">
            <Text>{baseSummaryFor(false) || 'Reading the worker groups\u2026'}</Text>
            <Text variant="body-sm-normal" color="subtle">{plans.stream.steps.length ? `${plans.stream.steps.length} steps to deploy` : targets.length ? 'Up to date' : 'No worker group ticked'}</Text>
          </div>
        </Section>
        <Section span={6} title="Search" action={<Button size="sm" variant="tertiary" onClick={() => go('search')}>Open Search</Button>}>
          <div className="stack-sm">
            <Text>{tail}</Text>
            <Text variant="body-sm-normal" color="subtle">{`${searchInfo ? `${searchInfo.saved} saved searches \u00b7 ${searchInfo.lookups} lookups \u00b7 ` : ''}${plans.search.steps.length ? `${plans.search.steps.length} steps to deploy` : 'Up to date'}`}</Text>
          </div>
        </Section>
        <div className="span-12 stack">{deployBar('all')}{guideNav}</div>
        {/* Demo: the summary runs on the demo groups' local input (demoHealthInput), with no request. */}
        {demo && <HealthSummary args={{ groups: [] }} />}
      </>}

      {view === 'stream' && <>
        <Section span={12} title={<span className="setup-groups-title">Worker groups<Text variant="body-sm-normal" color="subtle">{`tick every group Pulse should watch \u00b7 ${groupCount} groups`}</Text></span>}
          action={<div className="setup-groups-toolbar">
            <div className="setup-groups-filter">
              <TextField aria-label="Filter groups" leadingSlot={<SearchOutlined />} placeholder="Filter groups" value={q} onChange={setQ} />
            </div>
            <div className="setup-new-groups">
              <Menu trigger={<Button variant="secondary" trailingIcon={ChevronDown}>{fresh === 'all' ? 'New groups: All' : 'New groups: Pick'}</Button>}>
                <Menu.Item as="button" label="All" onPress={() => setFresh('all')} />
                <Menu.Item as="button" label="Pick" onPress={() => setFresh('selected')} />
              </Menu>
            </div>
          </div>}>
          {err && <div className="err">{err}</div>}
          {groupsErr
            ? <Alert appearance="danger" action={{ label: 'Retry', onClick: reloadAll }}>{groupsErr}</Alert>
            : emptyLive
            ? <EmptyState title="No worker group yet" description="Pulse lists the worker groups of this Cribl Stream leader here. Add a worker group in Stream, then come back." />
            : <Table density="compact" appearance="flat" aria-label="Worker groups" items={live} visibleColumns={vis(COLS)} isLoading={loading}
              selectionMode="multiple" selectedKeys={selectedKeys} onSelectionChange={onSelect}
              // Selection is Include: Escape (e.g. closing the Drawer, focus back in the Table) must not drop every group
              // from the deploy. Capra spreads it to the react-aria Table but does not type it.
              {...{ escapeKeyBehavior: 'none' as const }}
              sortDescriptor={{ column: 'group', direction: sortDir }} onSortChange={(d) => setSortDir(d.direction === 'descending' ? 'descending' : 'ascending')}
              columns={cols([
            { id: 'group', label: 'Group', allowsSorting: true, render: (_v: string, r: View) => (
              r.note ? <div className="row"><Text variant="body-sm-semibold">{r.id}</Text><Tag>{r.note}</Tag></div> : <Text variant="body-sm-semibold">{r.id}</Text>) },
            { id: 'workers', label: 'Workers' },
            { id: 'pulse', label: 'Pulse now', render: (_v: string, r: View) => (
              r.pulse === 'not installed' ? <Text>{r.pulse}</Text> : <Tag color={r.tone}>{r.pulse}</Tag>) },
            { id: 'sources', label: 'Sources to watch', render: (_v: string, r: View) => (r.isDisabled ? <Text color="subtle">{DASH}</Text> : (
              <div className="setup-sources-cell">
                {/* A click on the Pick already selected comes through as an empty set: it opens the Drawer too (demo and live). */}
                <ToggleButtonGroup size="sm" aria-label={`Sources to watch on ${r.id}`} disallowEmptySelection={false} selectedKeys={[r.mode]}
                  onSelectionChange={(keys) => {
                    const k = [...keys][0];
                    if (k === 'all' || k === 'selected') onMode(r.id, k);
                    else if (r.mode === 'selected') openDrawer(r.id);
                  }}
                  items={[{ key: 'all', text: 'All' }, { key: 'selected', text: 'Pick' }]} />
                {r.mode === 'selected'
                  ? <Button size="sm" variant="tertiary" onClick={() => openDrawer(r.id)}>{r.sources}</Button>
                  : <Text variant="body-sm-normal" color="subtle">{r.sources}</Text>}
              </div>)) },
            { id: 'volume', label: 'Volume' },
            { id: 'cpu', label: 'Worker CPU' },
            { id: 'does', label: 'What the deploy does', render: (_v: string, r: View) => (
              <div className="setup-deploy-tags">{r.actions.map((a) => (SUBTLE_DEPLOY.has(a)
                ? <Text key={a} variant="body-sm-normal" color="subtle">{a}</Text>
                : <Tag key={a}>{a}</Tag>))}</div>) },
            { id: 'actions', label: '', render: (_v: string, r: View) => (
              <Menu trigger={<IconButton icon={EllipsisVertical} aria-label={`More actions for ${r.id}`} variant="tertiary" size="sm" disabled={r.isDisabled} />}>
                <Menu.Item as="button" label={REDEPLOY} disabled={r.isDisabled} onPress={() => setDeployDrawer(r.id)} />
                {editsOf(r.id).length > 0 && <Menu.Item as="button" label={REPLACE_EDITS} onPress={() => setReplaceFor(r.id)} />}
              </Menu>) },
          ])} />}
        </Section>
        <div className="span-12 stack">{guided ? null : deployBar('stream')}{guideNav}</div>
      </>}

      {view === 'listen' && <SetupListen demo={demo} extraRules={extraRules} settings={settings} win={listenWin} onWin={setListenWin} readWin={readListenWin}
        askExtend={params.get('ask') === 'extend'} onAsked={() => setParams((p) => { const n = new URLSearchParams(p); n.delete('ask'); return n; })}
        targets={targets.map((t) => ({ group: t.group, inputs: t.inputs }))} rerun={rerun} deployed={deployedGroups}
        nav={(o) => <div className="span-12 stack">{guideNavFor(o)}</div>} />}

      {view === 'keys' && <SetupKeys demo={demo} writeRules={guided} extraRules={extraRules} onExtraRules={setExtraRules} settings={settings} win={keysWin} onWin={setListenWin} readWin={readKeysWin}
        groups={measuredGroups.length ? measuredGroups : listenGroups(keysWin, targets.map((t) => t.group))} source={params.get('source') ?? undefined} picks={keyPicks} onPick={(source, rule) => setKeyPicks((p) => ({ ...p, [source]: rule }))}
        onState={setKeysState} onDetails={setDetailSrc} rerun={!!rerun}
        onListenMore={guided ? () => setParams((p) => { const n = new URLSearchParams(p); n.set('view', 'listen'); n.set('ask', 'extend'); return n; }) : undefined} nav={() => <div className="span-12 stack">{guided ? guideNav : (
          <Text variant="body-sm-normal" color="subtle">{`Measured on ${measuredGroups.join(', ')}. To change a source's key, open it in `}<Link className="lk" to="/sender-names">Sender names</Link>{' and choose the key there.'}</Text>)}</div>} />}

      {view === 'keys' && detailSrc && <SourceDrawer key={`${detailSrc.worker_group}/${detailSrc.input}`} source={detailSrc} dataset={settings.dataset} win={listenWin} onClose={() => setDetailSrc(null)} />}

      {view === 'search' && <>
        {/* Spec 044 §3: the Before you deploy card (no navigation; both Modals are rendered by this page). */}
        <BeforeDeployCard load={settings.searchLoad} chosen={loadChosen} installed={installed} targets={settings.notify?.targets ?? []} email={settings.notify?.email ?? ''}
          routes={settings.notify?.routes?.length ?? 0} kept={kept} deployed={!!newestDeployment} groups={watched.groups} sources={watched.sources}
          rollCall={settings.rollCall} onChoose={() => setLoadOpen(true)}
          onUseRecommended={() => { void saveLoad({ searchLoad: RECOMMENDED_LOAD, searchLoadChosenAt: new Date().toISOString(), rollCall: settings.rollCall }); }}
          onAddChannel={() => { void openAddChannel(); }} onEmail={() => { void openAddChannel('email'); }} onKeep={() => { void keepInProduct(); }} />
        <SetupAlerts settings={settings} enabled={schedulesOn} onEnabled={setSchedulesOn} phase={phase('search')} info={searchInfo} onBackups={() => setShowBackups(true)} onDiagnostics={() => setShowDiag(true)}
          failure={failure('search')} onDetails={(id) => openRun('live', id)} />
        <Alerts bare onDeploy={() => { setScope('search'); setAsk(true); }} />
        <div className="span-12 stack">{guided ? null : deployBar('search')}{guideNav}</div>
      </>}

      {showDiag && <DiagnosticsModal onClose={() => setShowDiag(false)} rollupReadyAtS={rollupReadyAtS} />}
      {showBackups && <BackupsDrawer demo={demo} searchLoad={settings.searchLoad} onClose={() => setShowBackups(false)} onDone={() => { rereadStatus(); void refresh(); }} />}
      {replaceFor && <ReplaceEdits key={replaceFor} group={replaceFor} edits={editsOf(replaceFor)} demo={demo} searchLoad={settings.searchLoad}
        onClose={() => setReplaceFor(null)} onDone={reloadAll} />}
      {deployDrawer && <Drawer isOpen title={`${deployDrawer} \u00b7 dataset and re-deploy`} onClose={() => setDeployDrawer(null)} width={720}>
        <Deploy key={deployDrawer} group={deployDrawer} embedded />
      </Drawer>}
      <OpenOnReady id={sourcesOf} ready={demo ? !!demoFleet : !!rows} open={openDrawer} />
      {drawerGroup && drawer && <SetupSourcesDrawer key={`${drawer.id}#${drawer.n}`} group={drawerGroup} picked={drawerPicked()}
        stays={STAYS} owner={OWNER}
        copyTargets={(demo ? demoFleet?.groups ?? [] : rows ?? []).map((g) => g.id).filter((id) => id !== drawerGroup.id)}
        copyTo={copyTo} onToggleCopy={(id) => setCopyTo((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]))}
        onCopy={copySources} dropped={dropped}
        onApply={applyDrawer} onCancel={() => setDrawer(null)} />}
      <LeaveGuard active={busy} />
      <Modal isOpen={showPlan} title={planSource === 'last' ? 'The past run' : busy ? 'Deploying…' : runLog?.endedAt ? 'The deploy' : 'The plan'} size="lg"
        confirmButtonText="Close" cancelButtonText={null} onConfirm={closeRun} onClose={closeRun}>
        {/* Spec 065: the live run opens on Deploy; it says not to close the tab while the steps run from this page. */}
        {planSource === 'live' && busy && <Alert appearance="warning" title="Do not close this tab yet">
          Pulse runs each step from this page. Closing or reloading the tab stops the deploy where it is: the steps already done stay done, and you can retry the rest. You can close this window, the deploy keeps going.
        </Alert>}
        {planSource === 'live' && !busy && runLog?.endedAt && (() => {
          const failed = runLog.steps.filter((x) => x.status === 'failed');
          return failed.length
            ? <Alert appearance="danger" title={`The deploy failed at "${failed[0].title}"`}>{`${failed[0].msg ?? ''} Retry it from the failed row below.`}</Alert>
            : <Alert appearance="success" title="The deploy is done">{`${runLog.steps.filter((x) => x.status === 'done').length} steps done. You can close this tab.`}{' '}
              <Link className="lk" to="/sender-names?scan=1">Check sender names</Link>
            </Alert>;
        })()}
        {planSource === 'last' && lastRun
          ? <RunView log={lastRun} focus={planFocus} />
          : <RunView log={runLog} lanes={planLanes.map((l) => ({ id: l.id, title: l.title }))} focus={planFocus} busy={busy}
            onRetry={(id) => { setFollowRun(true); void retryFrom(id); }} onSkip={(id) => { setFollowRun(true); void skipStep(id); }} />}
      </Modal>
      </>
          );
        }}
      </FleetRunner>
    </Page>
  );
}
