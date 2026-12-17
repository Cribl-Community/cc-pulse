// Spec 083 D6/D13 (F10): the Accuracy control's options, the switch confirmation, the periodSince wiring and the
// switch run (mocked fetch), plus source-level checks that nothing runs on mount and every refresh-period change site
// goes through the confirmation.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-accuracy-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral',
  '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
build('src/lib/accuracy.ts', 'a.mjs');
build('src/lib/periodSwitch.ts', 'p.mjs');
const A = await import(join(tmp, 'a.mjs'));
const P = await import(join(tmp, 'p.mjs'));
build('src/lib/settings.ts', 's.mjs');
const S = await import(join(tmp, 's.mjs'));

globalThis.window = globalThis;
globalThis.CRIBL_API_URL = 'http://x/api/v1';
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } };
const j = JSON.stringify;
const src = (p) => readFileSync(join(root, p), 'utf8');

/* ── AC1/AC2: the options ── */
const labels = (l) => A.accuracyOptions(l).map((o) => o.label);
t(`default option first (got ${j(labels('fast'))})`, A.accuracyOptions('fast')[0]?.label === 'Follow the refresh period' && A.accuracyOptions('fast')[0]?.id === A.FOLLOW);
t(`Every 15 minutes: the quarter hour and the hour (got ${j(labels('fast'))})`, j(labels('fast')) === j(['Follow the refresh period', 'To the quarter hour', 'To the hour']));
t(`Every hour: only To the hour (got ${j(labels('hourly'))})`, j(labels('hourly')) === j(['Follow the refresh period', 'To the hour']));
t('Every hour never offers To the minute', !labels('hourly').includes('To the minute') && !labels('hourly').includes('To the quarter hour'));
t(`Every 6 hours: nothing beyond the default (got ${j(labels('sixhourly'))})`, j(labels('sixhourly')) === j(['Follow the refresh period']));
t(`Once a day: nothing beyond the default (got ${j(labels('daily'))})`, j(labels('daily')) === j(['Follow the refresh period']));
t('ids of the tiers are the heartbeat periods', j(A.accuracyOptions('fast').map((o) => o.id)) === j(['follow', '900', '3600']));
t('accuracyValue: a coarser override selects its tier', A.accuracyValue('hourly', 3600) === '3600');
t('accuracyValue: an override not coarser falls back to Follow', A.accuracyValue('sixhourly', 900) === 'follow' && A.accuracyValue('hourly', undefined) === 'follow');

/* ── the choice saves settings.accuracy ── */
const base = { ...S.normalizeSettings({ searchLoad: 'hourly', dataset: 'pulse', rollup: 'auto' }), accuracy: { dmz: 3600 } };
t('withAccuracy sets the group', j(A.withAccuracy(base, 'prod', '3600').accuracy) === j({ dmz: 3600, prod: 3600 }));
t('withAccuracy Follow removes the group', j(A.withAccuracy(base, 'dmz', 'follow').accuracy) === undefined && !('accuracy' in A.withAccuracy(base, 'dmz', 'follow')));
t('withAccuracy refuses a finer tier', A.withAccuracy({ ...base, accuracy: undefined }, 'prod', '60').accuracy === undefined);

/* ── AC3: the switch confirmation ── */
const NOW = Date.UTC(2026, 11, 15, 9, 30);
const end = A.dayTime(NOW + 24 * 3600 * 1000);
const msgR = A.switchConfirmation('refresh period', NOW);
t(`confirmation names the restart (got ${msgR})`, msgR.includes("Changing the refresh period restarts Pulse's count."));
t(`confirmation names the end time ${end}`, /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d\d:\d\d$/.test(end) && msgR.includes(`For the next 24 hours, until ${end}, Pulse lists only the senders it sees from now on.`));
t('the end time is now + 24 h (the next day)', end.slice(0, 3) !== A.dayTime(NOW).slice(0, 3) && end.slice(4) === A.dayTime(NOW).slice(4));
t('confirmation: the silent sender and the advice', msgR.includes("A sender already silent won't be flagged.") && msgR.endsWith('Every 15 minutes is the most accurate, and it fits up to about 5,000 senders.'));
t('accuracy confirmation', A.switchConfirmation('accuracy', NOW).startsWith("Changing the accuracy restarts Pulse's count."));

/* ── periodSince via periodSinceFor ── */
const nowS = 1797400000;
const prev = (o) => ({ app: 'x', at: 'x', load: 'hourly', rollCall: null, dataset: 'pulse', rollupMode: 'raw', settings: { searchLoad: 'hourly' }, objects: [], ...o });
t('first install: no periodSince', P.settingsWithSince(null, { ...base, periodSince: 5 }, nowS).periodSince === undefined);
t('refresh period switch: periodSince = now', P.settingsWithSince(prev({ load: 'fast', settings: { searchLoad: 'fast' } }), base, nowS).periodSince === nowS);
t('accuracy switch: periodSince = now', P.settingsWithSince(prev({ settings: { searchLoad: 'hourly' } }), { ...base, accuracy: { prod: 3600 } }, nowS).periodSince === nowS);

/* ── AC4: nothing runs before the confirmation; the confirmed switch runs periodPlan and the Search plan ── */
const reqs = [];
let manifest = null;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url), m = (init.method ?? 'GET').toUpperCase();
  reqs.push({ m, u, body: init.body ? JSON.parse(String(init.body)) : undefined });
  const res = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  if (/\/kvstore\/deployments\/search$/.test(u) && m === 'GET') return manifest ? res(200, manifest) : res(404, {});
  if (/\/kvstore\//.test(u)) return m === 'GET' ? res(404, {}) : res(200, {});
  if (/\/lib\/vars\//.test(u) && m === 'GET') return res(404, { message: 'not found' });
  if (/\/datasets/.test(u) && m === 'GET') return res(200, { items: [{ id: 'pulse', format: 'parquet' }, { id: 'pulse_5m', format: 'parquet' }, { id: 'pulse_15m', format: 'parquet' }, { id: 'pulse_1h', format: 'parquet' }] });
  if (/\/version\/commit/.test(u)) return res(200, { items: [{ commit: 'c0ffee00' }] });
  return res(200, { items: [] });
};
const steps = P.switchSteps(['prod', 'dmz'], { ...base, accuracy: { prod: 3600 } }, prev({}));
const ids = steps.map((s) => s.id);
t(`building the switch sends no request (got ${reqs.length})`, reqs.length === 0);
t(`switch steps: hb-period per group, then the Search record (ids: ${j(ids)})`, ids.includes('hb-period-prod') && ids.includes('hb-period-dmz') && ids.includes('manifest') && ids.indexOf('hb-period-prod') < ids.indexOf('manifest'));
t('switch step ids are unique', new Set(ids).size === ids.length);
t('without a Search deployment the switch is periodPlan only', !P.switchSteps(['prod'], base, null).some((s) => s.id === 'manifest'));

manifest = null;
const r = await P.applySwitch({ ...base, accuracy: { prod: 3600 } }, ['prod'], { nowS });
const settingsPut = reqs.findIndex((x) => x.m === 'PUT' && /\/kvstore\/settings\/app$/.test(x.u));
const hbPatch = reqs.findIndex((x) => x.m === 'PATCH' && /\/lib\/vars\/PULSE_HB_PERIOD_S$/.test(x.u));
t(`applySwitch saves the settings, then writes PULSE_HB_PERIOD_S (settings at ${settingsPut}, var at ${hbPatch})`, settingsPut >= 0 && hbPatch > settingsPut);
t(`applySwitch saves settings.accuracy (got ${j(reqs[settingsPut]?.body?.accuracy)})`, j(reqs[settingsPut]?.body?.accuracy) === j({ prod: 3600 }));
t(`applySwitch on prod To the hour writes 3600 (got ${j(reqs[hbPatch]?.body)})`, String(reqs[hbPatch]?.body?.value) === '3600');
t(`applySwitch reports the outcome (got ${j({ failed: r.failed, steps: r.steps })})`, Array.isArray(r.failed) && r.steps > 0);

reqs.length = 0;
manifest = prev({ load: 'fast', settings: { searchLoad: 'fast' } });
const s2 = await P.withPeriodSince({ ...base }, nowS);
t('withPeriodSince reads deployments/search and sets periodSince on a refresh-period switch', s2.periodSince === nowS && reqs.every((x) => x.m === 'GET'));
let threw = false;
globalThis.fetch = async () => { throw new Error('offline'); };
try { await P.applySwitch(base, ['prod'], { nowS }); } catch { threw = true; }
t('applySwitch throws when the read fails (the caller reports it)', threw);

/* ── source level: the wiring ── */
const settingsSrc = src('src/pages/Settings.tsx');
const ctl = settingsSrc.slice(settingsSrc.indexOf('function AccuracyControl'), settingsSrc.indexOf('function General'));
t('Settings → Data renders AccuracyControl', /title="Data"[\s\S]*<AccuracyControl \/>/.test(settingsSrc));
t('AccuracyControl: no effect on mount', ctl.length > 0 && !/useEffect/.test(ctl));
const applyBody = ctl.slice(ctl.indexOf('async function apply'), ctl.indexOf('if (!groups.length)'));
t('AccuracyControl: applySwitch runs only in apply()', (ctl.match(/applySwitch\(/g) ?? []).length === 1 && /applySwitch\(/.test(applyBody));
t('AccuracyControl: apply() catches and reports a failure', /try \{[\s\S]*catch \(e\)[\s\S]*setMsg/.test(applyBody));
t('AccuracyControl: confirm button calls apply, the select only stages', /onClick=\{\(\) => void apply\(\)\}/.test(ctl) && /setPending\(/.test(ctl) && /switchConfirmation\('accuracy'/.test(ctl));
t('periodPlan is called from periodSwitch (after the confirmation only)', /periodPlan\(groups, s\)/.test(src('src/lib/periodSwitch.ts')));

const alerts = src('src/pages/Alerts.tsx');
{
  // Every refresh-period change goes through upd, and upd stages a new searchLoad (the confirmation) unless confirmed;
  // only confirmLoad passes `confirmed`.
  t('Alerts: upd stages a new refresh period unless confirmed', /const upd = \(patch[^\n]*confirmed = false\) => \{ if \(!confirmed && patch\.searchLoad !== undefined && stageSwitch\(patch\.searchLoad\)\) return/.test(alerts));
  // Review R3: the save carries no periodSince; after the deploy ran, the page takes the one the deploy saved.
  const cl = alerts.slice(alerts.indexOf('const confirmLoad'), alerts.indexOf('const kinds = useMemo'));
  t('Alerts: only confirmLoad saves a confirmed switch', (alerts.match(/\}, true\)/g) ?? []).length === (cl.match(/\}, true\)/g) ?? []).length
    && /await upd\(\{ searchLoad: switchPick \}, true\)[\s\S]*runAll\(switchSteps\([\s\S]*withDeployedSince\(next\)[\s\S]*upd\(\{ searchLoad: switchPick, periodSince: since \}, true\)/.test(cl));
  t('Alerts: the refresh-period controls still call upd', (alerts.match(/upd\(\{ searchLoad/g) ?? []).length >= 4 && !/saveSettings\(s\)[^\n]*\n[\s\S]*saveSettings\(/.test(alerts));
  t('Alerts: stageSwitch stages a switch once Search was deployed', /const stageSwitch[\s\S]{0,300}deployed === null[\s\S]{0,200}setSwitchPick\(l\)/.test(alerts));
}
t("Alerts: the switch confirmation uses switchConfirmation('refresh period', …)", /switchConfirmation\('refresh period', switchAt\)/.test(alerts));
t('Alerts: confirmLoad does not compute periodSince at save time, and reports a failure', !/settingsWithSince/.test(alerts) && /const confirmLoad[\s\S]*catch \(e\)[\s\S]*setSwitchErr/.test(alerts));
const setup = src('src/pages/Setup.tsx');
const saveLoadSrc = setup.slice(setup.indexOf('const saveLoad = async'), setup.indexOf('const syncSince'));
t('Setup: saveLoad does not set periodSince (the deploy does)', saveLoadSrc.length > 0 && !/withPeriodSince|settingsWithSince|periodSince/.test(saveLoadSrc));
t('Setup: after a deploy the page takes the periodSince it saved', /const syncSince = [^\n]*withDeployedSince\(settings\)/.test(setup) && /const rereadStatus = \(\) => \{ setStatusReads\(\(n\) => n \+ 1\); syncSince\(\); \}/.test(setup));
t("Setup: the deploy confirmation names the restart on a switch", /switchConfirmation\('refresh period', Date\.now\(\)\)/.test(setup) && /const confirmLines = switching \? \[\.\.\.reviewLines, switchConfirmation/.test(setup) && /notes=\{confirmLines\}/.test(setup));
const modal = src('src/components/LoadChoiceModal.tsx');
t("LoadChoiceModal: the switch warning above Save", /restartNote && current && value !== current[\s\S]{0,200}switchConfirmation\('refresh period'/.test(modal) && /restartNote=\{chosen\}/.test(modal));

if (fail) { console.log(`test-accuracy-control: ${fail} failed`); process.exit(1); }
console.log('test-accuracy-control: all passed');
