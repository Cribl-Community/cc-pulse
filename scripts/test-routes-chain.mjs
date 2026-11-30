// Spec 051 F3: routing searches follow chainStepS / routeWindowS and catch up on alert runs they have not routed yet. Run: node scripts/test-routes-chain.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rc-'));
const bundle = (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, out));
};
const D = await bundle('src/lib/deploy.ts', 'd.mjs');
const R = await bundle('src/lib/routes.ts', 'r.mjs');
const C = await bundle('src/lib/cadence.ts', 'c.mjs');
const K = await bundle('src/lib/kql.ts', 'k.mjs');

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const learning = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
const P1 = { id: 'r1', name: 'P1', when: { maxCriticality: 1 }, targets: ['pulse_pd'], severity: 'critical', final: true };
const mk = (load, routes = [P1]) => ({ dataset: 'pulse_metrics', destination: 'pulse_lake', rollup: 'off', searchLoad: load,
  notify: { targets: ['system_notifications'], email: '', routes }, learning, rollCall: { hour: 7, tz: 'Europe/Paris', allClear: false } });
const known = [{ id: 'pulse_pd', type: 'pager_duty' }, { id: 'system_notifications', type: 'bulletin_message' }];

const ANTI = (self) => `| join kind=leftanti (dataset="$vt_results" | where jobName == "${self}" | project incident_id, event, alerted_at) on incident_id, event, alerted_at`;
const OLDEST = '| eventstats mn = min(alerted_at) | where alerted_at == mn | project-away mn';

globalThis.window = { CRIBL_API_URL: 'http://x/api/v1' };
const fakeCribl = (store) => {
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url)).pathname.replace(/^\/api\/v1/, '');
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body) : undefined;
    const m = /^\/m\/default_search\/(search\/saved|notifications)(?:\/([^/]+))?$/.exec(u);
    if (!m) return { ok: false, status: 404, text: async () => '{}' };
    const col = store[m[1]];
    if (method === 'GET' && !m[2]) return { ok: true, status: 200, text: async () => JSON.stringify({ items: col }) };
    if (method === 'POST' && !m[2]) { col.push(body); return { ok: true, status: 200, text: async () => JSON.stringify({ items: [body] }) }; }
    if (method === 'PATCH' && m[2]) { const i = col.findIndex((x) => x.id === m[2]); col[i] = body; return { ok: true, status: 200, text: async () => JSON.stringify({ items: [body] }) }; }
    return { ok: false, status: 405, text: async () => '{}' };
  };
};

async function apply(load) {
  const store = { 'search/saved': [], notifications: [] };
  fakeCribl(store);
  const plan = D.alertsPlan(mk(load), true, undefined, known, {});
  for (const st of plan.filter((x) => x.id.startsWith('pulse_'))) await st.run();
  return store;
}

const depSrc = readFileSync(join(root, 'src/lib/deploy.ts'), 'utf8');
t("deploy.ts has no earliest: '-5m' literal", !/earliest: '-5m'/.test(depSrc));
t('deploy.ts uses routeWindowS and chainStepS for routing', /routeWindowS\(load\)/.test(depSrc) && /chainStepS\(load\)/.test(depSrc));

for (const [load, cron, earliest, keep] of [['hourly', '35 * * * *', '-90m', 3], ['fast', '12-59/15 * * * *', '-30m', 4]]) {
  const store = await apply(load);
  const saved = (id) => store['search/saved'].find((x) => x.id === id);
  for (const parent of ['pulse_alert_missing', 'pulse_alert_source_down']) {
    const rid = `pulse_route_r1_${parent === 'pulse_alert_missing' ? 'missing' : 'source_down'}`;
    const rs = saved(rid);
    t(`${load} ${parent} route search cron ${cron}`, rs?.schedule?.cronSchedule === cron);
    t(`${load} ${parent} route search earliest ${earliest}`, rs?.earliest === earliest);
    t(`${load} ${parent} route search keepLastN ${keep}`, rs?.schedule?.keepLastN === keep);
    t(`${load} ${parent} route query drops the rows it already returned`, (rs?.query ?? '').includes(ANTI(rid)));
    t(`${load} ${parent} route query has no latest-run clause`, !(rs?.query ?? '').includes('max(alerted_at)'));
    t(`${load} ${parent} slot-0 route search keeps the oldest pending run (it sends resultSet[0])`, (rs?.query ?? '').replace(/\n\| project [^\n|]+$/, '').endsWith(`${ANTI(rid)}\n${OLDEST}`));
    t(`${load} ${parent} slot-0 route search ends on its template columns, then the catch-up columns (spec 057)`, /\n\| project [^\n|]*\bincident_id, event, alerted_at$/.test(rs?.query ?? ''));
    const slot = saved(`${rid}_s2`);
    t(`${load} ${parent} slot search exists`, !!slot);
    if (slot) {
      const q = slot.query;
      t(`${load} ${parent} slot search drops its own past rows, then keeps the oldest pending run`,
        q.includes(`${ANTI(`${rid}_s2`)}\n${OLDEST}`) && q.indexOf('slot == 2') < q.indexOf('leftanti'));
      t(`${load} ${parent} slot search earliest ${earliest}`, slot.earliest === earliest);
      t(`${load} ${parent} slot search keepLastN ${keep}`, slot.schedule?.keepLastN === keep);
    }
  }
  const def = saved('pulse_route_default_missing');
  t(`${load} default route search cron ${cron}`, def?.schedule?.cronSchedule === cron);
  t(`${load} default route search earliest ${earliest}`, def?.earliest === earliest);
  t(`${load} default route query drops the rows it already returned`, (def?.query ?? '').includes(ANTI('pulse_route_default_missing')));
  const dig = saved('pulse_route_r1_digest');
  const digLine = dig?.query?.split('\n')[0] ?? '';
  t(`${load} digest route has no alerted_at clause`, !(dig?.query ?? '').includes('alerted_at'));
}

const stdStore = await apply('standard');
const saved0 = (id) => stdStore['search/saved'].find((x) => x.id === id);
t('standard route earliest -5m', saved0('pulse_route_r1_missing')?.earliest === '-5m');
t('standard route cron 1-59/5', saved0('pulse_route_r1_missing')?.schedule?.cronSchedule === '1-59/5 * * * *');
t('standard digest route cron 9 * * * *', saved0('pulse_route_r1_digest')?.schedule?.cronSchedule === '9 * * * *');
const stdLine = saved0('pulse_route_r1_missing')?.query?.split('\n')[0] ?? '';
t('standard route query has no catch-up clause', !stdLine.includes('alerted_at') && !(saved0('pulse_route_r1_missing')?.query ?? '').includes('leftanti'));
t('standard slot search has no catch-up clause', !/leftanti|alerted_at/.test(saved0('pulse_route_r1_missing_s2')?.query ?? ''));
t('standard route keepLastN 2', saved0('pulse_route_r1_missing')?.schedule?.keepLastN === 2 && saved0('pulse_route_r1_missing_s2')?.schedule?.keepLastN === 2);

const p1 = { id: 'r1', name: 'P1', when: { maxCriticality: 1 }, targets: ['a'], final: true };
const net = { id: 'r2', name: 'net', when: { team: 'network' }, targets: ['b'], final: false };
const qStd = R.routeSearchQuery('pulse_alert_missing', net, [p1, net]);
const qHr = R.routeSearchQuery('pulse_alert_missing', net, [p1, net], R.DEFAULT_EVENTS, 'hourly');
t('routeSearchQuery standard unchanged without load arg', qStd === R.routeSearchQuery('pulse_alert_missing', net, [p1, net], R.DEFAULT_EVENTS));
t('routeSearchQuery (grouped, re-summarised) sends every pending run: no oldest cut', !qHr.includes(OLDEST));
t('routeSearchQuery hourly: condition, then the catch-up, then the run summary', qHr.includes(`jobName == "pulse_alert_missing" | where `) && qHr.indexOf('where (') < qHr.indexOf(ANTI('pulse_route_r2_missing')) && qHr.indexOf(ANTI('pulse_route_r2_missing')) < qHr.indexOf('project-away n_alerts'));

const cadHr = C.cadenceOf('hourly');
t('hourly alert parent cron is 25', cadHr.crons.pulse_alert_missing === '25 * * * *');
t('shiftCron hourly routes at +10 min', R.shiftCron(cadHr.crons.pulse_alert_missing, C.chainStepS('hourly') / 60) === '35 * * * *');
t('freshS hourly is 1800 s', C.freshS('hourly') === 1800);
t('routeWindowS: standard 300, fast 1800, hourly 5400', C.routeWindowS('standard') === 300 && C.routeWindowS('fast') === 1800 && C.routeWindowS('hourly') === 5400);

// The review's case (2026-11-27): the route search runs before its alert run finishes. Model every combination of
// dispatch delays up to freshS (per minute) for the alert run (a), the route run that missed it (r1) and the next one
// (r2). The missed run must sit inside the next route run's window, and every own run in that window must still be
// kept (keepLastN), or the catch-up would resend what an evicted run returned.
for (const load of ['fast', 'hourly']) {
  const P = C.cadenceOf(load).everyS, step = C.chainStepS(load), W = C.routeWindowS(load), F = C.freshS(load), keep = C.routeKeepLastN(load);
  let lost = 0, evicted = 0;
  for (let a = 0; a <= F; a += 60) for (let r1 = 0; r1 <= F; r1 += 60) for (let r2 = 0; r2 <= F; r2 += 60) {
    const alertDone = a, route1 = step + r1, route2 = step + P + r2; // seconds after the alert cron
    if (alertDone <= route1) continue; // route 1 saw it: no catch-up needed
    if (route2 - alertDone > W) lost++;
  }
  // Own runs inside [now - W, now]: run k started at -k·P + d_k (d_k ≤ F), now ≥ run 0 (d_0 = 0 is the worst case).
  const inWindow = [...Array(10).keys()].filter((k) => -k * P + F >= -W).length;
  if (inWindow > keep) evicted++;
  t(`${load}: an alert run that finishes after its route run is caught up by the next one (delays ≤ ${F / 60} min)`, lost === 0);
  t(`${load}: keepLastN ${keep} holds every own route run inside the ${W / 60}-min window`, evicted === 0);
}

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all passed');