// Spec 083 D13 / AC4 (review R3): the deploy saves periodSince, not the save of the new refresh period. Before the fix
// Alerts' confirmLoad and Setup's saveLoad set it when the setting was saved, alertsPlan copied it into the record, and
// nothing cleared it: a deploy a day later bounded the searches at the save time and showed no banner. Here alertsPlan
// and applySwitch run against a mocked fetch with a KV store, at chosen clocks (opts.nowS).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-since-deploy-'));
const bundle = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral',
  '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
bundle('src/lib/deploy.ts', 'd.mjs');
bundle('src/lib/periodSwitch.ts', 'p.mjs');
bundle('src/lib/plan.ts', 'r.mjs');
bundle('src/lib/settings.ts', 's.mjs');
const D = await import(join(tmp, 'd.mjs'));
const P = await import(join(tmp, 'p.mjs'));
const R = await import(join(tmp, 'r.mjs'));
const S = await import(join(tmp, 's.mjs'));

globalThis.window = globalThis;
globalThis.CRIBL_API_URL = 'http://x/api/v1';
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } };
const j = JSON.stringify;

const reqs = [];
let kv = {};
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
  if (/\/datasets/.test(u) && m === 'GET') return res(200, { items: ['ds', 'ds_5m', 'ds_15m', 'ds_1h'].map((id) => ({ id, format: 'parquet' })) });
  if (/\/version\/commit/.test(u)) return res(200, { items: [{ commit: 'c0ffee00' }] });
  return res(200, { items: [] });
};
const run = (steps) => R.runAll(steps, {}, () => undefined);
const queries = () => reqs.filter((r) => (r.m === 'POST' || r.m === 'PATCH' || r.m === 'PUT') && typeof r.body?.query === 'string').map((r) => r.body.query);
const bounded = (p) => { const q = queries(); return q.length > 0 && q.some((x) => x.includes(`| where _time >= ${p}\n`)); };
const anyBound = () => queries().some((x) => /\| where _time >= \d+/.test(x));

const T0 = 1797400000; // the save
const base = S.normalizeSettings({ dataset: 'ds', rollup: 'off', notify: { targets: [], email: '', routes: [] } });
const record = (load, o = {}) => ({ app: 'x', at: '2026-12-01T00:00:00Z', load, rollCall: null, dataset: 'ds', rollupMode: 'raw',
  settings: { ...base, searchLoad: load }, objects: [], enabled: true, ...o });

/* deploySince: periodSinceFor at the deploy's clock */
t('deploySince: a switch sets the deploy time', D.deploySince(record('fast'), { ...base, searchLoad: 'hourly' }, T0 + 0.7).periodSince === T0);
t('deploySince: a stale periodSince from a save is not kept on a first install', !('periodSince' in D.deploySince(null, { ...base, searchLoad: 'hourly', periodSince: 5 }, T0)));
t('deploySince: kept 26 h, then removed', D.deploySince(record('hourly', { periodSince: T0 }), { ...base, searchLoad: 'hourly' }, T0 + 93599).periodSince === T0
  && !('periodSince' in D.deploySince(record('hourly', { periodSince: T0 }), { ...base, searchLoad: 'hourly', periodSince: T0 }, T0 + 93600)));

/* 1. Saved at T0, deployed 30 h later: periodSince is the deploy's time, not the save's */
{
  kv = { 'deployments/search': record('fast'), 'settings/app': { ...base, searchLoad: 'fast' } };
  reqs.length = 0;
  const saved = { ...base, searchLoad: 'hourly' }; // what the save wrote: no periodSince
  const DEPLOY = T0 + 30 * 3600;
  const steps = D.alertsPlan(saved, true, undefined, [], {}, { nowS: DEPLOY });
  t(`building the Search plan sends no request (got ${reqs.length})`, reqs.length === 0);
  const r = await run(steps);
  const rec = kv['deployments/search'];
  t(`the record's periodSince is the deploy time (got ${rec?.periodSince}, failed ${j(r.failed)})`, rec?.periodSince === DEPLOY);
  t('the record\'s settings carry it too', rec?.settings?.periodSince === DEPLOY);
  t('the searches written are bounded at the deploy time', bounded(DEPLOY) && !bounded(T0));
  t(`the deploy copies periodSince into settings/app, which the banner reads (got ${kv['settings/app']?.periodSince})`, kv['settings/app']?.periodSince === DEPLOY);
  t('settings/app keeps the rest', kv['settings/app']?.searchLoad === 'fast' && kv['settings/app']?.dataset === 'ds');

  /* 2. A deploy 5 h later without a switch keeps it */
  reqs.length = 0;
  await run(D.alertsPlan({ ...saved, periodSince: DEPLOY }, true, undefined, [], {}, { nowS: DEPLOY + 5 * 3600 }));
  t('a later deploy within 26 h keeps periodSince', kv['deployments/search']?.periodSince === DEPLOY && bounded(DEPLOY));
  t('a deploy that keeps it writes settings/app no more', !reqs.some((x) => x.m === 'PUT' && /settings\/app$/.test(x.u)));

  /* 3. A deploy 27 h later clears it, in the record, the searches and the settings */
  reqs.length = 0;
  await run(D.alertsPlan({ ...saved, periodSince: DEPLOY }, true, undefined, [], {}, { nowS: DEPLOY + 27 * 3600 }));
  t(`after 26 h the deploy clears periodSince (record ${kv['deployments/search']?.periodSince}, settings ${kv['settings/app']?.periodSince})`,
    !('periodSince' in kv['deployments/search']) && !('periodSince' in kv['deployments/search'].settings) && !('periodSince' in kv['settings/app']));
  t('and the searches lose the _time bound', queries().length > 0 && !anyBound());
}

/* 4. A first install never switched: no periodSince, even with a stale one in the settings */
{
  kv = {};
  reqs.length = 0;
  await run(D.alertsPlan({ ...base, searchLoad: 'hourly', periodSince: T0 }, true, undefined, [], {}, { nowS: T0 + 60 }));
  t('first install: no periodSince in the record, no bound', !('periodSince' in (kv['deployments/search'] ?? { periodSince: 1 })) && queries().length > 0 && !anyBound());
}

/* 5. applySwitch: the save carries no new periodSince; the deploy sets it and the result reads it back */
{
  kv = { 'deployments/search': record('hourly'), 'settings/app': { ...base, searchLoad: 'hourly' } };
  reqs.length = 0;
  const NOW = T0 + 7200;
  const r = await P.applySwitch({ ...base, searchLoad: 'hourly', accuracy: { prod: 3600 } }, ['prod'], { nowS: NOW });
  const firstPut = reqs.find((x) => x.m === 'PUT' && /settings\/app$/.test(x.u));
  t(`applySwitch: the save has the accuracy and no periodSince (got ${j(firstPut?.body?.periodSince)})`, j(firstPut?.body?.accuracy) === j({ prod: 3600 }) && !('periodSince' in (firstPut?.body ?? {})));
  t(`applySwitch: the deploy saved periodSince = its time (record ${kv['deployments/search']?.periodSince})`, kv['deployments/search']?.periodSince === NOW && kv['settings/app']?.periodSince === NOW);
  t(`applySwitch returns the deployed periodSince (got ${r.settings.periodSince})`, r.settings.periodSince === NOW);
}

/* 6. withDeployedSince: the page takes the record's value */
{
  kv = { 'deployments/search': record('hourly', { periodSince: T0 }) };
  t('withDeployedSince takes the record\'s periodSince', (await P.withDeployedSince({ ...base, searchLoad: 'hourly' })).periodSince === T0);
  kv = { 'deployments/search': record('hourly') };
  t('withDeployedSince removes one the record no longer has', !('periodSince' in (await P.withDeployedSince({ ...base, periodSince: T0 }))));
}

/* source: the save sites do not compute periodSince */
const src = (p) => readFileSync(join(root, p), 'utf8');
const alerts = src('src/pages/Alerts.tsx'), setup = src('src/pages/Setup.tsx');
t('Alerts and Setup never compute periodSince at save time', !/settingsWithSince|withPeriodSince/.test(alerts) && !/settingsWithSince|withPeriodSince/.test(setup));

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('test-period-since-deploy: all passed');
