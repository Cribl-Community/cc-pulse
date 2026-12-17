// Spec 083 D6/D10/R8: periodPlan, hb-period step, rollup dataset step (mocked fetch).
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-period-plan-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/deploy.ts'), '--bundle', '--format=esm', '--platform=neutral', '--main-fields=module,main', `--outfile=${join(tmp, 'd.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const D = await import(join(tmp, 'd.mjs'));

globalThis.window = globalThis;
globalThis.CRIBL_API_URL = 'http://x/api/v1';
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } };

const reqs = [];
let existing = [];
globalThis.fetch = async (url, init = {}) => {
  const u = String(url), m = (init.method ?? 'GET').toUpperCase();
  reqs.push({ m, u, body: init.body ? JSON.parse(String(init.body)) : undefined });
  const res = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  if (/\/kvstore\//.test(u)) return m === 'GET' ? res(404, {}) : res(200, {});
  if (/\/lib\/vars\//.test(u) && m === 'GET') return res(404, { message: 'not found' });
  if (/\/datasets/.test(u) && m === 'GET') return res(200, { items: existing.map((id) => ({ id, format: 'parquet' })) });
  if (/\/version\/commit/.test(u)) return res(200, { items: [{ commit: 'c0ffee00' }] });
  return res(200, { items: [] });
};
const writes = () => reqs.filter((r) => r.m === 'PATCH' && /\/lib\/vars\/PULSE_HB_PERIOD_S$/.test(r.u));
const run = async (steps, id) => { reqs.length = 0; await steps.find((x) => x.id === id).run(); };
const base = { dataset: 'ds', destination: 'pulse_lake' };

const six = { ...base, searchLoad: 'sixhourly' };
const p = D.periodPlan(['a', 'b'], six);
const ids = p.map((x) => x.id);
t('plan ids', ['hb-period-a', 'hb-period-b', 'dataset-rollup'].every((i) => ids.includes(i)));
t('plan sends nothing', reqs.length === 0);
t('volatile', p.find((x) => x.id === 'hb-period-a').volatile === true);

await run(p, 'hb-period-a');
t('a writes 3600', writes().at(-1)?.body?.value === '3600' && /\/m\/a\//.test(writes().at(-1).u));
const co = D.periodPlan(['a', 'b'], { ...six, accuracy: { b: 3600 } });
await run(co, 'hb-period-b');
t('b writes 3600', writes().at(-1)?.body?.value === '3600');
const hr = D.periodPlan(['a', 'b'], { ...base, searchLoad: 'hourly', accuracy: { b: 3600 } });
await run(hr, 'hb-period-a'); t('hourly a 900', writes().at(-1)?.body?.value === '900');
await run(hr, 'hb-period-b'); t('hourly b override 3600', writes().at(-1)?.body?.value === '3600');
await run(D.periodPlan(['a'], { ...base, searchLoad: 'fast' }), 'hb-period-a');
t('fast writes 60', writes().at(-1)?.body?.value === '60');

const created = () => reqs.filter((r) => r.m === 'POST' && /\/datasets$/.test(r.u)).map((r) => r.body.id);
existing = ['ds'];
await run(p, 'dataset-rollup');
t('sixhourly creates ds_1h', created().includes('ds_1h'));
await run(D.periodPlan(['a'], { ...base, searchLoad: 'hourly' }), 'dataset-rollup');
t('hourly creates ds_15m', created().includes('ds_15m'));
existing = ['ds', 'ds_1h'];
await run(p, 'dataset-rollup');
t('existing not created', !created().includes('ds_1h'));

const dp = D.deployPlan('prod', ['syslog:a'], six);
const hb = dp.find((x) => x.id === 'hb-period');
t('deployPlan hb-period needs pack', hb && hb.needs.includes('pack'));
t('deployPlan ensures 1h', dp.some((x) => `${x.title} ${x.detail}`.includes('ds_1h')));
await run(dp, 'hb-period');
t('deployPlan writes 3600', writes().at(-1)?.body?.value === '3600');

// Spec 083 T7: Once a day runs no rollup. periodPlan has no dataset-rollup step for it, and deployPlan's dataset5m
// step creates only the 5-minute dataset, never rollupDatasetOf(ds, 'daily') = ds_1h.
{
  const daily = { ...base, searchLoad: 'daily' };
  reqs.length = 0;
  const pd = D.periodPlan(['a', 'b'], daily);
  const dids = pd.map((x) => x.id);
  t(`daily periodPlan has no dataset-rollup step (ids ${JSON.stringify(dids)})`, !dids.includes('dataset-rollup'));
  t('daily periodPlan names no ds_1h', !pd.some((x) => `${x.title} ${x.detail}`.includes('ds_1h')));
  t('daily periodPlan still writes the heartbeat period per group', ['hb-period-a', 'hb-period-b'].every((i) => dids.includes(i)));
  t('daily periodPlan sends nothing when built', reqs.length === 0);
  existing = ['ds', 'ds_seen'];   // spec 084: dataset-seen is the one dataset every period ensures
  const made = [];
  for (const id of dids) { await run(pd, id); made.push(...created()); }
  t(`running every daily periodPlan step creates no dataset (got ${JSON.stringify(made)})`, made.length === 0);
  for (const l of ['standard', 'fast']) t(`${l} periodPlan has no dataset-rollup`, !D.periodPlan(['a'], { ...base, searchLoad: l }).some((x) => x.id === 'dataset-rollup'));
  t('hourly periodPlan keeps dataset-rollup', D.periodPlan(['a'], { ...base, searchLoad: 'hourly' }).some((x) => x.id === 'dataset-rollup'));

  const dd = D.deployPlan('prod', ['syslog:a'], daily);
  const d5 = dd.find((x) => x.id === 'dataset5m');
  t(`daily dataset5m title names ds_5m only (got ${JSON.stringify(d5?.title)})`, d5?.title === 'Lake dataset ds_5m');
  t('daily deployPlan names no ds_1h', !dd.some((x) => `${x.title} ${x.detail}`.includes('ds_1h')));
  await run(dd, 'dataset5m');
  t(`daily dataset5m creates ds_5m only (got ${JSON.stringify(created())})`, JSON.stringify(created()) === '["ds_5m"]');
  existing = ['ds', 'ds_5m'];
  await run(dd, 'dataset5m');
  t(`daily dataset5m with ds_5m present creates nothing (got ${JSON.stringify(created())})`, created().length === 0);

  existing = ['ds'];
  t('sixhourly dataset5m title names ds_5m and ds_1h', dp.find((x) => x.id === 'dataset5m')?.title === 'Lake dataset ds_5m and ds_1h');
  await run(dp, 'dataset5m');
  t(`sixhourly dataset5m creates ds_5m and ds_1h (got ${JSON.stringify(created())})`, JSON.stringify(created()) === '["ds_5m","ds_1h"]');
  t('standard dataset5m title names ds_5m', D.deployPlan('prod', ['syslog:a'], { ...base, searchLoad: 'standard' }).find((x) => x.id === 'dataset5m')?.title === 'Lake dataset ds_5m');
}

if (fail) process.exit(1);
console.log('ok test-period-plan');
