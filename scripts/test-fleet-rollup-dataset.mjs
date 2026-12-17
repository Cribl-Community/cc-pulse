// Spec 083 review fix: Setup creates the period's rollup dataset. A refresh-period switch on a group that is already
// deployed takes the route-only lane (routePlan), which has no Lake step; before the fix, pulse_rollup then exported
// to a <ds>_15m / <ds>_1h that nobody created. fleetPlan is checked with a mocked fetch.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-fleet-rollup-ds-'));
const bundle = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral',
  '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
bundle('src/lib/fleetPlan.ts', 'f.mjs');
bundle('src/lib/deploy.ts', 'd.mjs');
const F = await import(join(tmp, 'f.mjs'));
bundle('src/lib/settings.ts', 's.mjs');
const D = await import(join(tmp, 'd.mjs'));
const S = await import(join(tmp, 's.mjs'));

globalThis.window = globalThis;
globalThis.CRIBL_API_URL = 'http://x/api/v1';
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } };

const reqs = [];
globalThis.fetch = async (url, init = {}) => {
  const u = String(url), m = (init.method ?? 'GET').toUpperCase();
  reqs.push({ m, u, body: init.body ? JSON.parse(String(init.body)) : undefined });
  const res = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  if (/\/kvstore\//.test(u)) return m === 'PUT' ? res(200, {}) : res(404, {});
  return res(200, { items: [] });
};
const created = () => reqs.filter((r) => r.m === 'POST' && /\/products\/lake\/lakes\/default\/datasets$/.test(r.u)).map((r) => r.body?.id);

const DS = 'pulse_metrics';
const V = D.PACK_VERSION;
const base = { ...S.DEFAULT_SETTINGS, dataset: DS, destination: 'pulse_lake' };
const rec = (hbPeriod) => ({ group: 'prod', inputs: ['tcp:a'], filter: '', at: '2026-12-01T00:00:00Z', pack: V, dataset: DS, destination: 'pulse_lake', hbPeriod });
const target = (prev, inputs = ['tcp:a']) => ({ group: 'prod', mode: 'selected', inputs, prev, installed: V });
const names = (st) => `${st.title} ${st.detail}`;
const ensures = (plan, name) => plan.steps.findIndex((s) => s.id.startsWith('shared/') && names(s).includes(name));
const searchAt = (plan) => plan.steps.findIndex((s) => s.id.startsWith('search/'));

/* the acceptance test: deployed group, Every 5 minutes (60 s) -> Every hour, with the Search plan */
{
  const hourly = { ...base, searchLoad: 'hourly' };
  t('fast -> hourly: the group really is on the route-only lane', D.routeOnly(rec(60), V, hourly, DS, 'pulse_lake') === true && D.periodChanged(rec(60), hourly) === true);
  reqs.length = 0;
  const plan = F.fleetPlan([target(rec(60))], hourly, { alerts: true, enabled: true });
  t('building the plan sends no request', reqs.length === 0);
  const at = ensures(plan, `${DS}_15m`), s = searchAt(plan);
  t(`fast -> hourly with Search: a dataset step for ${DS}_15m (got ${plan.steps.map((x) => x.id).join(',')})`, at >= 0);
  t(`fast -> hourly with Search: it comes before the Search plan (dataset at ${at}, search at ${s})`, s > 0 && at >= 0 && at < s);
  reqs.length = 0;
  if (at >= 0) await plan.steps[at].run();
  t(`running it creates ${DS}_15m (got ${JSON.stringify(created())})`, created().includes(`${DS}_15m`));
}

/* the route-only lane alone (Stream scope, no Search plan): the bug — nothing created the rollup dataset */
{
  const hourly = { ...base, searchLoad: 'hourly' };
  const plan = F.fleetPlan([target(rec(60))], hourly, { alerts: false, enabled: true });
  const shared = plan.lanes.find((l) => l.id === 'shared');
  t(`fast -> hourly, Stream only: shared lane has dataset-rollup (got ${shared.steps.map((x) => x.id).join(',')})`,
    shared.steps.map((x) => x.id).join(',') === 'shared/dataset-rollup,shared/dataset-seen' && names(shared.steps[0]).includes(`${DS}_15m`));
  t('the group lane is unchanged: hb-period, route, commit, deploy, record',
    plan.lanes.find((l) => l.id === 'prod').steps.map((x) => x.id).join(',') === 'prod/hb-period,prod/route,prod/commit,prod/deploy,prod/record');
  t('the step is the same ensure-if-missing step periodPlan uses',
    JSON.stringify(D.periodPlan([], hourly).map((x) => [x.id, x.title, x.detail])) === JSON.stringify(shared.steps.map((x) => [x.id.replace('shared/', ''), x.title, x.detail])));
  reqs.length = 0;
  await shared.steps[0].run();
  t(`Stream only: running it creates ${DS}_15m (got ${JSON.stringify(created())})`, created().includes(`${DS}_15m`));
}

/* Every 6 hours: the _1h dataset; a source change on a rollup period still ensures it (not known to exist) */
{
  const six = { ...base, searchLoad: 'sixhourly' };
  for (const alerts of [true, false]) {
    const plan = F.fleetPlan([target(rec(60))], six, { alerts, enabled: true });
    const at = ensures(plan, `${DS}_1h`), s = searchAt(plan);
    t(`fast -> six-hourly (alerts ${alerts}): a dataset step for ${DS}_1h before Search`, at >= 0 && (!alerts || at < s));
  }
  const moved = F.fleetPlan([target(rec(3600), ['tcp:a', 'tcp:b'])], six, { alerts: false, enabled: true });
  t('six-hourly, sources changed only: the rollup dataset is ensured too', ensures(moved, `${DS}_1h`) >= 0);
}

/* no step: Once a day (no rollup), Every 5/15 minutes, and a group that is up to date */
{
  const daily = F.fleetPlan([target(rec(60))], { ...base, searchLoad: 'daily' }, { alerts: false, enabled: true });
  t(`Once a day: no rollup-dataset step (got ${daily.lanes[0].steps.map((x) => x.id).join(',')})`, daily.lanes[0].steps.every((x) => x.id === 'shared/dataset-seen') && !daily.steps.some((x) => /dataset-rollup/.test(x.id)));
  const std = F.fleetPlan([target(rec(3600))], { ...base, searchLoad: 'standard' }, { alerts: false, enabled: true });
  t('back to Every 15 minutes: no rollup-dataset step', std.lanes[0].steps.every((x) => x.id === 'shared/dataset-seen'));
  const same = F.fleetPlan([target(rec(900))], { ...base, searchLoad: 'hourly' }, { alerts: false, enabled: true });
  t(`up to date on Every hour: nothing to run (got ${same.steps.map((x) => x.id).join(',')})`, same.steps.length === 0);
}

if (fail) { console.log(`test-fleet-rollup-dataset: ${fail} failed`); process.exit(1); }
console.log('test-fleet-rollup-dataset: all passed');
