import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CaretDown, CaretUp, DeleteOutlined, EditOutlined } from '@capra/icons';
import { MAX_ROUTES, moveRoute, previewCount, whenSentence, type AlertRow, type Route, type RouteKind } from '../lib/routes';
import { critOf } from '../lib/inventory';
import { Alert, Button, Checkbox, Collapse, Drawer, IconButton, RadioGroup, RadioTile, SelectField, NumberField, Switch, Table, Tag, Text, TextField } from '@capra/core';
import { alertDelayMaxS, cadenceOf, EXPERIMENTAL_LOADS, installedLoad, LOAD_LABEL, normalizeLoad, OFFERED_LOADS, RECOMMENDED_LOAD, searchesVsRecommended, type InstalledLoad, type SearchLoad } from '../lib/cadence';
import { experimentalGainLine, experimentalWarning } from '../lib/loadLabels';
import { EconomyFields } from '../components/EconomyFields';
import { channelRows } from '../lib/channels';
import { AddChannelModal } from '../components/AddChannelModal';
// Each channel row has a Send test action (SendTest) next to Open in Cribl.
import { SendTest } from '../components/SendTest';
import { Page, Section } from '../components/ui';
import { listSaved, listTargets, loadSearchManifest, savedStatusOf, type SavedStatus, type SearchDeployment } from '../lib/deploy';
import { outdatedCount, savedDrift } from '../lib/outdated';
import { pendingChanges, pendingList } from '../lib/settingsDiff';
import { hostMode } from '../lib/host';
import { costLine, pulseCpuHours } from '../lib/searchCost';
import { listSearchJobs } from '../lib/searchJobs';
import { fmtDur } from '../lib/model';
import { defaultEvents, normalizeQuietM, normalizeRemindH, saveSettings, withLoadChoice } from '../lib/settings';
import { parseRecipients, recipientsError } from '../lib/email';
import { cols, rowsOf, vis } from '../lib/table';
import { lookbackSeconds } from '../lib/kql';
import { warmupEndsS } from '../lib/rollup';
import { formatTs } from '../lib/timefmt';
import { useTimeScope } from '../scopeContext';
import { usePulse } from '../state';

const LOAD_NAME: Record<InstalledLoad, string> = { ...LOAD_LABEL, mixed: 'two loads (mixed)' };
function loadDescription(load: SearchLoad, rc: { hour: number; minute: number; tz: string }): string {
  const c = cadenceOf(load, rc);
  const pad = (n: number) => String(n).padStart(2, '0');
  // Economy turns every incident alert off (SPEC table): the tile must say so.
  if (load === 'daily') return `No incident alerts · one roll call a day at ${pad(rc.hour)}:${pad(rc.minute)} (${rc.tz}) · ${c.runsPerDay} search a day`;
  const mins = Math.round(alertDelayMaxS(load) / 600) * 10;
  if (EXPERIMENTAL_LOADS.includes(load)) return `Alerts within about ${mins} minutes, ${experimentalGainLine(load)} · ${c.runsPerDay.toLocaleString('en-US')} searches a day, about ${searchesVsRecommended(load)}× every 15 minutes`;
  return `Alerts within about ${mins} minutes · ${c.runsPerDay} searches a day`;
}
const loadTiles = (rc: { hour: number; minute: number; tz: string }) => OFFERED_LOADS.map((id) => ({ id, title: LOAD_LABEL[id], description: loadDescription(id, rc),
  tag: id === RECOMMENDED_LOAD ? 'Recommended' : EXPERIMENTAL_LOADS.includes(id) ? 'Experimental' : undefined, experimental: EXPERIMENTAL_LOADS.includes(id) }));
/** The note shown while the load is every 5 minutes (D8 step 6): both numbers come from the cadences, none typed in. */
function standardNote(): string {
  const fewer = cadenceOf('standard').runsPerDay - cadenceOf('fast').runsPerDay;
  const mins = Math.round((alertDelayMaxS('fast') - alertDelayMaxS('standard')) / 60);
  return `Every 15 minutes runs ${fewer.toLocaleString('en-US')} fewer searches a day and alerts about ${mins} minutes later.`;
}
/** Spec 049 §3: quiet period per sender (notify.quietM, whole minutes, 0 = off), right after *Remind every*. The writer
 *  checks it once per load cycle (everyS); Once a day has no ledger, so the field is disabled there. */
function QuietPeriodField({ load, quietM, onChange }: { load: SearchLoad; quietM: number; onChange: (m: number) => void }) {
  const daily = load === 'daily';
  const everyS = cadenceOf(load).everyS;
  const m = normalizeQuietM(quietM);
  const help = daily ? 'Once a day sends one roll call; there is no quiet period.'
    : m ? `After a sender alerts, a new incident for it within ${m} min waits. It alerts when the ${m} min are up if the sender is still missing, and never if it is back. Checked every ${fmtDur(everyS)}.`
      : '0 = off: every new incident alerts at once';
  return <NumberField label="Quiet period per sender (minutes)" value={m} min={0} step={5} disabled={daily}
    onChange={(v) => onChange(normalizeQuietM(v))} helperText={help} />;
}
const ANY = '_any';
const KIND_ITEMS = [{ id: 'missing', label: 'Missing sender' }, { id: 'source_down', label: 'Source down' }, { id: 'digest', label: 'Digest' }];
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
  const { settings, setSettings, rollupOldestS } = usePulse();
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
  const upd = (patch: Partial<typeof settings>) => { const s = withLoadChoice(settings, patch); setSettings(s); void saveSettings(s); };
  const tgl = (id: string) => upd({ notify: { ...settings.notify, targets: settings.notify.targets.includes(id) ? settings.notify.targets.filter((t) => t !== id) : [...settings.notify.targets, id] } });
  const oldLoad = installedLoad(status);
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
      <Section span={12} title="Search load" action={<Link className="lk" to="/docs/search-chain">Learn more</Link>}>
        <div className="stack">
          <RadioGroup name="search-load" aria-label="Search load" value={expPick ?? settings.searchLoad} layout="vertical"
            onChange={(e) => {
              const l = normalizeLoad(e.target.value);
              setExpAck(false);
              if (EXPERIMENTAL_LOADS.includes(l) && l !== settings.searchLoad) { setExpPick(l); return; }
              setExpPick(null); upd({ searchLoad: normalizeLoad(e.target.value) });
            }}>
            {loadTiles(settings.rollCall).filter((l) => !l.experimental).map((l) => (
              <RadioTile key={l.id} value={l.id} description={l.description}>{l.title}{l.tag && <> <Tag size="sm" color="default">{l.tag}</Tag></>}</RadioTile>))}
            <Collapse title="Advanced" defaultExpanded={EXPERIMENTAL_LOADS.includes(settings.searchLoad)}>
              {loadTiles(settings.rollCall).filter((l) => l.experimental).map((l) => (
                <RadioTile key={l.id} value={l.id} description={l.description}>{l.title}{l.tag && <> <Tag size="sm" color="warning">{l.tag}</Tag></>}</RadioTile>))}
            </Collapse>
          </RadioGroup>
          {expPick && <Alert appearance="warning" title="Experimental">
            {experimentalWarning()}
            <div><Button variant="secondary" size="sm" onClick={() => { setExpPick(null); setExpAck(false); upd({ searchLoad: RECOMMENDED_LOAD }); }}>Use every 15 minutes</Button></div>
            <Checkbox checked={expAck} onChange={(e) => { setExpAck(e.target.checked); if (e.target.checked) { upd({ searchLoad: expPick }); setExpPick(null); setExpAck(false); } }}>I understand every 5 minutes is experimental</Checkbox>
          </Alert>}
          {EXPERIMENTAL_LOADS.includes(settings.searchLoad) && <>
            <Text color="subtle">{`Current load: ${LOAD_LABEL.standard}`}</Text>
            <Alert appearance="info" title="Every 5 minutes is experimental">
              {standardNote()}
              <div><Button variant="secondary" size="sm" onClick={() => upd({ searchLoad: 'fast' })}>Switch to every 15 minutes</Button></div></Alert>
          </>}
          {settings.searchLoad === 'daily' && !expPick && <>
            <EconomyFields rollCall={settings.rollCall} onChange={(rollCall) => upd({ rollCall })} />
            <Checkbox checked={settings.rollCall.allClear} onChange={(e) => upd({ rollCall: { ...settings.rollCall, allClear: e.target.checked } })}>Also send when every sender reports</Checkbox>
            <Text color="subtle">The roll call goes to the Notify targets below. It lists a sender until it reports again, is muted or retired, or has been silent 30 days. The Overview opens from the latest roll call and draws charts when you ask.</Text>
          </>}
          {cost && <Text color="subtle">{cost}</Text>}
          {oldLoad && oldLoad !== settings.searchLoad && <Alert appearance="warning" title="Search load changed">
            Search load changed: {LOAD_NAME[oldLoad]} → {LOAD_NAME[settings.searchLoad]}. Deploy from Setup to switch the schedules. Until then Cribl Search keeps the {LOAD_NAME[oldLoad]} schedule.</Alert>}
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
        <NumberField label="Remind every (hours)" value={settings.notify.remindH ?? 0} min={0} step={1} onChange={(v) => upd({ notify: { ...settings.notify, remindH: normalizeRemindH(v) } })}
          helperText={settings.notify.remindH ? `Send a reminder every ${settings.notify.remindH} h while an incident stays open` : '0 = off: no reminders'} />
        <QuietPeriodField load={normalizeLoad(settings.searchLoad)} quietM={settings.notify.quietM ?? 0} onChange={(m) => upd({ notify: { ...settings.notify, quietM: m } })} />
        <div className="rule-summary"><Text variant="body-sm-semibold">Rule</Text>
          <Text color="subtle">tolerance = clamp({L.K} × learned gap, {fmtDur(L.MIN_GAP)}, {fmtDur(L.MAX_GAP)}) — <Link className="lk" to="/settings/thresholds">tune it in the threshold lab →</Link></Text></div>
        <NumberField label="Learning period (active minutes before alerting)" value={L.LEARN_MIN} min={1} onChange={(v) => upd({ learning: { ...L, LEARN_MIN: v } })} />
        <NumberField label="Grace before alerting (seconds missing)" value={L.GRACE_S} min={0} step={60} onChange={(v) => upd({ learning: { ...L, GRACE_S: v } })}
          helperText={L.GRACE_S ? `A sender must stay missing ${fmtDur(L.GRACE_S)} past its tolerance; a blip that recovers sooner never alerts` : 'Alert as soon as the tolerance is exceeded'} />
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
