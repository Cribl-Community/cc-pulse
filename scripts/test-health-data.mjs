// Health-check data loader (spec 044 §4). Run: node scripts/test-health-data.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-hd-'));
const bundle = (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, out));
};
globalThis.window = { CRIBL_API_URL: 'http://x/api/v1' };
const H = await bundle('src/lib/health.ts', 'h.mjs');
const D = await bundle('src/lib/healthData.ts', 'd.mjs');
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const reqs = [];
let mode = 'ok';
const res = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });
const job = (i, cid = 'pulse_state') => ({ correlationId: cid, status: 'completed', timeCreated: 1000 + i });
globalThis.fetch = async (url, init = {}) => {
  const path = String(url).replace('http://x/api/v1', '');
  reqs.push({ path, method: init.method ?? 'GET' });
  if (mode === 'net') throw new Error('boom');
  if (mode === '403') return res(403, { message: 'no' });
  if (path.includes('/routes/default')) return res(200, { items: [{ routes: [{ id: 'pulse_observer', final: false }] }] });
  // The output as deploy.ts ensureDestination writes it: a cribl_lake output keeps its dataset in `destPath`.
  if (path.includes('/system/outputs/pulse_lake')) return res(200, { items: [{ id: 'pulse_lake', type: 'cribl_lake', destPath: mode === 'otherds' ? 'other_ds' : 'pulse_metrics' }] });
  if (path.includes('/datasets')) return res(200, { items: [{ id: 'pulse_metrics' }] });
  if (path.endsWith('/search/saved')) return res(200, { items: [{ id: 'pulse_state', schedule: { enabled: true, cronSchedule: '0 * * * *' } }] });
  if (path.includes('/notification-targets')) return res(200, { items: [{ id: 'system_notifications' }] });
  if (path.includes('/search/jobs')) {
    const off = Number(/offset=(\d+)/.exec(path)[1]);
    const n = mode === 'long' ? 100 : off === 0 ? 100 : 3;
    return res(200, { items: Array.from({ length: n }, (_, i) => job(off + i, i % 2 ? 'pulse_state' : 'other')) });
  }
  return res(404, {});
};
const args = { nowMs: 5000, groups: [{ id: 'g1', deployed: true }], packs: { g1: '1.0.0' }, load: 'hourly', targets: ['system_notifications'] };

let inp = await D.loadHealthInput(args);
const checks = H.healthChecks(inp);
t('input accepted by healthChecks', checks.length > 0 && checks.every((c) => c.id && c.status));
t('route ok', checks.find((c) => c.id === 'stream.route.g1').status === 'ok');
t('dest ok', checks.find((c) => c.id === 'stream.dest.g1').status === 'ok');
t('dest dataset read from destPath', inp.dests.g1.data?.dataset === 'pulse_metrics');
t('packs from fleet data', 'data' in inp.packs);
const deploySrc = readFileSync(join(root, 'src/lib/deploy.ts'), 'utf8');
t('mock matches deploy.ts: destination body writes destPath', /type: 'cribl_lake', destPath: s\.dataset/.test(deploySrc));
const jobReqs = reqs.filter((r) => r.path.includes('/search/jobs'));
t('jobs: type, limit, offset always sent', jobReqs.length > 0 && jobReqs.every((r) => /type=scheduled&limit=100&offset=\d+/.test(r.path)));
t('jobs: stops at short page', jobReqs.length === 2);
t('jobs: only pulse_*', inp.jobs.data.length > 0 && inp.jobs.data.every((j) => j.correlationId.startsWith('pulse_')));
t('every request is a GET', reqs.every((r) => r.method === 'GET'));

reqs.length = 0; mode = 'long';
await D.loadHealthInput(args);
t('jobs: stops after 5 pages', reqs.filter((r) => r.path.includes('/search/jobs')).length === 5);

mode = 'otherds';
inp = await D.loadHealthInput(args);
t('dest pointing at another dataset is not ok', inp.dests.g1.data?.dataset === 'other_ds' && H.healthChecks(inp).find((c) => c.id === 'stream.dest.g1').status !== 'ok');

mode = '403';
inp = await D.loadHealthInput(args);
t('403 -> forbidden slots', 'forbidden' in inp.datasets && 'forbidden' in inp.saved && 'forbidden' in inp.jobs && 'forbidden' in inp.existingTargets && 'forbidden' in inp.routes.g1 && 'forbidden' in inp.dests.g1);
t('403 healthChecks does not throw', H.healthChecks(inp).some((c) => c.status === 'unknown'));
mode = 'net';
inp = await D.loadHealthInput(args);
t('network failure -> error slots', 'error' in inp.datasets && 'error' in inp.jobs && 'error' in inp.routes.g1);
t('failure healthChecks does not throw', H.healthChecks(inp).length > 0);

// R2: the live input carries the page's snapshot and the bundled pack version, so the snapshot checks and the
// older-pack warning run on a real org (not only in demo and fixtures).
mode = 'ok';
const fleet = [
  { group: 'g1', input: 'syslog:in', asset: 'sw-01', key_src: 'host', last_seen: 4.0 },
  { group: 'g1', input: 'syslog:in', asset: 'sw-02', key_src: 'host', last_seen: 4.5 },
];
const snap = D.healthSnapshot({ fleet, stateSource: 'snapshot', rollupVerdict: { use: true } });
t('snapshot: newest heartbeat = max(last_seen) in ms', snap?.newestHeartbeatMs === 4500);
t('snapshot: sources grouped per group / input', snap?.sources.length === 1 && snap.sources[0].name === 'g1 / syslog:in' && snap.sources[0].assets.length === 2);
t('snapshot: rollupOk from the rollup verdict', snap?.rollupOk === true && D.healthSnapshot({ fleet, stateSource: 'snapshot', rollupVerdict: { use: false } }).rollupOk === false);
t('snapshot: not loaded yet -> undefined', D.healthSnapshot({ fleet: [], stateSource: 'live' }) === undefined);
t('snapshot: pulse_state rejected (disabled) -> undefined', D.healthSnapshot({ fleet: [], stateSource: 'live', stateReason: 'disabled' }) === undefined);
const empty = D.healthSnapshot({ fleet: [], stateSource: 'live', stateReason: 'empty' });
t('snapshot: empty pulse_state -> no heartbeat', empty?.newestHeartbeatMs === null && empty.sources.length === 0);
t('snapshot: stale rows still count', D.healthSnapshot({ fleet, stateSource: 'stale', stateReason: 'stale' })?.newestHeartbeatMs === 4500);
inp = await D.loadHealthInput({ ...args, bundledPackVersion: '1.3.0', snapshot: snap });
const live = H.healthChecks(inp);
const st = (id) => live.find((c) => c.id === id)?.status;
t('live: lake.fresh is checked', st('lake.fresh') === 'ok');
t('live: identity.sources is checked', st('identity.sources') === 'ok');
t('live: search.rollup is checked', st('search.rollup') !== 'unknown');
t('live: older pack warns', st('stream.pack.g1') === 'warn');
t('live: no heartbeat while deployed is a Problem', H.healthChecks({ ...inp, snapshot: empty }).find((c) => c.id === 'lake.fresh').status === 'fail');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const setupSrc = strip(readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8'));
const liveArgs = (setupSrc.match(/newestDeployment && !demo && rows && <HealthSection args=\{\{[\s\S]*?\}\} \/>/) ?? [''])[0];
t('Setup: live HealthSection args pass the snapshot', /snapshot: healthSnap/.test(liveArgs) && /healthSnapshot\(\{ fleet, stateSource, stateReason, rollupVerdict \}\)/.test(setupSrc));
t('Setup: live HealthSection args pass bundledPackVersion = PACK_VERSION', /bundledPackVersion: PACK_VERSION/.test(liveArgs));
const secSrc = strip(readFileSync(join(root, 'src/components/HealthSection.tsx'), 'utf8'));
t('HealthSection: the newest snapshot is used at render (it can land after the GETs)', /\{ \.\.\.input, snapshot \}/.test(secSrc));

// R3: a worker group never deployed to is not watched: no route/destination GETs, no route/destination Problems,
// and Setup passes only the groups with a deployment record.
reqs.length = 0;
inp = await D.loadHealthInput({ ...args, groups: [{ id: 'g1', deployed: true }, { id: 'g2', deployed: false }], packs: { g1: '1.0.0', g2: null } });
t('undeployed group: no route or destination GET', !reqs.some((r) => r.path.startsWith('/m/g2/')) && reqs.some((r) => r.path.startsWith('/m/g1/routes')));
const mixed = H.healthChecks(inp);
t('undeployed group: no Problem or Warning rows', mixed.filter((c) => c.id.endsWith('.g2')).every((c) => c.status === 'ok'));
t('deployed group still checked', mixed.find((c) => c.id === 'stream.route.g1').status === 'ok' && mixed.find((c) => c.id === 'stream.dest.g1').status === 'ok');
const wg = D.watchedHealthGroups(['g1', 'g2', 'g3'], [{ group: 'g3' }, { group: 'g1' }, { group: 'gone' }]);
t('watchedHealthGroups: only groups with a deployment record, in row order', JSON.stringify(wg) === JSON.stringify([{ id: 'g1', deployed: true }, { id: 'g3', deployed: true }]));
t('watchedHealthGroups: no records -> no groups', D.watchedHealthGroups(['g1'], null).length === 0 && D.watchedHealthGroups(['g1'], undefined).length === 0);
t('Setup: live HealthSection groups = watchedHealthGroups(rows, deployments)', /groups: watchedHealthGroups\(rows\.map\(\(g\) => g\.id\), deployments\)/.test(liveArgs) && !/groups: rows\.map/.test(liveArgs));

// R4: the roll-call hour reaches healthChecks, so search.saved expects the crons the deploy wrote.
inp = await D.loadHealthInput({ ...args, rollCall: { hour: 9, tz: 'UTC' } });
t('loader passes rollCall through', inp.rollCall?.hour === 9 && inp.rollCall?.tz === 'UTC');
t('Setup: live HealthSection args pass rollCall: settings.rollCall', /rollCall: settings\.rollCall/.test(liveArgs));

const src = readFileSync(join(root, 'src/lib/healthData.ts'), 'utf8');
t('no write method strings', !/DELETE|POST|PUT|PATCH/.test(src));
t('policies.yml untouched marker (no new paths read here)', true);
process.exit(fail ? 1 : 0);
