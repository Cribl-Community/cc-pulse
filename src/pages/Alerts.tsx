import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CaretDown, CaretUp, DeleteOutlined, EditOutlined } from '@capra/icons';
import { MAX_ROUTES, moveRoute, p4RouteWarningTexts, previewCount, unclassifiedCount, whenSentence, type AlertRow, type Route, type RouteKind } from '../lib/routes';
import { critOf } from '../lib/inventory';
import { Alert, Button, Checkbox, Collapse, Drawer, IconButton, RadioGroup, RadioTile, SelectField, NumberField, Switch, Table, Tag, Text, TextField } from '@capra/core';
import { ACCURACY_LABEL, alertDelayMaxS, alertsText, cadenceOf, EXPERIMENTAL_LOADS, installedLoad, LOAD_LABEL, normalizeLoad, OFFERED_LOADS, RECOMMENDED_LOAD, searchesVsRecommended, type InstalledLoad, type SearchLoad } from '../lib/cadence';
import { experimentalGainLine, experimentalWarning } from '../lib/loadLabels';
import { RollCallFields } from '../components/RollCallFields';
import { useCensus } from '../components/useCensus';
import { censusAdvice, refreshTileTags, type CensusAdvice } from '../lib/refreshAdvice';
import { channelRows } from '../lib/channels';
import { AddChannelModal } from '../components/AddChannelModal';
// Each channel row has a Send test action (SendTest) next to Open in Cribl.
import { SendTest } from '../components/SendTest';
import { Page, Section } from '../components/ui';
import { listSaved, listTargets, loadSearchManifest, savedStatusOf, type SavedStatus, type SearchDeployment } from '../lib/deploy';
import { outdatedCount, savedDrift } from '../lib/outdated';
import { pendingChanges, pendingList } from '../lib/settingsDiff';
import { hostMode, hostOrigin } from '../lib/host';
import { costLine, pulseCpuHours } from '../lib/searchCost';
import { listSearchJobs } from '../lib/searchJobs';
import { fmtDur } from '../lib/model';
import { defaultEvents, quietPeriodWarning, saveSettings, withLoadChoice } from '../lib/settings';
import { classesOf } from '../lib/kql';
import { clampWaitS, isLong, MAX_QUIET_M, type ClassKey, type ClassRules } from '../lib/classRules';
import { parseRecipients, recipientsError } from '../lib/email';
import { cols, rowsOf, vis } from '../lib/table';
import { lookbackSeconds } from '../lib/kql';
import { warmupEndsS } from '../lib/rollup';
import { formatTs } from '../lib/timefmt';
import { useTimeScope } from '../scopeContext';
import { usePulse } from '../state';
import { switchConfirmation } from '../lib/accuracy';
import { loadSwitchLines, loadSwitchOutcome, switchReview, switchSteps, withDeployedSince, type SwitchReview } from '../lib/periodSwitch';
import { readSwitchReview } from '../components/useDeployStatus';
import { runAll } from '../lib/plan';

const LOAD_NAME: Record<InstalledLoad, string> = { ...LOAD_LABEL, mixed: 'two loads (mixed)' };
function loadDescription(load: SearchLoad, rc: { hour: number; minute: number; tz: string }): string {
  const c = cadenceOf(load, rc);
  const pad = (n: number) => String(n).padStart(2, '0');
  // Once a day turns every incident alert off (SPEC table): the tile must say so.
  if (load === 'daily') return `No incident alerts · a daily brief of missing senders at ${pad(rc.hour)}:${pad(rc.minute)} (${rc.tz}) · ${c.runsPerDay} search a day`;
  if (EXPERIMENTAL_LOADS.includes(load)) return `Alerts within ${alertsText(load)}, ${experimentalGainLine(load)} · ${c.runsPerDay.toLocaleString('en-US')} searches a day, about ${searchesVsRecommended(load)}× every 15 minutes`;
  return `Alerts within ${alertsText(load)} · ${c.runsPerDay} searches a day`;
}
/** Spec 081 F8: the tiles with their Tags. With census advice the Tag reads 'Recommended for about N senders' on the
 *  recommended period; with no census it is 'Recommended' on RECOMMENDED_LOAD; on a census error there is none. The
 *  experimental tiles keep their 'Experimental' Tag in every case. The
 *  selection is not here: the RadioGroup keeps the saved period checked, the advice never changes it. */
export const loadTiles = (rc: { hour: number; minute: number; tz: string }, advice: CensusAdvice = { kind: 'none' }) => {
  const tags = refreshTileTags(advice);
  return OFFERED_LOADS.map((id) => ({ id, title: LOAD_LABEL[id], description: `${loadDescription(id, rc)} · ${ACCURACY_LABEL[id]}`,
    tag: tags[id], experimental: EXPERIMENTAL_LOADS.includes(id) }));
};
/** The note shown while the load is every 5 minutes (D8 step 6): both numbers come from the cadences, none typed in. */
function standardNote(): string {
  const fewer = cadenceOf('standard').runsPerDay - cadenceOf('fast').runsPerDay;
  const mins = Math.round((alertDelayMaxS('fast') - alertDelayMaxS('standard')) / 60);
  return `Every 15 minutes runs ${fewer.toLocaleString('en-US')} fewer searches a day and alerts about ${mins} minutes later.`;
}
/** A class's quiet period in minutes (0 = off). Once a day has no ledger, so it is disabled there. */
function QuietPeriodField({ load, quietM: m, label, disabled, onChange }: { load: SearchLoad; quietM: number; label: string; disabled?: boolean; onChange: (m: number) => void }) {
  const warn = quietPeriodWarning(load, m);
  const help = load === 'daily' ? 'No quiet period on Once a day.' : warn ?? '';
  return <NumberField label="Minutes" aria-label={label} value={m} min={0} step={5} disabled={disabled || load === 'daily'}
    onChange={(v) => onChange(Math.min(MAX_QUIET_M, Math.max(0, Math.round(v) || 0)))} helperText={help} />;
}
type WaitUnit = 'm' | 'h' | 'd';
const UNIT_S: Record<WaitUnit, number> = { m: 60, h: 3600, d: 86400 };
const UNIT_ITEMS = [{ id: 'm', label: 'm' }, { id: 'h', label: 'h' }, { id: 'd', label: 'd' }];
const waitParts = (s: number): { n: number; u: WaitUnit } =>
  s > 0 && s % 86400 === 0 ? { n: s / 86400, u: 'd' } : s > 0 && s % 3600 === 0 ? { n: s / 3600, u: 'h' } : { n: Math.round(s / 60), u: 'm' };
const CLASS_ROWS: { k: ClassKey; label: string; sub?: string }[] = [
  { k: '1', label: 'P1' }, { k: '2', label: 'P2' }, { k: '3', label: 'P3' }, { k: '4', label: 'P4', sub: 'and unclassified' }];

/** Spec 079 §4: the four-class "Alert rules by criticality" table; every edit writes notify.classes. */
function ClassRulesTable({ classes, counts, load, onChange }: { classes: Record<ClassKey, ClassRules>; load: SearchLoad; counts: Record<ClassKey, number>; onChange: (c: Record<ClassKey, ClassRules>) => void }) {
  const [draft, setDraft] = useState<Partial<Record<ClassKey, { n: number; u: WaitUnit }>>>({});
  const [errs, setErrs] = useState<Partial<Record<ClassKey, string>>>({});
  const set = (k: ClassKey, patch: Partial<ClassRules>) => onChange({ ...classes, [k]: { ...classes[k], ...patch } });
  const setWait = (k: ClassKey, n: number, u: WaitUnit) => {
    const s = Math.round(Math.max(0, Number.isFinite(n) ? n : 0) * UNIT_S[u]);
    if (s > 23 * 3600 && s < 24 * 3600) {
      setDraft({ ...draft, [k]: { n, u } });
      setErrs({ ...errs, [k]: 'A wait between 23 h and 24 h is not allowed. Use 23 h or less, or 24 h or more.' });
      return;
    }
    setDraft({ ...draft, [k]: undefined });
    setErrs({ ...errs, [k]: undefined });
    set(k, { waitS: clampWaitS(s) });
  };
  const rows = CLASS_ROWS.map((r) => ({ id: r.k, ...r }));
  const ids = ['alert', 'wait', 'quiet', 'remind', 'senders'];
  return <Table density="compact" appearance="flat" items={rowsOf(rows, ids)} visibleColumns={vis(ids)} columns={cols([
    { id: 'alert', label: 'Alert', render: (_v, r) => <div className="row"><Switch aria-label={`Alert ${r.label}`} checked={classes[r.k as ClassKey].alert} onChange={(e) => set(r.k as ClassKey, { alert: e.target.checked })} />
      <div><Text variant="body-sm-semibold">{r.label}</Text>{r.sub && <Text variant="body-xs-normal" color="subtle">{r.sub}</Text>}</div></div> },
    { id: 'wait', label: 'Wait before alerting', render: (_v, r) => {
      const k = r.k as ClassKey; const c = classes[k]; const p = draft[k] ?? waitParts(c.waitS);
      return <div className="stack" style={c.alert ? undefined : { opacity: 0.5 }}>
        <div className="row"><NumberField label="Wait" aria-label={`Wait ${r.label}`} value={p.n} min={0} step={1} disabled={!c.alert} onChange={(v) => setWait(k, v, p.u)} />
          <SelectField label="Unit" aria-label={`Unit ${r.label}`} items={UNIT_ITEMS} value={p.u} disabled={!c.alert} onChange={(u) => setWait(k, p.n, (u as WaitUnit) || p.u)} /></div>
        {errs[k] ? <Text color="subtle">{errs[k]}</Text> : isLong(c.waitS) ? <Text color="subtle">checked hourly</Text> : null}</div>;
    } },
    { id: 'quiet', label: 'Quiet period', render: (_v, r) => { const k = r.k as ClassKey;
      return <div style={classes[k].alert ? undefined : { opacity: 0.5 }}><QuietPeriodField load={load} quietM={classes[k].quietM} label={`Quiet period ${r.label} (minutes)`} disabled={!classes[k].alert}
        onChange={(m) => set(k, { quietM: m })} /></div>; } },
    { id: 'remind', label: 'Remind every', render: (_v, r) => { const k = r.k as ClassKey;
      return <div style={classes[k].alert ? undefined : { opacity: 0.5 }}><NumberField label="Hours" aria-label={`Remind every ${r.label} (hours)`} value={classes[k].remindH} min={0} step={1} disabled={!classes[k].alert}
        onChange={(v) => set(k, { remindH: Math.max(0, Math.round(v) || 0) })} /></div>; } },
    { id: 'senders', label: 'Senders', render: (_v, r) => <Text color={classes[r.k as ClassKey].alert ? undefined : 'subtle'}>{String(counts[r.k as ClassKey])}</Text> }])} />;
}
const ANY = '_any';
const KIND_ITEMS = [{ id: 'missing', label: 'Missing sender' }, { id: 'source_down', label: 'Source down' }, { id: 'digest', label: 'Digest' }, { id: 'long_silence', label: 'Long silence' }];
const SEV_ITEMS = ['critical', 'error', 'warning', 'info'].map((s) => ({ id: s, label: s }));
const CRIT_MAX_ITEMS = [{ id: ANY, label: 'Any criticality' }, ...([1, 2, 3, 4] as const).map((c) => ({ id: String(c), label: c === 1 ? 'P1 only' : `P1–P${c}` }))];

function RouteDrawer({ route, routes, channels, onClose, onSave }: { route: Route; routes: Route[]; channels: { id: string; type: string }[]; onClose: () => void; onSave: (r: Route) => void }) {
  const { inventory, fleet, incidents, settings } = usePulse();
  const [f, setF] = useState<Route>(route);
  const [opened] = useState(() => Date.now() / 1000);
  const w = f.when;
  const setW = (p: Partial<Route['when']>) => setF((x) => ({ ...x, when: { ...x.when, ...p } }));
  const teams = [...new Set(Object.values(inventory).map((i) => i.team).filter(Boolean))].sort() as string[];
  const inputs = [...new Set(fleet.map((e) => e.input))].sort();
  const hasPd = f.targets.some((t) => channels.find((c) => c.id === t)?.type === 'pager_duty');
  // Incident history (spec 009) overlapping the last 24 h, one alert per silent asset.
  const rows = useMemo<AlertRow[]>(() => {
    return incidents.filter((i) => (i.end ?? Infinity) >= opened - 86400).flatMap((i) => i.entities.map((e) => ({ kind: 'missing' as const, criticality: critOf(inventory[e.asset]), team: inventory[e.asset]?.team, input: e.input })));
  }, [incidents, inventory, opened]);
  // Final routes above this one take their alerts first (a new route goes last, below every route).
  const at = routes.findIndex((r) => r.id === route.id);
  const above = (at < 0 ? routes : routes.slice(0, at)).filter((r) => r.final).map((r) => r.when);
  const { x, y } = previewCount(w, rows, above, defaultEvents(settings));
  // Spec 079 D3: a maxCriticality below 4 no longer receives the unclassified senders (now P4); named with the count.
  const unclassified = useMemo(() => unclassifiedCount(fleet, inventory), [fleet, inventory]);
  const p4Warn = p4RouteWarningTexts([{ ...f, id: f.id || 'new route', name: f.name.trim() || 'new route' }], unclassified);
  // A route's email goes to the recipients set under Notify: offer it only once there are some.
  const offered = channels.filter((c) => c.id !== 'system_email' || settings.notify.email.trim());
  const full = !route.id && routes.length >= MAX_ROUTES;
  const free = ['r1', 'r2', 'r3', 'r4', 'r5'].find((id) => !routes.some((r) => r.id === id));
  const save = () => {
    if (full || !free && !route.id || !f.name.trim()) return;
    const { severity, ...rest } = f;
    // The Severity field shows 'error' until changed: save what it shows.
    onSave({ ...rest, id: route.id || free!, name: f.name.trim(), ...(hasPd ? { severity: severity ?? 'error' } : {}) });
  };
  return (
    <Drawer isOpen onClose={onClose} title={route.id ? `Edit route ${route.id}` : 'Add route'} width={480}
      footer={<div className="row"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={full || !f.name.trim() || !f.targets.length} onClick={save}>Save</Button></div>}>
      <div className="stack">
        {full && <Alert appearance="warning" title="Route limit">At most {MAX_ROUTES} routes.</Alert>}
        <TextField label="Name" value={f.name} onChange={(v) => setF({ ...f, name: v })} />
        <SelectField label="Alert kinds" selectionMode="multiple" placeholder="All kinds" items={KIND_ITEMS} value={w.kinds ?? []} onChange={(v) => setW({ kinds: [...v] as RouteKind[] })} />
        <SelectField label="Max criticality" items={CRIT_MAX_ITEMS} value={w.maxCriticality ? String(w.maxCriticality) : ANY} onChange={(k) => setW({ maxCriticality: !k || k === ANY ? undefined : (Number(k) as 1 | 2 | 3 | 4) })} />
        <SelectField label="Team" items={[{ id: ANY, label: 'Any team' }, ...teams.map((t) => ({ id: t, label: t }))]} value={w.team || ANY} onChange={(k) => setW({ team: !k || k === ANY ? undefined : String(k) })} />
        <SelectField label="Source" items={[{ id: ANY, label: 'Any source' }, ...inputs.map((t) => ({ id: t, label: t }))]} value={w.input || ANY} onChange={(k) => setW({ input: !k || k === ANY ? undefined : String(k) })} />
        <SelectField label="Send to" selectionMode="multiple" placeholder="Choose channels" items={offered.map((c) => ({ id: c.id, label: c.id }))} value={f.targets} onChange={(v) => setF({ ...f, targets: [...v].map(String) })} />
        {hasPd && <SelectField label="Severity" items={SEV_ITEMS} value={f.severity ?? 'error'} onChange={(k) => k && setF({ ...f, severity: String(k) as Route['severity'] })} />}
        <div className="row"><Switch aria-label="Final" checked={f.final} onChange={(e) => setF({ ...f, final: e.target.checked })} /><Text>Final: stop at this route (skip later routes and the default targets)</Text></div>
        <Text>In the last 24 h, this route would have received {x} of {y} alerts</Text>
        {p4Warn.map((t) => <Alert key={t} layout="inline" appearance="warning">{t}</Alert>)}
      </div>
    </Drawer>);
}

/** Spec 058 D5: Email is a row like the other channels, shown even when empty, with its recipients inline. The draft is
 *  saved on blur, as `parseRecipients(…).list.join(', ')`, and only while every address parses. */
function EmailRow({ email, onSave }: { email: string; onSave: (email: string) => void }) {
  // The parent keys this row by the saved email, so a save (here or from the Add channel modal) starts a fresh draft.
  const [draft, setDraft] = useState(email);
  const { list } = parseRecipients(draft);
  const error = recipientsError(draft);
  const commit = () => {
    if (error) return;
    const next = list.join(', ');
    if (next !== email) onSave(next);
    else setDraft(email);
  };
  const saved = parseRecipients(email).list.length;
  return (
    <div className="stack-sm">
      <div className="row">
        <Text variant="body-md-semibold">Email</Text>
        <Tag size="sm" color={saved ? 'success' : 'default'}>{saved ? `${saved} ${saved === 1 ? 'recipient' : 'recipients'}` : 'off'}</Tag>
      </div>
      <TextField label="Email recipients" value={draft} onChange={setDraft} onBlur={commit}
        appearance={error ? 'danger' : 'default'}
        helperText={error ?? (list.length ? "Separate addresses with commas. Alerts go out through Cribl's system_email target." : 'Add recipients to send alerts by email')} />
    </div>
  );
}

/** Spec 068: Setup's Search view hosts this page's body (`bare`: no toolbar of its own) and its Deploy Search button (`onDeploy`). */
export function Alerts({ bare = false, onDeploy }: { bare?: boolean; onDeploy?: () => void } = {}) {
  const { settings, setSettings, rollupOldestS, fleet, inventory, deployments } = usePulse();
  // Spec 083 D6: the groups a refresh-period switch writes PULSE_HB_PERIOD_S to (the recorded deployments).
  const switchGroups = [...new Set((deployments ?? []).map((d) => d.group).filter((g): g is string => typeof g === 'string' && g !== ''))].sort();
  const { scope } = useTimeScope();
  const [nowS, setNowS] = useState(() => Date.now() / 1000);
  useEffect(() => { const t = setInterval(() => setNowS(Date.now() / 1000), 30_000); return () => clearInterval(t); }, []);
  const [status, setStatus] = useState<SavedStatus[]>([]);
  const [targets, setTargets] = useState<{ id: string; type: string }[]>([]); // full target objects from Cribl, fed to channelRows
  const [addOpen, setAddOpen] = useState(false);
  const [err, setErr] = useState<string>();
  const [savedAll, setSavedAll] = useState<{ id: string }[]>([]); // the saved searches as read (full bodies), for classify
  const load = () => { setErr(undefined); return listSaved().then((all) => { setSavedAll(all); setStatus(savedStatusOf(settings, all)); }).catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e))); };
  useEffect(() => { void load(); listTargets().then(setTargets).catch(() => undefined); }, []); // eslint-disable-line
  // Picking a load here is a choice (spec 044 D7): withLoadChoice stamps searchLoadChosenAt, so Setup does not ask again.
  // D8 step 5: choosing every 5 minutes does not save it until the box is ticked; the tick is never stored.
  const [expPick, setExpPick] = useState<SearchLoad | null>(null);
  const [expAck, setExpAck] = useState(false);
  const oldLoad = installedLoad(status);
  // Spec 081 F8: the 078 census of the last hour, as advice only (a Tag and a why line); a census error shows neither.
  const census = useCensus();
  const advice = useMemo(() => censusAdvice(census), [census.sources, census.rows, census.loading, census.error]); // eslint-disable-line
  const tiles = loadTiles(settings.rollCall, advice);
  const [cost, setCost] = useState<string | null>(null);
  useEffect(() => {
    if (hostMode() === 'demo') return;
    let live = true;
    listSearchJobs().then((jobs) => { if (live) setCost(costLine(pulseCpuHours(jobs, Date.now(), settings.dataset))); }).catch(() => { if (live) setCost(null); });
    return () => { live = false; };
  }, [settings.dataset]);
  const L = settings.learning;
  const isOn = (id: string) => id === 'system_email' ? !!settings.notify.email.trim() : settings.notify.targets.includes(id);
  const chRows = useMemo(() => channelRows(targets).map((r) => ({ ...r, sentErr: `${r.sent ?? 0} / ${r.errors ?? 0}`, use: '', actions: '' })), [targets]);
  const chIds = ['id', 'kind', 'where', 'tone', 'sentErr', 'use', 'actions'];
  // Spec 043 §2: saved settings not deployed yet, against deployments/search (undefined while it loads).
  const navigate = useNavigate();
  const [deployed, setDeployed] = useState<SearchDeployment | null | undefined>(undefined);
  useEffect(() => { let live = true; loadSearchManifest().then((m) => { if (live) setDeployed(m); }).catch(() => { if (live) setDeployed(null); }); return () => { live = false; }; }, []);
  // Spec 083 D13: once Search was deployed, a new refresh period is staged and confirmed (it restarts the count); the
  // confirm saves it and deploys it; the deploy sets periodSince (periodSinceFor against deployments/search, review R3).
  const [switchPick, setSwitchPick] = useState<SearchLoad | null>(null);
  const [switchAt, setSwitchAt] = useState(0);
  const [switchBusy, setSwitchBusy] = useState(false);
  const [switchErr, setSwitchErr] = useState<string>();
  const [switchSaved, setSwitchSaved] = useState<string>();
  const [switchRev, setSwitchRev] = useState<{ at: number; r: SwitchReview } | null>(null); // the review read of the staged switch
  /** True when `l` is a switch that needs the confirmation (staged, nothing saved); false when the caller may save it. */
  const stageSwitch = (l: SearchLoad): boolean => {
    setSwitchErr(undefined); setSwitchSaved(undefined);
    if (l === settings.searchLoad || deployed === null) { setSwitchPick(null); return false; } // never deployed: no count to restart
    const at = Date.now();
    setSwitchPick(l); setSwitchAt(at); setSwitchRev(null);
    // T1 (as Settings' accuracy switch, review R2): the review read of what was edited in Cribl (GET only, started by
    // the pick); the confirm button waits for it. Edited objects are kept (Keep mine); a failed read leaves Search out.
    if (hostMode() === 'demo') { setSwitchRev({ at, r: switchReview({ deployed: false, drift: [] }) }); return true; }
    void readSwitchReview(settings).then((r) => switchReview(r), () => switchReview(null))
      .then((r) => setSwitchRev((cur) => (cur && cur.at > at ? cur : { at, r })));
    return true;
  };
  // Spec 083 D13: a new refresh period is staged by stageSwitch (the switch confirmation) unless `confirmed`.
  const upd = (patch: Partial<typeof settings>, confirmed = false) => { if (!confirmed && patch.searchLoad !== undefined && stageSwitch(patch.searchLoad)) return Promise.resolve(); const s = withLoadChoice(settings, patch); setSettings(s); return saveSettings(s).then(() => undefined); };
  const tgl = (id: string) => upd({ notify: { ...settings.notify, targets: settings.notify.targets.includes(id) ? settings.notify.targets.filter((t) => t !== id) : [...settings.notify.targets, id] } });
  const stagedRev = switchPick && switchRev?.at === switchAt ? switchRev.r : null;
  const confirmLoad = async () => {
    if (!switchPick || !stagedRev) return;
    const rev = stagedRev;
    setSwitchBusy(true);
    try {
      const next = withLoadChoice(settings, { searchLoad: switchPick });
      const prev = deployed === undefined ? await loadSearchManifest() : deployed;
      // Review R3: saving the period does not set periodSince; the deploy below does (alertsPlan settles it against
      // deployments/search when it runs), so the restart starts when Cribl changes, not when the setting is saved.
      await upd({ searchLoad: switchPick }, true);
      const label = LOAD_LABEL[switchPick].toLowerCase();
      setSwitchPick(null);
      if (hostMode() === 'demo') { setSwitchSaved(`Saved ${label} (demo: nothing is deployed).`); return; }
      // Spec 083 D6: the switch is deployed at once, the heartbeat period of every deployed group (periodPlan) and the
      // searches together, so a group never sends at the old period to searches that read the new one, or the reverse.
      // T1: the Search plan keeps what the review read found edited (Keep mine) and is left out when that read failed.
      const r = await runAll(switchSteps(switchGroups, next, prev, { origin: hostOrigin(), base: window.CRIBL_BASE_PATH }, { keep: rev.keep, search: rev.search }), {}, () => undefined);
      const searched = !!prev && rev.search;
      // The periodSince the deploy saved (the restart banner reads it from the settings).
      const since = (await withDeployedSince(next)).periodSince;
      await upd({ searchLoad: switchPick, periodSince: since }, true).catch(() => undefined); // the deploy already saved it in KV
      setSwitchSaved(loadSwitchOutcome(label, switchGroups, r.failed, searched, rev));
    } catch (e) {
      setSwitchErr(`Could not save the refresh period: ${e instanceof Error ? e.message : String(e)}. Nothing changed in Cribl.`);
    } finally { setSwitchBusy(false); }
  };
  const kinds = useMemo(() => Object.fromEntries(channelRows(targets).map((r) => [r.id, r.kind])), [targets]);
  const pending = useMemo(() => (deployed === undefined ? undefined : pendingChanges(deployed, settings, kinds)), [deployed, settings, kinds]);
  // Spec 043 §1: outdated = classify's upgrade, edited and missing rows (against deployments/search), not extra rows.
  const outdated = useMemo(() => (deployed ? outdatedCount(savedDrift(settings, savedAll, deployed)) : 0), [deployed, savedAll, settings]);
  const onlySystem =targets.length > 0 && targets.every((t) => t.id === 'system_notifications' || t.id === 'system_email');

  const lookbackS = lookbackSeconds(settings.learning.LOOKBACK);
  const warmupEnd = rollupOldestS !== undefined ? warmupEndsS(rollupOldestS, lookbackS) : undefined;
  let warmupNotice: ReactNode = null;
  if (settings.rollup === 'auto' && settings.searchLoad !== 'daily' && warmupEnd !== undefined && nowS < warmupEnd) {
    // A page banner: the full width of the page grid, like the other banners (a bare grid child takes one column).
    warmupNotice = <div className="span-12"><Alert layout="inline" appearance="info">{`Learning: alerts start at ${formatTs(warmupEnd, scope.tz)}. States are live; no incident opens until then.`}</Alert></div>;
  }

  const routes = settings.notify.routes;
  const setRoutes = (next: Route[]) => upd({ notify: { ...settings.notify, routes: next } });
  const [editing, setEditing] = useState<string>(); // placeholder until the route Drawer (F9)
  const rtIds = ['n', 'name', 'when', 'targets', 'severity', 'final', 'actions'];
  // Spec 079 D3: the Routing preview names each route that no longer receives the unclassified senders (now P4).
  const unclassified = useMemo(() => unclassifiedCount(fleet ?? [], inventory ?? {}), [fleet, inventory]);
  const p4Warn = p4RouteWarningTexts(routes, unclassified);
  const senderCounts = useMemo(() => {
    const c: Record<ClassKey, number> = { '1': 0, '2': 0, '3': 0, '4': 0 };
    const seen = new Set<string>();
    for (const e of fleet ?? []) { if (seen.has(e.asset)) continue; seen.add(e.asset); c[String(critOf(inventory?.[e.asset])) as ClassKey] += 1; }
    return c;
  }, [fleet, inventory]);
  const elseTargets = [...settings.notify.targets, ...(settings.notify.email.trim() ? ['system_email'] : [])];
  const rtRows = [
    ...routes.map((r, i) => ({ id: r.id, i, fixed: false, n: String(i + 1), name: r.name, when: whenSentence(r.when), targets: r.targets.join(', '), targetList: r.targets, severity: r.severity ?? '—', final: r.final, actions: '' })),
    { id: '_else', i: routes.length, fixed: true, n: '', name: 'Everything else →', when: settings.notify.recovery === false ? 'opened, reminder (no recoveries)' : '', targets: elseTargets.join(', '), targetList: elseTargets, severity: '', final: false, actions: '' },
  ];

  const body = (<>
      <div className="span-12 stack">
        <div className="row">
          {pending === undefined ? null
            : pending === null ? <Text color="subtle">Pulse can't tell what is deployed yet: the next deploy records it.</Text>
            : pending.length === 0 ? <Text color="subtle">Everything here is deployed.</Text>
            : <>
              <Text color="subtle">{`${pending.length} ${pending.length === 1 ? 'change' : 'changes'} not deployed yet: ${pendingList(pending)}`}</Text>
              {onDeploy
                ? <Button variant="secondary" size="sm" onClick={onDeploy}>Deploy Search</Button>
                : <Button variant="secondary" size="sm" onClick={() => navigate('/settings/setup?view=search')}>Deploy from Setup</Button>}
            </>}
          {outdated > 0 ? <Tag size="sm" color="warning">{`${outdated} searches outdated`}</Tag> : null}
        </div>
      </div>
      {warmupNotice}
      <Section span={12} title="Refresh period" action={<Link className="lk" to="/docs/search-chain">Learn more</Link>}>
        <div className="stack">
          <RadioGroup name="search-load" aria-label="Refresh period" value={expPick ?? settings.searchLoad} layout="vertical"
            onChange={(e) => {
              const l = normalizeLoad(e.target.value);
              setExpAck(false);
              if (EXPERIMENTAL_LOADS.includes(l) && l !== settings.searchLoad) { setExpPick(l); return; }
              setExpPick(null); upd({ searchLoad: normalizeLoad(e.target.value) });
            }}>
            {tiles.filter((l) => !l.experimental).map((l) => (
              <RadioTile key={l.id} value={l.id} description={l.description}>{l.title}{l.tag && <> <Tag size="sm" color="default">{l.tag}</Tag></>}</RadioTile>))}
            <Collapse title="Advanced" defaultExpanded={EXPERIMENTAL_LOADS.includes(settings.searchLoad)}>
              {tiles.filter((l) => l.experimental).map((l) => (
                <RadioTile key={l.id} value={l.id} description={l.description}>{l.title}{l.tag && <> <Tag size="sm" color="warning">{l.tag}</Tag></>}</RadioTile>))}
            </Collapse>
          </RadioGroup>
          {advice.kind === 'advice' && advice.why && <Text color="subtle">{advice.why}</Text>}
          {expPick && <Alert appearance="warning" title="Experimental">
            {experimentalWarning()}
            <div><Button variant="secondary" size="sm" onClick={() => { setExpPick(null); setExpAck(false); upd({ searchLoad: RECOMMENDED_LOAD }); }}>Use every 15 minutes</Button></div>
            <Checkbox checked={expAck} onChange={(e) => { setExpAck(e.target.checked); if (e.target.checked) { upd({ searchLoad: expPick }); setExpPick(null); setExpAck(false); } }}>I understand every 5 minutes is experimental</Checkbox>
          </Alert>}
          {switchPick && <Alert appearance="warning" title={`Switch to ${LOAD_LABEL[switchPick].toLowerCase()}?`}>
            {switchConfirmation('refresh period', switchAt)}
            {stagedRev
              ? loadSwitchLines(switchGroups, stagedRev).map((line) => <div key={line}>{line}</div>)
              : <div>Checking what was edited in Cribl Search…</div>}
            <div className="row">
              <Button variant="primary" size="sm" disabled={switchBusy || !stagedRev} onClick={() => void confirmLoad()}>Change the refresh period and deploy</Button>
              <Button variant="secondary" size="sm" disabled={switchBusy} onClick={() => setSwitchPick(null)}>Cancel</Button>
            </div>
            {switchErr && <Text color="attention">{switchErr}</Text>}
          </Alert>}
          {switchSaved && <Text color="subtle">{switchSaved}</Text>}
          {EXPERIMENTAL_LOADS.includes(settings.searchLoad) && <>
            <Text color="subtle">{`Current load: ${LOAD_LABEL.standard}`}</Text>
            <Alert appearance="info" title="Every 5 minutes is experimental">
              {standardNote()}
              <div><Button variant="secondary" size="sm" onClick={() => upd({ searchLoad: 'fast' })}>Switch to every 15 minutes</Button></div></Alert>
          </>}
          {settings.searchLoad === 'daily' && !expPick && <>
            <RollCallFields rollCall={settings.rollCall} onChange={(rollCall) => upd({ rollCall })} />
            <Checkbox checked={settings.rollCall.allClear} onChange={(e) => upd({ rollCall: { ...settings.rollCall, allClear: e.target.checked } })}>Also send when every sender reports</Checkbox>
            <Text color="subtle">The roll call goes to the Notify targets below. It lists a sender until it reports again, is muted or retired, or has been silent 30 days. The Overview opens from the latest roll call and draws charts when you ask.</Text>
          </>}
          {cost && <Text color="subtle">{cost}</Text>}
          {oldLoad && oldLoad !== settings.searchLoad && <Alert appearance="warning" title="Refresh period changed">
            Refresh period changed: {LOAD_NAME[oldLoad]} → {LOAD_NAME[settings.searchLoad]}. Deploy from Setup to switch the schedules. Until then Cribl Search keeps the {LOAD_NAME[oldLoad]} schedule.</Alert>}
        </div>
      </Section>
      <Section span={12} title="Pulse searches in Cribl Search" error={err} onRetry={() => void load()}>
        <Table density="compact" appearance="flat" items={rowsOf(status.filter((r) => !r.extra || r.exists), ['id', 'desc', 'cron', 'exists', 'enabled'])} visibleColumns={vis(['id', 'desc', 'cron', 'exists', 'enabled'])} columns={cols([
          { id: 'id', label: 'Saved search' }, { id: 'desc', label: 'Purpose' }, { id: 'cron', label: 'Schedule' },
          { id: 'exists', label: 'Installed', render: (v) => <Tag size="sm" color={v ? 'success' : 'default'}>{v ? 'yes' : 'no'}</Tag> },
          { id: 'enabled', label: 'Enabled', render: (v, item) => (item?.extra && v
            ? <Tag size="sm" color="warning">installed, the plan disables it</Tag>
            : <Tag size="sm" color={v ? 'success' : 'warning'}>{v ? 'on' : 'off'}</Tag>) }])} />
      </Section>
      {addOpen && <AddChannelModal existingIds={targets.map((t) => t.id)} onClose={() => setAddOpen(false)}
        email={settings.notify.email} onEmail={(email) => upd({ notify: { ...settings.notify, email } })}
        onCreated={async (id) => {
          upd({ notify: { ...settings.notify, targets: settings.notify.targets.includes(id) ? settings.notify.targets : [...settings.notify.targets, id] } });
          await listTargets().then(setTargets).catch(() => undefined);
        }} />}
      <Section span={12} title="Channels" action={<Button variant="secondary" size="sm" onClick={() => setAddOpen(true)}>Add channel</Button>}>
        <div className="stack">
          {onlySystem && <Alert appearance="info" title="Add a channel">Your org only has email and in-product notifications. Add Slack, Teams, PagerDuty or a webhook to get Pulse alerts where your team works.
            <div><Button variant="secondary" size="sm" onClick={() => setAddOpen(true)}>Add channel</Button></div></Alert>}
          <Table density="compact" appearance="flat" items={rowsOf(chRows, chIds)} visibleColumns={vis(chIds)} columns={cols([
            { id: 'id', label: 'Target' },
            { id: 'kind', label: 'Type', render: (v) => <Tag size="sm" color="default">{v}</Tag> },
            { id: 'where', label: 'Where' },
            { id: 'tone', label: 'Health', render: (v) => <Tag size="sm" color={v}>{v === 'success' ? 'Green' : v === 'warning' ? 'Yellow' : v === 'danger' ? 'Red' : 'No status'}</Tag> },
            { id: 'sentErr', label: 'Sent / errors' },
            { id: 'use', label: 'Alerts use it', render: (_v, r) => <Switch aria-label={`Alerts use ${r.id}`} checked={isOn(r.id)} disabled={r.id === 'system_email'} onChange={() => tgl(r.id)} /> },
            { id: 'actions', label: 'Actions', render: (_v, r) => <><a className="lk" href="/search/settings/targets" target="_top" aria-label={`Open ${r.id} in Cribl`}>Open in Cribl</a> <SendTest targetId={r.id} /></> }])} />
        </div>
      </Section>
      <Section span={12} title="Routing" action={<Button variant="secondary" size="sm" disabled={routes.length >= MAX_ROUTES} onClick={() => setEditing('new')}>Add route</Button>}>
        <div className="stack">
          {editing && <RouteDrawer key={editing} route={routes.find((r) => r.id === editing) ?? { id: '', name: '', when: {}, targets: [], final: false }} routes={routes} channels={targets} onClose={() => setEditing(undefined)}
            onSave={(r) => { setRoutes(routes.some((x) => x.id === r.id) ? routes.map((x) => (x.id === r.id ? r : x)) : [...routes, r].slice(0, MAX_ROUTES)); setEditing(undefined); }} />}
          {p4Warn.map((t) => <Alert key={t} layout="inline" appearance="warning">{t}</Alert>)}
          <Table density="compact" appearance="flat" items={rowsOf(rtRows, rtIds)} visibleColumns={vis(rtIds)} columns={cols([
            { id: 'n', label: '#', render: (_v, r) => r.fixed ? '' : <><IconButton icon={CaretUp} aria-label={`Move ${r.name} up`} variant="tertiary" size="sm" disabled={r.i === 0} onClick={() => setRoutes(moveRoute(routes, r.i, -1))} />
              <IconButton icon={CaretDown} aria-label={`Move ${r.name} down`} variant="tertiary" size="sm" disabled={r.i === routes.length - 1} onClick={() => setRoutes(moveRoute(routes, r.i, 1))} /> {r.i + 1}</> },
            { id: 'name', label: 'Name' },
            { id: 'when', label: 'When' },
            { id: 'targets', label: 'Send to', render: (_v, r) => <>{r.targetList.map((t: string) => <Tag key={t} size="sm" color="default">{t}</Tag>)}</> },
            { id: 'severity', label: 'Severity' },
            { id: 'final', label: 'Final', render: (_v, r) => r.fixed ? '' : r.final ? <Tag size="sm" color="warning">final</Tag> : <Text color="subtle">no</Text> },
            { id: 'actions', label: 'Actions', render: (_v, r) => r.fixed ? '' : <><IconButton icon={EditOutlined} aria-label={`Edit ${r.name}`} variant="tertiary" size="sm" onClick={() => setEditing(r.id)} />
              <IconButton icon={DeleteOutlined} aria-label={`Remove ${r.name}`} variant="tertiary" size="sm" onClick={() => setRoutes(routes.filter((x) => x.id !== r.id))} /></> }])} />
        </div>
      </Section>
      <Section span={5} title="Notify"><div className="stack">
        <EmailRow key={settings.notify.email} email={settings.notify.email} onSave={(email) => upd({ notify: { ...settings.notify, email } })} />
        <div className="row"><Switch aria-label="Send recovery notifications" checked={settings.notify.recovery !== false} onChange={(e) => upd({ notify: { ...settings.notify, recovery: e.target.checked } })} /><Text>Send recovery notifications</Text></div>
        <Text variant="body-sm-semibold">Alert rules by criticality</Text>
        <ClassRulesTable classes={classesOf(settings)}
          counts={senderCounts} load={normalizeLoad(settings.searchLoad)} onChange={(classes) => upd({ notify: { ...settings.notify, classes } })} />
        <Text variant="body-xs-normal" color="subtle">Where alerts go is set in Routing.</Text>
        <div className="rule-summary"><Text variant="body-sm-semibold">Rule</Text>
          <Text color="subtle">tolerance = clamp({L.K} × learned gap, {fmtDur(L.MIN_GAP)}, {fmtDur(L.MAX_GAP)}) — <Link className="lk" to="/settings/thresholds">tune it in the threshold lab →</Link></Text></div>
        <NumberField label="Learning period (active minutes before alerting)" value={L.LEARN_MIN} min={1} onChange={(v) => upd({ learning: { ...L, LEARN_MIN: v } })} />
        <div className="row2">
          <NumberField label="Delayed when events arrive later than (s)" value={L.LAG_MAX} min={60} step={60} onChange={(v) => upd({ learning: { ...L, LAG_MAX: v } })} helperText={fmtDur(L.LAG_MAX)} />
          <NumberField label="Clock ahead by more than (s)" value={L.FUTURE_S} min={30} step={30} onChange={(v) => upd({ learning: { ...L, FUTURE_S: v } })} helperText={fmtDur(L.FUTURE_S)} />
        </div>
        <NumberField label="Low volume below (% of the usual hourly volume)" value={Math.round(L.VOL_MIN * 100)} min={1} max={99} step={5} onChange={(v) => upd({ learning: { ...L, VOL_MIN: v / 100 } })} />
        <div className="rule-summary"><Text variant="body-sm-semibold">One alert for a collective silence</Text>
          <Text color="subtle">When at least {L.SRC_MIN} senders of a source and {Math.round(L.SRC_PCT * 100)}% of them go silent together, Pulse sends one source alert instead of one per sender.</Text>
          <div className="row2"><NumberField label="Minimum senders" value={L.SRC_MIN} min={2} onChange={(v) => upd({ learning: { ...L, SRC_MIN: v } })} />
            <NumberField label="Share silent (%)" value={Math.round(L.SRC_PCT * 100)} min={10} max={100} step={5} onChange={(v) => upd({ learning: { ...L, SRC_PCT: v / 100 } })} /></div></div>
        <Text variant="body-xs-normal" color="subtle">Alert messages include the sender's criticality and owning team from the Senders page (lookup pulse_assets.csv).</Text>
      </div></Section>
  </>);
  return bare ? body : <Page crumbs={[{ label: 'Alerts' }]} sub="Scheduled detection and notifications in Cribl Search">{body}</Page>;
}
