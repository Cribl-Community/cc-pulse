import { EmbeddedPage, Page, Section } from '../components/ui';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { useState, type ComponentType } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { VersionLine } from '../components/DeployStatus';
import { RemovePulse } from '../components/RemovePulse';
import { useDeployStatus } from '../components/useDeployStatus';
import { REVIEW_STATE } from '../lib/deployStatus';
import { Alert, Button, Collapse, PasswordField, SelectField, TabNav, Text, TextField } from '@capra/core';
import { MODELS, normalizeRollup, saveAi, saveSettings, validDestination, type AiProvider } from '../lib/settings';
import { refreshHelper, rollupLine } from '../lib/loadLabels';
import { DEFAULT_REFRESH, type RefreshChoice } from '../lib/refresh';
import { SETTINGS_TABS, isSettingsTab, settingsPath, setupPath, type SettingsTab } from '../lib/nav';
import { usePulse } from '../state';
import { useSetupGuide } from '../lib/setupGuide';
import { Thresholds } from './Thresholds';
import { Policies } from './Policies';
import { Setup } from './Setup';
import { Health } from './Health';
import { accuracyOptions, accuracyValue, switchConfirmation, withAccuracy, FOLLOW, TIER_LABEL } from '../lib/accuracy';
import { accuracySwitchLines, applySwitch, switchReview, type SwitchReview } from '../lib/periodSwitch';
import { readSwitchReview } from '../components/useDeployStatus';
import { hostOrigin } from '../lib/host';
import { LOAD_LABEL, normalizeLoad, type HbPeriod } from '../lib/cadence';

const REFRESH_ITEMS = [{ id: '1m', label: 'Every 1 minute' }, { id: '2m', label: 'Every 2 minutes' }, { id: '5m', label: 'Every 5 minutes' }, { id: '15m', label: 'Every 15 minutes' }, { id: 'manual', label: 'Manual' }];
const ROLLUP_REASON: Record<string, string> = {
  'no-search': 'the pulse_rollup saved search is not published', disabled: 'the pulse_rollup search is disabled',
  'other-dataset': 'the pulse_rollup search reads another dataset', 'wrong-target': 'the pulse_rollup search writes elsewhere',
  empty: 'no rollup data yet', behind: 'behind, reading raw data',
};
const ROLLUP_ITEMS = [{ id: 'auto', label: 'Auto' }, { id: 'off', label: 'Off' }];
const PROVIDERS = [{ id: 'cribl', label: 'Cribl AI (this organization’s AI Settings)' }, { id: 'anthropic', label: 'Anthropic' }, { id: 'openai', label: 'OpenAI' }];

/* Spec 013 §1: Settings hosts the config pages as header tabs, one route each: /settings/<tab>.
   Tabs: SETTINGS_TABS in lib/nav (General · Setup · Thresholds · Policies). Spec 068: Alerts moved into Setup → Search. */
const TAB_CONTENT: Record<SettingsTab, ComponentType> = { general: General, setup: Setup, health: Health, thresholds: Thresholds, policies: Policies };

/** Capra TabNav for Settings. Each tab is its own path, so the selected tab comes from the URL. */
export function SettingsTabs({ active }: { active: SettingsTab }) {
  return <TabNav aria-label="Settings sections" activeKey={active} items={SETTINGS_TABS.map((t) => ({ key: t.key, name: t.name, href: settingsPath(t.key) }))} />;
}

/** /settings/:tab — the Settings header band with the tabs, and the tab's page below it. */
export function Settings() {
  const { tab } = useParams();
  const { search } = useLocation();
  if (tab === 'alerts') return <Navigate to={setupPath('search')} replace />;
  if (tab === 'deploy') return <Navigate to={settingsPath('setup', search)} replace />;
  if (!isSettingsTab(tab)) return <Navigate to={settingsPath('general', search)} replace />;
  const Content = TAB_CONTENT[tab];
  return (
    <Page title="Settings" nav={<SettingsTabs active={tab} />}>
      <EmbeddedPage><ErrorBoundary key={tab}><Content /></ErrorBoundary></EmbeddedPage>
    </Page>
  );
}

/** Spec 083 D6/D13: Accuracy per worker group. Picking an option only stages it and shows the confirmation; the
 *  confirm button saves settings.accuracy and periodSince and runs the switch on that one group (periodPlan([group]),
 *  then the Search plan with Keep mine on every object edited in Cribl, read when the change is staged; Search is left
 *  out when that read fails). The confirmation names each write. Nothing is written on page load: the groups come
 *  from the deployment records the app already read. */
function AccuracyControl() {
  const { settings, setSettings, deployments, demo } = usePulse();
  const groups = [...new Set((deployments ?? []).map((d) => d.group).filter((g): g is string => typeof g === 'string' && g !== ''))].sort();
  const [pending, setPending] = useState<{ group: string; id: string; at: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // The review read of the staged change (GET only, started by the pick, never on mount); null while it reads.
  const [review, setReview] = useState<{ at: number; r: SwitchReview } | null>(null);
  const load = normalizeLoad(settings.searchLoad);
  const options = accuracyOptions(load);
  const label = (id: string) => (id === FOLLOW ? `follow the refresh period (${LOAD_LABEL[load]})` : TIER_LABEL[Number(id) as HbPeriod]);
  const stage = (g: string, id: string) => {
    if (id === accuracyValue(load, settings.accuracy?.[g])) { setPending(null); setReview(null); return; }
    const at = Date.now();
    setPending({ group: g, id, at }); setReview(null);
    if (demo) { setReview({ at, r: switchReview({ deployed: false, drift: [] }) }); return; }
    void readSwitchReview(settings).then((r) => switchReview(r), () => switchReview(null))
      .then((r) => setReview((cur) => (cur && cur.at > at ? cur : { at, r })));
  };
  const staged = pending && review?.at === pending.at ? review.r : null;
  async function apply() {
    if (!pending || busy || !staged) return;
    const p = pending, rv = staged;
    const next = withAccuracy(settings, p.group, p.id);
    setBusy(true); setMsg(null);
    try {
      if (demo) { setSettings(next); setMsg({ ok: true, text: `Demo: ${p.group} set to ${label(p.id)} (nothing written).` }); return; }
      // Only the named group, and Search with Keep mine on every object edited in Cribl (none when the read failed).
      const r = await applySwitch(next, [p.group], { link: { origin: hostOrigin(), base: window.CRIBL_BASE_PATH }, keep: rv.keep, search: rv.search });
      setSettings(r.settings);
      const kept = r.search && rv.kept.length ? ` Kept as edited in Cribl: ${rv.kept.join(', ')}.` : '';
      setMsg(r.failed.length
        ? { ok: false, text: `${p.group} is saved as ${label(p.id)}, but the deploy failed at ${r.failed.join(', ')}. Deploy again from Setup.` }
        : { ok: true, text: `${p.group} now sends at ${label(p.id)}: deployed to ${p.group}${r.search ? ' and Search' : ''}.${kept}${r.search || !rv.unread ? '' : ' Deploy Search from Setup → Review changes to carry it there.'}` });
    } catch (e) {
      setMsg({ ok: false, text: `Could not change the accuracy of ${p.group}: ${e instanceof Error ? e.message : String(e)}. Nothing was deployed.` });
    } finally { setBusy(false); setPending(null); setReview(null); }
  }
  if (!groups.length) return <Text variant="body-xs-normal" color="subtle">Accuracy: deploy Pulse to a worker group first (Setup), then set each group's accuracy here.</Text>;
  return (
    <div className="stack-sm">
      {groups.map((g) => (
        <SelectField key={g} label={`Accuracy · ${g}`} items={options} disabled={busy || options.length < 2}
          value={pending?.group === g ? pending.id : accuracyValue(load, settings.accuracy?.[g])}
          onChange={(k) => { if (k == null) return; setMsg(null); stage(g, String(k)); }}
          helperText={options.length < 2 ? `${LOAD_LABEL[load]} already sends at its coarsest tier: no coarser option.` : 'A group can be coarser than the refresh period, never finer.'} />))}
      {pending && <Alert appearance="warning" title={`Change ${pending.group} to ${label(pending.id)}?`}>
        {switchConfirmation('accuracy', pending.at)}
        {staged
          ? <ul>{accuracySwitchLines(pending.group, withAccuracy(settings, pending.group, pending.id), staged).map((l) => <li key={l}>{l}</li>)}</ul>
          : <Text variant="body-xs-normal" color="subtle">Reading what was edited in Cribl Search…</Text>}
        <div className="row">
          <Button variant="primary" size="sm" disabled={busy || !staged} onClick={() => void apply()}>Change accuracy and deploy</Button>
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => { setPending(null); setReview(null); }}>Cancel</Button>
        </div>
      </Alert>}
      {msg && <Alert appearance={msg.ok ? 'success' : 'danger'} layout="inline">{msg.text}</Alert>}
    </div>
  );
}

function General() {
  const { ai, setAi, settings, setSettings, rollupVerdict, deployments } = usePulse();
  const { openGuide } = useSetupGuide();
  const navigate = useNavigate();
  // Spec 043 §1: the same version line as Setup (read-only); Review changes opens it on Setup.
  const deployStatus = useDeployStatus({ settings, records: deployments });
  const [key, setKey] = useState('');
  const [saved, setSaved] = useState(false);
  async function save() { setAi(await saveAi(ai, key || undefined)); await saveSettings(settings); setKey(''); setSaved(true); setTimeout(() => setSaved(false), 2500); }
  return (
    <Page crumbs={[{ label: 'Settings' }]} sub="AI provider and data locations">
      <div className="span-12"><VersionLine status={deployStatus} onReview={() => navigate(settingsPath('setup'), { state: REVIEW_STATE })} /></div>
      <Section span={6} title="AI"><div className="stack">
        <SelectField label="Provider" items={PROVIDERS} value={ai.provider}
          onChange={(k) => { if (!k) return; const p = String(k) as AiProvider; setAi({ provider: p, model: MODELS[p][0] }); }} />
        {ai.provider === 'cribl'
          ? <Text color="subtle">Uses the model and guardrails your admin configured in Cribl Settings → AI Settings. No key needed, nothing leaves Cribl.</Text>
          : <>
            <SelectField label="Model" items={MODELS[ai.provider].map((m) => ({ id: m, label: m }))} value={ai.model} onChange={(k) => k && setAi({ ...ai, model: String(k) })} />
            <PasswordField label={`API key ${ai.apiKeySet ? '(stored — leave blank to keep)' : ''}`} value={key} onChange={setKey} />
            <Text variant="body-xs-normal" color="subtle">Stored encrypted in the app KV store and injected by the platform proxy; the browser never reads it back.</Text></>}
      </div></Section>
      <Section span={6} title="Data"><div className="stack">
        <TextField label="Lake dataset (pulse.heartbeat metrics)" value={settings.dataset} onChange={(v) => setSettings({ ...settings, dataset: v })} />
        <TextField label="Stream destination id" value={settings.destination} onChange={(v) => setSettings({ ...settings, destination: v })} />
        {!validDestination(settings.destination) && <Text variant="body-xs-normal" color="attention">Letters, digits, _ and - only (for example pulse_lake): Stream refuses other characters.</Text>}
        <TextField label="Default observer filter (all sources)" value={settings.routeFilter} onChange={(v) => setSettings({ ...settings, routeFilter: v })} />
        <SelectField label="Refresh" items={REFRESH_ITEMS} value={settings.refresh ?? DEFAULT_REFRESH}
          onChange={(k) => k && setSettings({ ...settings, refresh: String(k) as RefreshChoice })}
          helperText={refreshHelper(settings.searchLoad, settings.rollCall)} />
        <AccuracyControl />
        {/* Spec 066: the rollup is Pulse's own choice on Auto (raw until it is ready, then a one-click switch). Off stays as an
            escape hatch, out of the way. */}
        <Collapse title="Advanced" defaultExpanded={settings.rollup === 'off'}>
          <div className="stack-sm">
            <SelectField label="Rollup" items={ROLLUP_ITEMS} value={settings.rollup ?? 'auto'}
              onChange={(k) => k && setSettings({ ...settings, rollup: normalizeRollup(String(k)) })}
              helperText="Leave on Auto: Pulse reads raw data until the 5-minute rollup is ready, then offers the switch. Off always reads raw data — use it if the rollup misbehaves, or if Setup → Search → Refresh period shows the rollup costs more than it saves." />
            {rollupLine(settings.searchLoad)
              ? <Text variant="body-xs-normal" color="subtle">{rollupLine(settings.searchLoad)}</Text>
              : rollupVerdict && <Text variant="body-xs-normal" color="subtle">{rollupVerdict.use ? 'Rollup: in use' : `Rollup: ${ROLLUP_REASON[rollupVerdict.reason]}`}</Text>}
          </div>
        </Collapse>
      </div></Section>
      <div className="span-12 row"><Button variant="primary" onClick={() => void save()}>Save settings</Button>{saved && <Alert appearance="success" layout="inline">Saved</Alert>}<Button variant="secondary" onClick={openGuide}>Show the setup guide</Button></div>
      {/* Spec 085 D1: the last Section of General, below Save settings. It reads nothing until its button is clicked. */}
      <RemovePulse />
    </Page>
  );
}
