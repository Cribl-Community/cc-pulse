// Spec 044 §4: healthChecks(). Run: node scripts/test-health.mjs
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-health-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/health.ts'), '--bundle', '--format=esm', `--outfile=${join(tmp, 'h.mjs')}`], { stdio: 'pipe' });
const H = await import(join(tmp, 'h.mjs'));

let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };
const now = Date.parse('2026-11-25T10:00:00Z');
const ago = (m) => now - m * 60000;
const data = (d) => ({ data: d });
const good = {
  nowMs: now, groups: [{ id: 'g1', deployed: true }], bundledPackVersion: '1.4.0',
  packs: data({ g1: '1.4.0' }),
  routes: { g1: data([{ id: 'pulse_observer', final: false }, { id: 'default' }]) },
  dests: { g1: data({ dataset: 'pulse_metrics' }) },
  inputs: { g1: data([{ id: 'in', type: 'http' }]) },
  datasets: data(['pulse_metrics', 'pulse_metrics_5m']), rollupMode: true,
  snapshot: { newestHeartbeatMs: ago(2), rollupOk: true, sources: [{ name: 's1', assets: [{ asset: 'fw-1', key_src: 'host' }, { asset: 'fw-2', key_src: 'host' }] }] },
  load: 'hourly',
  saved: data([]), jobs: data([{ correlationId: 'pulse_state', status: 'completed', timeCreated: ago(30) }]),
  targets: ['pulse_slack'], routeTargets: [], existingTargets: data(['pulse_slack']),
};
// saved searches matching hourly crons
good.saved = data([
  ['pulse_rollup', '3 * * * *'], ['pulse_state', '5 * * * *'], ['pulse_ledger_asset', '15 * * * *'], ['pulse_ledger_source', '15 * * * *'],
  ['pulse_alert_missing', '25 * * * *'], ['pulse_alert_source_down', '25 * * * *'], ['pulse_source_digest', '15 6 * * *'],
].map(([id, cron]) => ({ id, enabled: true, cron })));
const get = (input, id) => H.healthChecks(input).find((c) => c.id === id || c.id.startsWith(id + '.'));
const st = (input, id) => get(input, id)?.status;
const w = (o) => ({ ...good, ...o });

// all ok baseline, every id present
const base = H.healthChecks(good);
const ids = ['stream.pack', 'stream.route', 'stream.dest', 'lake.dataset', 'lake.fresh', 'search.saved', 'search.state', 'search.rollup', 'alerts.channel', 'alerts.targets', 'identity.sources'];
ok(ids.every((i) => base.some((c) => c.id === i || c.id.startsWith(i + '.'))), 'all 11 ids present');
ok(base.every((c) => c.status === 'ok'), `baseline all ok (${base.filter((c) => c.status !== 'ok').map((c) => c.id + ':' + c.detail)})`);
const order = ['stream', 'lake', 'search', 'alerts', 'identity'];
const lanes = base.map((c) => order.indexOf(c.lane));
ok(lanes.every((l, i) => i === 0 || l >= lanes[i - 1]), 'lane order');

// stream.pack
ok(st(w({ packs: data({ g1: '1.2.0' }) }), 'stream.pack') === 'warn', 'pack older → warn');
ok(st(w({ packs: data({ g1: null }) }), 'stream.pack') === 'fail', 'pack missing on deployed → fail');
// stream.route
ok(st(w({ routes: { g1: data([{ id: 'x' }, { id: 'pulse_observer', final: false }]) } }), 'stream.route') === 'warn', 'route not first → warn');
ok(st(w({ routes: { g1: data([{ id: 'pulse_observer', final: false, disabled: true }]) } }), 'stream.route') === 'fail', 'route disabled → fail');
ok(st(w({ routes: { g1: data([{ id: 'x' }]) } }), 'stream.route') === 'fail', 'route missing → fail');
// stream.dest
ok(st(w({ dests: { g1: data(null) } }), 'stream.dest') === 'fail', 'dest missing → fail');
ok(st(w({ dests: { g1: data({ dataset: 'other' }) } }), 'stream.dest') === 'fail', 'dest other dataset → fail');
// R3: a group never deployed to is not watched — pack, route and destination all honour `deployed`.
{
  const und = H.healthChecks(w({ groups: [{ id: 'g1', deployed: true }, { id: 'g2', deployed: false }], packs: data({ g1: '1.4.0', g2: null }),
    routes: { g1: good.routes.g1, g2: data([]) }, dests: { g1: good.dests.g1, g2: data(null) } }));
  const g2 = (k) => und.find((c) => c.id === `stream.${k}.g2`);
  ok(['pack', 'route', 'dest'].every((k) => g2(k)?.status === 'ok'), 'undeployed group: pack, route, dest are not Problems');
  ok(!und.some((c) => /pulse_observer is missing on g2|pulse_lake is missing on g2/.test(c.detail)), 'undeployed group: no "missing" text');
  const noSlot = H.healthChecks(w({ groups: [{ id: 'g2', deployed: false }], packs: data({}), routes: {}, dests: {} }));
  ok(noSlot.find((c) => c.id === 'stream.route.g2')?.status === 'ok' && noSlot.find((c) => c.id === 'stream.dest.g2')?.status === 'ok', 'undeployed group: no GET needed (no slot) → not Not checked');
  ok(st(w({ groups: [{ id: 'g1', deployed: true }], routes: { g1: data([]) } }), 'stream.route') === 'fail', 'deployed group: route missing still → fail');
}
// lake.dataset
ok(st(w({ datasets: data(['pulse_metrics']) }), 'lake.dataset') === 'warn', 'rollup dataset missing → warn');
ok(st(w({ datasets: data(['pulse_metrics']), rollupMode: false }), 'lake.dataset') === 'ok', 'rollup off → ok');
ok(st(w({ datasets: data([]) }), 'lake.dataset') === 'fail', 'heartbeat dataset missing → fail');
// lake.fresh
const fresh = (m) => st(w({ snapshot: { ...good.snapshot, newestHeartbeatMs: m } }), 'lake.fresh');
ok(fresh(ago(9)) === 'ok' && fresh(ago(10)) === 'warn' && fresh(ago(30)) === 'warn' && fresh(ago(31)) === 'fail' && fresh(null) === 'fail', 'lake.fresh thresholds');
// search.saved
const savedMod = (f) => data(good.saved.data.map(f));
ok(st(w({ saved: savedMod((s) => (s.id === 'pulse_state' ? { ...s, cron: '*/5 * * * *' } : s)) }), 'search.saved') === 'warn', 'cron differs → warn');
ok(st(w({ saved: savedMod((s) => (s.id === 'pulse_state' ? { ...s, enabled: false } : s)) }), 'search.saved') === 'fail', 'disabled → fail');
ok(st(w({ saved: data(good.saved.data.slice(1)) }), 'search.saved') === 'fail', 'missing → fail');
// search.state: hourly max age 4200s = 70 min
const job = (m, status = 'completed', extra = []) => w({ jobs: data([...extra, { correlationId: 'pulse_state', status, timeCreated: ago(m) }]) });
ok(st(job(30), 'search.state') === 'ok', 'state recent → ok');
ok(st(job(100), 'search.state') === 'warn', 'state late → warn');
ok(st(job(141), 'search.state') === 'fail', 'state > 2× → fail');
ok(st(job(10, 'failed'), 'search.state') === 'fail', 'state failed → fail');
ok(st(w({ jobs: data([]) }), 'search.state') === 'fail', 'state none → fail');
// Spec 078 D7 (review R3): a failed run's check links to its run Drawer, /settings/health?job=<id>.
{
  const failedRow = (extra = {}) => w({ jobs: data([{ id: '1765432100.123_ab/c', correlationId: 'pulse_state', status: 'failed', timeCreated: ago(10), ...extra }]) });
  const f = get(failedRow(), 'search.state');
  ok(f?.status === 'fail' && f.fix?.to === '/settings/health?job=1765432100.123_ab%2Fc' && f.fix?.label === 'See why',
    `failed run → fix See why /settings/health?job=<id> (got ${JSON.stringify(f?.fix)})`);
  const noId = get(w({ jobs: data([{ correlationId: 'pulse_state', status: 'failed', timeCreated: ago(10) }]) }), 'search.state');
  ok(noId?.status === 'fail' && noId.fix?.to === '/settings/setup', `failed run without an id → Setup fix (got ${JSON.stringify(noId?.fix)})`);
  const late = get(w({ jobs: data([{ id: 'j1', correlationId: 'pulse_state', status: 'completed', timeCreated: ago(141) }]) }), 'search.state');
  ok(late?.status === 'fail' && late.fix?.to === '/settings/setup', 'late (not failed) run keeps the Setup fix');
  const lf = get(w({ snapshot: undefined, jobs: data([{ id: 'j9', correlationId: 'pulse_state', status: 'failed', timeCreated: ago(10) }]) }), 'lake.fresh');
  ok(lf?.status === 'unknown' && /failed/.test(lf.detail) && lf.fix?.to === '/settings/health?job=j9', `lake.fresh, failed snapshot run → See why its Drawer (got ${JSON.stringify(lf?.fix)})`);
  const lr = get(w({ snapshot: undefined, jobs: data([{ id: 'j9', correlationId: 'pulse_state', status: 'running', timeCreated: ago(10) }]) }), 'lake.fresh');
  ok(lr?.status === 'unknown' && !lr.fix, 'lake.fresh, running snapshot run → no fix');
}
ok(st(job(10, 'completed', [{ correlationId: 'pulse_state', status: 'failed', timeCreated: ago(200) }, { correlationId: 'other', status: 'failed', timeCreated: ago(1) }]), 'search.state') === 'ok', 'newest by timeCreated among matching rows');
ok(st(job(100, 'failed', [{ correlationId: 'pulse_state', status: 'completed', timeCreated: ago(5) }]), 'search.state') === 'ok', 'newest wins regardless of order');
ok(st(w({ load: 'daily', jobs: data([{ correlationId: 'pulse_roll_call', status: 'completed', timeCreated: ago(600) }]), saved: data([{ id: 'pulse_roll_call', enabled: true, cron: '0 6 * * *' }]) }), 'search.state') === 'ok', 'daily uses pulse_roll_call');
// R4: the expected crons follow the roll-call hour, as the deploy installs them (cadenceOf(load, rollCall)).
{
  const rc9 = { hour: 9, tz: 'Europe/Paris' };
  const hourly9 = data(good.saved.data.map((s) => (s.id === 'pulse_source_digest' ? { ...s, cron: '15 9 * * *' } : s)));
  ok(st(w({ rollCall: rc9, saved: hourly9 }), 'search.saved') === 'ok', 'hourly, roll call 09:00: digest at 15 9 * * * → ok');
  ok(st(w({ rollCall: rc9 }), 'search.saved') === 'warn', 'hourly, roll call 09:00: digest at 15 6 * * * → warn');
  const daily9 = (cron) => w({ load: 'daily', rollCall: rc9, saved: data([{ id: 'pulse_roll_call', enabled: true, cron }]),
    jobs: data([{ correlationId: 'pulse_roll_call', status: 'completed', timeCreated: ago(600) }]) });
  ok(st(daily9('0 9 * * *'), 'search.saved') === 'ok', 'daily, roll call 09:00: roll call at 0 9 * * * → ok');
  ok(st(daily9('0 6 * * *'), 'search.saved') === 'warn', 'daily, roll call 09:00: roll call at 0 6 * * * → warn');
  ok(st(daily9('0 9 * * *'), 'search.state') === 'ok', 'daily, roll call 09:00: search.state still reads pulse_roll_call');
}
// search.rollup
ok(st(w({ snapshot: { ...good.snapshot, rollupOk: false } }), 'search.rollup') === 'warn', 'rollup behind → warn');
// alerts
ok(st(w({ targets: ['system_notifications'] }), 'alerts.channel') === 'warn', 'only in-product → warn');
ok(st(w({ targets: ['system_notifications'], routeTargets: ['pd'] }), 'alerts.channel') === 'ok', 'route target → ok');
ok(st(w({ existingTargets: data([]) }), 'alerts.targets') === 'fail', 'target missing → fail');
// identity
const src = (assets) => w({ snapshot: { ...good.snapshot, sources: [{ name: 's', assets }] } });
ok(st(src([{ asset: '(source)', key_src: 'none' }]), 'identity.sources') === 'fail', 'source only → fail');
ok(st(src([{ asset: '10.0.0.1', key_src: 'ip' }, { asset: '10.0.0.2', key_src: 'ip' }]), 'identity.sources') === 'ok', 'by source IP → ok');
// R5: the Unreliable-names fix opens Identity / Key Advisor, not a route App.tsx lacks.
const idFix = get(src([{ asset: '(source)', key_src: 'none' }]), 'identity.sources').fix;
ok(idFix?.to === '/sender-names' && idFix?.label === 'Open Sender names', `identity fix → Open Sender names /sender-names (got ${JSON.stringify(idFix)})`);

// R5: every fix link resolves to a real route in App.tsx (the `*` catch-all, which redirects to /, does not count).
{
  const app = readFileSync(join(root, 'src/App.tsx'), 'utf8');
  const routes = [...app.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]).filter((p) => p !== '*');
  const matches = (to) => {
    const p = to.split(/[?#]/)[0].split('/');
    return routes.some((r) => { const q = r.split('/'); return q.length === p.length && q.every((s, i) => s.startsWith(':') ? p[i] !== '' : s === p[i]); });
  };
  const bad = [
    w({ packs: data({ g1: null }) }), w({ packs: data({ g1: '1.2.0' }) }), w({ routes: { g1: data([{ id: 'x' }]) } }),
    w({ dests: { g1: data(null) } }), w({ datasets: data([]) }), w({ datasets: data(['pulse_metrics']) }),
    w({ snapshot: { ...good.snapshot, newestHeartbeatMs: null } }), w({ snapshot: { ...good.snapshot, newestHeartbeatMs: ago(20) } }),
    w({ saved: data([]) }), w({ jobs: data([]) }), w({ snapshot: { ...good.snapshot, rollupOk: false } }),
    w({ targets: ['system_notifications'] }), w({ existingTargets: data([]) }), src([{ asset: '(source)', key_src: 'none' }]),
    w({ datasets: { forbidden: '/products/lake/lakes/default/datasets' } }), w({ jobs: { error: '500' } }),
    w({ jobs: data([{ id: 'j1', correlationId: 'pulse_state', status: 'failed', timeCreated: ago(10) }]) }),
  ];
  const fixes = bad.flatMap((i) => H.healthChecks(i)).filter((c) => c.fix).map((c) => `${c.id} → ${c.fix.to}`);
  const dead = [...new Set(fixes)].filter((f) => !matches(f.split(' → ')[1]));
  ok(routes.length > 3 && fixes.length > 5 && dead.length === 0, `every fix link is a route in App.tsx (dead: ${dead.join(', ') || 'none'})`);
}

// 403 and failed GET and missing snapshot
const f403 = get(w({ datasets: { forbidden: '/products/lake/lakes/default/datasets' } }), 'lake.dataset');
ok(f403.status === 'unknown' && /config\/policies\.yml/.test(f403.detail) && f403.detail.includes('/products/lake/lakes/default/datasets'), '403 → unknown naming policies.yml');
ok(st(w({ jobs: { error: '500' } }), 'search.state') === 'unknown', 'failed GET → unknown');
const nos = H.healthChecks({ ...good, snapshot: undefined });
ok(['lake.fresh', 'search.rollup', 'identity.sources'].every((i) => nos.find((c) => c.id === i).status === 'unknown'), 'missing snapshot → unknown');
ok(st({ nowMs: now }, 'search.saved') === 'unknown', 'missing input → unknown');

// summary
const s = H.summarize([{ status: 'fail' }, { status: 'warn' }, { status: 'warn' }, { status: 'unknown' }, { status: 'ok' }]);
ok(s.problems === 1 && s.warnings === 2, 'summary ignores unknown');

// purity
const src_ = readFileSync(join(root, 'src/lib/health.ts'), 'utf8');
ok(!/fetch/.test(src_) && !/from 'react'/.test(src_) && !/Date\.now\(/.test(src_), 'pure source');

// spec-owned fixtures, read-only. The 044 file still stores the pre-051 hourly chain (writers :07, alerts :09,
// digest minute 7). Map only those minutes onto the current chain so the recorded ok/warn/fail still describe
// the same situations (a drifted pulse_state, a disabled search) without editing specs/.
const HOURLY_CHAIN = {
  pulse_ledger_asset: ['7 * * * *', '15 * * * *'],
  pulse_ledger_source: ['7 * * * *', '15 * * * *'],
  pulse_alert_missing: ['9 * * * *', '25 * * * *'],
  pulse_alert_source_down: ['9 * * * *', '25 * * * *'],
};
const retimed = (input) => {
  if (input?.load !== 'hourly' || !Array.isArray(input.saved?.data)) return input;
  const data = input.saved.data.map((s) => {
    const pair = HOURLY_CHAIN[s.id];
    if (pair && s.cron === pair[0]) return { ...s, cron: pair[1] };
    const dig = s.id === 'pulse_source_digest' && /^7 (\d+) \* \* \*$/.exec(s.cron);
    return dig ? { ...s, cron: `15 ${dig[1]} * * *` } : s;
  });
  return { ...input, saved: { ...input.saved, data } };
};
const fx = join(root, 'specs/044-setup-guidance/fixtures/health.json');
if (existsSync(fx)) {
  const cases = JSON.parse(readFileSync(fx, 'utf8'));
  for (const c of Array.isArray(cases) ? cases : cases.cases ?? []) {
    const res = H.healthChecks(retimed(c.input));
    for (const [id, status] of Object.entries(c.expect ?? {})) ok(res.find((r) => r.id === id || r.id.startsWith(id + '.'))?.status === status, `fixture ${c.name ?? ''} ${id}=${status}`);
  }
}
if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('health ok');
