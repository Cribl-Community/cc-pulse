// Spec 083 D6/AC6 (review R1): a refresh-period or accuracy switch reaches a group that is already deployed.
// Before the fix, a group on pack 1.5.0 was "up to date" (or got a route-only plan) and PULSE_HB_PERIOD_S kept its
// old value. fleetPlan and routePlan are checked with a mocked fetch; the Alerts wiring at source level.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-period-redeploy-'));
const bundle = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral',
  '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
bundle('src/lib/fleetPlan.ts', 'f.mjs');
bundle('src/lib/deploy.ts', 'd.mjs');
const F = await import(join(tmp, 'f.mjs'));
const D = await import(join(tmp, 'd.mjs'));

globalThis.window = globalThis;
globalThis.CRIBL_API_URL = 'http://x/api/v1';
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } };

const reqs = [];
const kv = {};
globalThis.fetch = async (url, init = {}) => {
  const u = String(url), m = (init.method ?? 'GET').toUpperCase();
  reqs.push({ m, u, body: init.body ? JSON.parse(String(init.body)) : undefined });
  const res = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const k = /\/kvstore\/(.+)$/.exec(u)?.[1];
  if (k) {
    if (m === 'PUT') { kv[k] = JSON.parse(String(init.body)); return res(200, {}); }
    return k in kv ? res(200, kv[k]) : res(404, {});
  }
  if (/\/lib\/vars\//.test(u) && m === 'GET') return res(404, { message: 'not found' });
  if (/\/routes\/default$/.test(u) && m === 'GET') return res(200, { items: [{ id: 'default', routes: [] }] });
  if (/\/version\/commit/.test(u)) return res(200, { items: [{ commit: 'c0ffee00' }] });
  return res(200, { items: [] });
};
const hbWrites = () => reqs.filter((r) => r.m === 'PATCH' && /\/lib\/vars\/PULSE_HB_PERIOD_S$/.test(r.u));

const V = D.PACK_VERSION;
const base = { dataset: 'ds', destination: 'pulse_lake', routeFilter: "!__inputId.startsWith('cribl:')", rollup: 'off', notify: { targets: [], email: '', routes: [] } };
const rec = (group, inputs, hbPeriod) => ({ group, inputs, filter: '', at: '2026-12-01T00:00:00Z', pack: V, dataset: 'ds', destination: 'pulse_lake',
  ...(hbPeriod === undefined ? {} : { hbPeriod }) });
const target = (group, inputs, prev) => ({ group, mode: 'selected', inputs, prev, installed: V });
const lane = (plan, id) => plan.lanes.find((l) => l.id === id);

/* periodChanged: a record without hbPeriod runs the pack default, 60 s */
t('recordedHbPeriod: no hbPeriod → 60', D.recordedHbPeriod(rec('a', [])) === 60 && D.recordedHbPeriod(rec('a', [], 3600)) === 3600);
t('periodChanged: Every 15 minutes, old record → unchanged', D.periodChanged(rec('a', []), { ...base, searchLoad: 'standard' }) === false);
t('periodChanged: Every 6 hours, old record → changed', D.periodChanged(rec('a', []), { ...base, searchLoad: 'sixhourly' }) === true);
t('periodChanged: back to Every 15 minutes from 3600 → changed', D.periodChanged(rec('a', [], 3600), { ...base, searchLoad: 'standard' }) === true);
t('periodChanged: accuracy To the hour on Every 15 minutes → changed', D.periodChanged(rec('a', [], 60), { ...base, searchLoad: 'standard', accuracy: { a: 3600 } }) === true);
t('periodChanged: never deployed → false', D.periodChanged(null, { ...base, searchLoad: 'sixhourly' }) === false);

/* fleetPlan: deployed group, same sources, the refresh period switched to Every 6 hours */
{
  reqs.length = 0;
  const six = { ...base, searchLoad: 'sixhourly' };
  const plan = F.fleetPlan([target('prod', ['tcp:a'], rec('prod', ['tcp:a'], 60))], six, { alerts: false, enabled: true });
  t('building the plan sends no request', reqs.length === 0);
  const l = lane(plan, 'prod');
  const ids = l.steps.map((s) => s.id);
  t(`switched group is not "up to date" (got ${JSON.stringify(l.unchanged)})`, !l.unchanged && ids.length > 0);
  t(`switched group lane: hb-period, route, commit, deploy, record (got ${ids.join(',')})`, ids.join(',') === 'prod/hb-period,prod/route,prod/commit,prod/deploy,prod/record');
  const hb = l.steps.find((s) => s.id === 'prod/hb-period');
  t('hb-period is volatile (asked before)', hb.volatile === true);
  t('the commit waits for hb-period', l.steps.find((s) => s.id === 'prod/commit').needs.includes('prod/hb-period'));
  reqs.length = 0;
  for (const s of l.steps) await s.run();
  t(`running the lane writes PULSE_HB_PERIOD_S 3600 on prod (got ${JSON.stringify(hbWrites().map((w) => w.body?.value))})`,
    hbWrites().length === 1 && hbWrites()[0].body?.value === '3600' && /\/m\/prod\//.test(hbWrites()[0].u));
  t(`the record keeps hbPeriod 3600 (got ${JSON.stringify(kv['deployments/prod'])})`, kv['deployments/prod']?.hbPeriod === 3600);
  const again = F.fleetPlan([target('prod', ['tcp:a'], kv['deployments/prod'])], six, { alerts: false, enabled: true });
  t('once recorded, the group is up to date again', lane(again, 'prod').unchanged === 'up to date');
}

/* back to Every 15 minutes writes 60 */
{
  const plan = F.fleetPlan([target('prod', ['tcp:a'], rec('prod', ['tcp:a'], 3600))], { ...base, searchLoad: 'standard' }, { alerts: false, enabled: true });
  reqs.length = 0;
  const hb = plan.steps.find((s) => s.id === 'prod/hb-period');
  t('back to Every 15 minutes: the lane has hb-period', !!hb);
  if (hb) await hb.run();
  t(`back to Every 15 minutes writes 60 (got ${JSON.stringify(hbWrites().map((w) => w.body?.value))})`, hbWrites().at(-1)?.body?.value === '60');
}

/* sources changed and the period changed: one route lane that also writes the period */
{
  const plan = F.fleetPlan([target('prod', ['tcp:a', 'tcp:b'], rec('prod', ['tcp:a'], 60))], { ...base, searchLoad: 'hourly' }, { alerts: false, enabled: true });
  const ids = lane(plan, 'prod').steps.map((s) => s.id);
  t(`sources and period changed: hb-period then the route (got ${ids.join(',')})`, ids[0] === 'prod/hb-period' && ids.includes('prod/route'));
}

/* nothing changed: still up to date, and no hb-period on a route-only lane */
{
  const std = { ...base, searchLoad: 'standard' };
  const same = F.fleetPlan([target('prod', ['tcp:a'], rec('prod', ['tcp:a']))], std, { alerts: false, enabled: true });
  t('same period, same sources: up to date', lane(same, 'prod').unchanged === 'up to date');
  const moved = F.fleetPlan([target('prod', ['tcp:a', 'tcp:b'], rec('prod', ['tcp:a'], 60))], std, { alerts: false, enabled: true });
  t('same period, sources changed: route-only lane as before', lane(moved, 'prod').steps.map((s) => s.id).join(',') === 'prod/route,prod/commit,prod/deploy,prod/record');
  t('routePlan without hbPeriod is unchanged', D.routePlan('g', ['tcp:a'], std).map((s) => s.id).join(',') === 'route,commit,deploy,record');
}

/* periodPlan records the period it wrote, so Setup's next deploy does not see a change */
{
  kv['deployments/dmz'] = rec('dmz', [], 60);
  const p = D.periodPlan(['dmz'], { ...base, searchLoad: 'sixhourly' });
  const r = p.find((s) => s.id === 'record-period-dmz');
  t('periodPlan: record-period-<g> after the deploy', !!r && r.needs.includes('deploy-dmz') && r.needs.includes('hb-period-dmz'));
  if (r) await r.run();
  t(`periodPlan: deployments/dmz gets hbPeriod 3600 and keeps its fields (got ${JSON.stringify(kv['deployments/dmz'])})`,
    kv['deployments/dmz']?.hbPeriod === 3600 && kv['deployments/dmz']?.pack === V && kv['deployments/dmz']?.group === 'dmz');
  t('periodPlan: the recorded group is then up to date', D.periodChanged(kv['deployments/dmz'], { ...base, searchLoad: 'sixhourly' }) === false);
}

/* Alerts: the confirmed refresh-period switch deploys the heartbeat period with the searches */
{
  const alerts = readFileSync(join(root, 'src/pages/Alerts.tsx'), 'utf8');
  const body = alerts.slice(alerts.indexOf('const confirmLoad'), alerts.indexOf('const kinds'));
  t('Alerts confirmLoad runs switchSteps (periodPlan + the Search plan)', /runAll\(switchSteps\(switchGroups, next, prev/.test(body));
  t('Alerts confirmLoad no longer asks to "Deploy Search to start it"', !/Deploy Search to start it/.test(alerts));
  t('Alerts confirmLoad writes nothing in demo mode', /hostMode\(\) === 'demo'[^\n]*return;/.test(body) && body.indexOf("hostMode() === 'demo'") < body.indexOf('runAll('));
  t('Alerts: the deploy runs only from the confirm button', (alerts.match(/switchSteps\(/g) ?? []).length === 1);
}

if (fail) { console.log(`test-period-redeploy: ${fail} failed`); process.exit(1); }
console.log('test-period-redeploy: all passed');
