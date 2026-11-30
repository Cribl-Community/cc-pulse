// Spec 043 D4 / §6: make before break on a load switch, the rollup backfill as its own skippable step, Keep mine, and
// the stale-input guards of every reader. Run: node scripts/test-load-switch.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-ls-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const load = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
};
const D = await load('src/lib/deploy.ts', 'deploy');
const K = await load('src/lib/kql.ts', 'kql');
const P = await load('src/lib/plan.ts', 'plan');
const F = await load('src/lib/fleetRun.ts', 'fleetRun');

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const TITLE = 'Prime the rollup (last hour, one-off)';
const SKIP = 'the rollup fills itself; alerts start once it is 24 h old';
const base = { dataset: 'pulse_metrics', destination: 'pulse_lake', rollup: 'auto', notify: { targets: ['system_notifications'], email: 'a@b.c' },
  learning: { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 },
  rollCall: { hour: 7, tz: 'UTC', allClear: false } };
const loads = { standard: { ...base, searchLoad: 'standard' }, fast: { ...base, searchLoad: 'fast' }, daily: { ...base, searchLoad: 'daily' }, hourly: { ...base, searchLoad: 'hourly' } };
const nowS = Math.floor(Date.now() / 1000);
// The searches each load has on (what an org on that load holds), for the context of a switch from it.
const onIn = (ld) => K.savedSearches(loads[ld]).filter((d) => d.enabled !== false).map((d) => d.id);

const isOff = (x) => /^Disable /.test(x.title);
const isWrite = (x) => /^(Saved search|Route) /.test(x.title);

/* 1 · make before break, every pair */
for (const from of Object.keys(loads)) for (const to of Object.keys(loads)) {
  if (from === to) continue;
  globalThis.window = { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '' };
  const p = D.alertsPlan(loads[to], true, { nowS, existing: onIn(from) }, [], {});
  const lastWrite = Math.max(...p.map((x, i) => (isWrite(x) ? i : -1)));
  const firstOff = p.findIndex(isOff);
  t(`${from} → ${to}: the plan has writes and Disable steps`, lastWrite >= 0 && firstOff >= 0);
  t(`${from} → ${to}: no Disable of the old load before a write of the new one (last write ${lastWrite}, first Disable ${firstOff})`, lastWrite < firstOff);
  const offs = p.filter((x) => / if installed /.test(x.title)).map((x) => x.id);
  if (to === 'daily') t(`${from} → daily: the 5-minute searches go off after pulse_roll_call is written`,
    offs.includes('pulse_state') && p.findIndex((x) => x.id === 'pulse_roll_call') < p.findIndex((x) => x.id === 'pulse_state'));
  else t(`${from} → ${to}: pulse_roll_call goes off after pulse_state, the ledgers, alerts and digest`,
    ['pulse_state', 'pulse_ledger_asset', 'pulse_alert_missing', 'pulse_source_digest'].every((id) => p.findIndex((x) => x.id === id) >= 0 && p.findIndex((x) => x.id === id) < p.findIndex((x) => x.id === 'pulse_roll_call')));
}

/* 2 · the backfill step */
for (const to of ['standard', 'hourly']) {
  const p = D.alertsPlan(loads[to], true, { nowS, existing: onIn('daily') }, [], {});
  const bf = p.findIndex((x) => x.id === 'rollup_backfill');
  const lastWrite = Math.max(...p.map((x, i) => (isWrite(x) ? i : -1)));
  t(`${to}: rollup_backfill is a step, after every schedule write (at ${bf}, last write ${lastWrite})`, bf > lastWrite);
  t(`${to}: backfill title`, p[bf]?.title === TITLE);
  t(`${to}: backfill is skippable with the spec text`, p[bf]?.skippable === SKIP);
  t(`${to}: rollup_check comes after the backfill`, p.findIndex((x) => x.id === 'rollup_check') > bf);
}
t('daily: no backfill', !D.alertsPlan(loads.daily, true, { nowS }, [], {}).some((x) => x.id === 'rollup_backfill'));

/* 3 · through plan.ts: a failed, a skipped (running) and a skipped (pending) backfill do not fail the switch */
const stub = (jobs) => {
  const calls = [];
  globalThis.window = { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '' };
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace(/^.*\/api\/v1/, '');
    const method = (init.method ?? 'GET').toUpperCase();
    calls.push(`${method} ${path}`);
    const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
    if (/\/search\/jobs/.test(path)) return jobs(path, method);
    if (path.startsWith('/kvstore/')) return method === 'GET' ? new Response('nf', { status: 404 }) : new Response('', { status: 200 });
    if (path.includes('?filename=')) return json({ filename: 'f.tmp' });
    if (/\/search\/saved$/.test(path) && method === 'GET') return json({ items: [{ id: 'pulse_roll_call', query: 'q', schedule: { enabled: true, cronSchedule: '0 7 * * *' } }] });
    return json({ items: [] });
  };
  return calls;
};
const ctx = { nowS, existing: onIn('daily') };
const plan = () => D.alertsPlan(loads.standard, true, ctx, [], {});
const after = ['pulse_roll_call', 'stop_test', 'manifest'];
{
  // The backfill search itself fails (not only the context read): every /search/jobs call answers 500.
  stub(async () => new Response('boom', { status: 500 }));
  const steps = plan();
  const r = await P.runSteps(steps, 0, {}, () => {});
  t('failed backfill: the plan reaches the end', r.failedAt === -1);
  t('failed backfill: reported done, "backfill failed" with the skip text', r.state.rollup_backfill?.s === 'done' && /^backfill failed/.test(r.state.rollup_backfill.msg) && r.state.rollup_backfill.msg.includes(SKIP));
  t('failed backfill: the Disable step, stop_test and manifest still run', after.every((id) => r.state[id]?.s === 'done'));
}
{
  // Inside runSearch: the context read works (empty rollup), the backfill job itself throws.
  let n = 0;
  stub(async (path, method) => {
    if (method === 'POST' && /\/search\/jobs$/.test(path)) { n++; if (n > 1) throw new Error('search down'); return new Response(JSON.stringify({ items: [{ id: 'j1' }] }), { status: 200 }); }
    if (/status$/.test(path)) return new Response(JSON.stringify({ items: [{ status: 'completed' }] }), { status: 200 });
    return new Response('', { status: 200 });
  });
  const r = await P.runSteps(plan(), 0, {}, () => {});
  t('backfill throwing in runSearch: done with "backfill failed", plan done', r.failedAt === -1 && /^backfill failed/.test(r.state.rollup_backfill?.msg ?? '') && after.every((id) => r.state[id]?.s === 'done'));
}
{
  // A skippable step that throws (no catch of its own) is optional: skipped, the plan carries on.
  const steps = [{ id: 'a', title: 'A', detail: '', run: async () => 'a' },
    { id: 'b', title: 'B', detail: '', skippable: SKIP, run: async () => { throw new Error('x'); } },
    { id: 'c', title: 'C', detail: '', needs: ['b'], run: async () => 'c' }];
  const r = await P.runSteps(steps, 0, {}, () => {});
  t('a throwing skippable step does not fail the plan and blocks nothing', r.failedAt === -1 && r.state.b.s === 'skipped' && r.state.b.optional === true && r.state.c.s === 'done');
  const ra = await P.runAll(steps, {}, () => {});
  t('runAll: same, nothing failed', ra.failed.length === 0 && ra.state.c.s === 'done');
}
{
  // Skip while the backfill runs: the jobs never answer, the user clicks Skip.
  // The jobs the backfill starts never answer; once skipped, later reads (rollup_check) get an empty answer.
  let skipped = false;
  stub(async () => (skipped ? new Response('', { status: 200 }) : new Promise(() => {})));
  const steps = plan();
  const skips = P.makeSkips();
  const r = await P.runSteps(steps, 0, {}, (st) => { if (st.rollup_backfill?.s === 'running' && !skipped) { skipped = true; skips.request('rollup_backfill'); } }, skips);
  t('skip while running: the plan reports done', r.failedAt === -1);
  t('skip while running: backfill skipped, optional, with the skip text', r.state.rollup_backfill?.s === 'skipped' && r.state.rollup_backfill.optional === true && r.state.rollup_backfill.msg.includes(SKIP));
  t('skip while running: the remaining steps still run', [...after, 'rollup_check'].every((id) => r.state[id]?.s !== undefined) && after.every((id) => r.state[id].s === 'done'));
  t('skip while running: nothing needs attention', !steps.some((st) => P.needsAttention(r.state[st.id])));
}
{
  // Skip before the backfill starts: it never runs.
  const calls = stub(async () => new Response('', { status: 200 }));
  const skips = P.makeSkips();
  skips.request('rollup_backfill');
  const r = await P.runSteps(plan(), 0, {}, () => {}, skips);
  t('skip while pending: the backfill does not run, the plan is done', r.failedAt === -1 && r.state.rollup_backfill?.s === 'skipped' && r.state.rollup_backfill.optional === true
    && !calls.some((c) => /search\/jobs/.test(c) && /rollup/.test(c)) && after.every((id) => r.state[id]?.s === 'done'));
}
{
  // The fleet run (Setup's Deploy everything, runAll): Skip on the running backfill; the run ends with nothing to retry.
  let skipped = false;
  stub(async () => (skipped ? new Response('', { status: 200 }) : new Promise(() => {})));
  const steps = plan().map((st) => ({ ...st, id: `search/${st.id}`, needs: undefined }));
  const lanes = [{ id: 'search', title: 'Cribl Search', steps }];
  const skips = P.makeSkips();
  const r = await P.runAll(steps, {}, (st) => { if (st['search/rollup_backfill']?.s === 'running' && !skipped) { skipped = true; skips.request('search/rollup_backfill'); } }, skips);
  t('fleet: Skip on the running backfill, nothing failed, later steps done', r.failed.length === 0 && r.state['search/rollup_backfill']?.optional === true
    && ['search/pulse_roll_call', 'search/stop_test', 'search/manifest'].every((id) => r.state[id]?.s === 'done'));
  t('fleet: the run ends with nothing to retry', F.runEnded(lanes, steps, r.state) && F.laneViews(lanes, steps, r.state)[0].retry === false);
}
{
  // The runners offer the Skip with the step's text (PlanRunner for AskBar / Deploy, FleetRunner for Setup).
  const pr = readFileSync(join(root, 'src/components/PlanRunner.tsx'), 'utf8');
  const fr = readFileSync(join(root, 'src/components/FleetRunner.tsx'), 'utf8');
  t('PlanRunner: Skip on a skippable step, its text, a skipped one is not a cause to fix', /st\.skippable/.test(pr) && /skips\.request\(st\.id\)/.test(pr) && /needsAttention/.test(pr));
  t('FleetRunner: Skip on a skippable step with its text', /st\.skippable/.test(fr) && /skips\.request\(st\.id\)/.test(fr) && /runAll\(steps, \{\}, publish, sk\)/.test(fr));
}

/* 4 · Keep mine */
{
  globalThis.window = { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '' };
  const full = D.alertsPlan(loads.standard, true, ctx, [], {}).map((x) => x.id);
  const kept = D.alertsPlan(loads.standard, true, ctx, [], {}, { keep: ['pulse_state'] });
  const ids = kept.map((x) => x.id);
  t('keep: pulse_state is in the full plan', full.includes('pulse_state'));
  t('keep: alertsPlan(…, { keep: [\'pulse_state\'] }) omits exactly that step', JSON.stringify(ids) === JSON.stringify(full.filter((x) => x !== 'pulse_state')));
  t('keep: no step needs the kept one', !kept.some((x) => (x.needs ?? []).includes('pulse_state')));
  const k2 = D.alertsPlan(loads.standard, true, ctx, [], {}, { keep: ['pulse_source_digest'] }).map((x) => x.id);
  t('keep: another id', JSON.stringify(k2) === JSON.stringify(full.filter((x) => x !== 'pulse_source_digest')));
  t('keep: empty keep changes nothing', JSON.stringify(D.alertsPlan(loads.standard, true, ctx, [], {}, { keep: [] }).map((x) => x.id)) === JSON.stringify(full));
}

/* 5 · every reader keeps its stale-input guard (freshS per load) */
const FRESH = { standard: 300, fast: 900, hourly: 1800 };
const guard = (job, fresh) => new RegExp(`jobName == "${job}" \\| where computed_at >= now\\(\\) - ${fresh}`);
for (const [ld, fresh] of Object.entries(FRESH)) {
  const qs = K.savedSearches(loads[ld]).filter((d) => d.enabled !== false);
  const q = (id) => qs.find((d) => d.id === id)?.query ?? '';
  const g = (job) => guard(job, fresh);
  for (const [id, kind] of [['pulse_alert_missing', 'asset'], ['pulse_alert_source_down', 'source']]) {
    t(`${ld}: ${id} reads only a ledger run from the last ${fresh} s`, g(`pulse_ledger_${kind}`).test(q(id)));
    t(`${ld}: ${id} guard sits before the latest-run join (no eventstats, spec 056)`, new RegExp(`jobName == "pulse_ledger_${kind}" \\| where computed_at >= now\\(\\) - ${fresh} \\| extend one = 1`).test(q(id)));
  }
  for (const id of ['pulse_ledger_asset', 'pulse_ledger_source', 'pulse_source_digest']) t(`${ld}: ${id} guards pulse_state`, g('pulse_state').test(q(id)));
  for (const kind of ['asset', 'source']) t(`${ld}: pulse_ledger_${kind} reads its own previous run unguarded`,
    new RegExp(`jobName == "pulse_ledger_${kind}" \\| eventstats mx = max\\(computed_at\\)`).test(q(`pulse_ledger_${kind}`)) && !g(`pulse_ledger_${kind}`).test(q(`pulse_ledger_${kind}`)));
  const readers = qs.filter((d) => /^pulse_(ledger_|alert_|source_digest)/.test(d.id));
  t(`${ld}: every reader is guarded (${readers.map((d) => d.id).join(', ')})`, readers.length >= 4 && readers.every((d) =>
    g(/^pulse_alert_/.test(d.id) ? `pulse_ledger_${d.id === 'pulse_alert_missing' ? 'asset' : 'source'}` : 'pulse_state').test(d.query)));
}

console.log(fail ? `${fail} failing` : 'all ok');
process.exit(fail ? 1 : 0);
