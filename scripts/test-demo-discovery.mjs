// Demo mode: a discovery for the six 080 sources, and a demo deploy of sixhourly (spec 081 F6).
// Run: node scripts/test-demo-discovery.mjs
// Goes through the code paths the UI uses: runCensus in demo mode (useCensus, the picker in first-run Setup) and
// readDeployStatus in demo mode (useDeployStatus) after the demo deploy.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-demo-disc-'));
const src = (p) => JSON.stringify(join(root, p));
// One bundle, so demo.ts is one module instance: the demo deploy and the status read share its memory.
writeFileSync(join(tmp, 'entry.ts'), [
  `export * as demo from ${src('src/lib/demo.ts')};`,
  `export * as cadence from ${src('src/lib/cadence.ts')};`,
  `export { runCensus } from ${src('src/lib/censusRun.ts')};`,
  `export { bySource, fanout } from ${src('src/lib/census.ts')};`,
  `export { sourceKeys, sendersAfter } from ${src('src/lib/keyProbe.ts')};`,
  `export { chosenKeys } from ${src('src/lib/keysStep.ts')};`,
  `export { savedStatusOf } from ${src('src/lib/deploy.ts')};`,
  `export { readDeployStatus } from ${src('src/components/useDeployStatus.ts')};`,
].join('\n'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(tmp, 'entry.ts'), '--bundle', '--format=esm', '--platform=neutral',
  `--outfile=${join(tmp, 'b.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const B = await import(join(tmp, 'b.mjs'));
const { demo: D, cadence: C } = B;

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

// ── AC1: the census first-run Setup reads (runCensus, demo) ──
const calls = []; const store = {};
const deps = { demo: true, now: () => 1_000_000,
  req: async (path) => { calls.push(path); throw new Error('no request in demo'); },
  kvGet: async (k, f) => { calls.push('kvGet ' + k); return store[k] ?? f; },
  kvPut: async (k, v) => { calls.push('kvPut ' + k); store[k] = v; } };
const census = await B.runCensus('pulse_metrics', deps);
t('runCensus(demo) returns rows, no error', Array.isArray(census.rows) && census.rows.length === 6 && census.error === undefined);
t('runCensus(demo) makes no request and no KV read or write', calls.length === 0);
const inputs = new Set(D.probeResult().totals.map((x) => x.input));
t('the census covers the six 080 sources on wg-prod', census.rows.every((r) => r.worker_group === 'wg-prod' && inputs.has(r.input)) && new Set(census.rows.map((r) => r.input)).size === 6);
t('every census row has senders, heartbeats and sender_minutes', census.rows.every((r) => r.senders > 0 && r.heartbeats > 0 && r.sender_minutes > 0 && r.minutes === 5));
const f = B.fanout(census.rows);
t('fanout per worker group: wg-prod = DEMO_WORKERS', Object.keys(f).length === 1 && f['wg-prod'] === D.DEMO_WORKERS && D.DEMO_WORKERS >= 1);

// The Listen result the demo Setup shows (SetupListen / SetupKeys read probeResult), with the recommended keys.
const pr = D.probeResult();
const six0 = (r) => !r.input.includes('pantraffic'); // the seventh demo source (F4) is not one of the six
const sources = B.sourceKeys(pr.rows.filter(six0), pr.totals.filter(six0), {});
t('six demo sources from the Listen result', sources.length === 6);
const choice = B.chosenKeys(sources, {});
const d = C.discoveryFromListen(sources, choice, B.bySource(census.rows), census.rows);
t('discovery from listen', d.from === 'listen');
t('discovery: senders > 0 (after the keys)', d.senders > 0 && d.senders === B.sendersAfter(sources, choice).after);
t('discovery: heartbeatsPerHour > 0', d.heartbeatsPerHour > 0 && d.heartbeatsPerHour === d.senders * D.DEMO_WORKERS * 60);
t('discovery: workers >= 1', d.workers >= 1 && d.workers === D.DEMO_WORKERS);
t('discovery: Aruba still changing', d.changing.some((s) => /aruba/i.test(s.input)));

// ── AC2: recommendRefresh gives a defined period, the D8 band of its basis ──
const r = C.recommendRefresh(d);
const band = C.REFRESH_BANDS.find((b) => r.basis <= b.upTo);
t('recommendRefresh: a defined period', typeof r.period === 'string' && C.LOADS.includes(r.period));
t('recommendRefresh: the D8 band for its basis', !!band && band.period === r.period);
t('recommendRefresh: basis is senders without the changing ones', r.basis === d.senders - d.changing.reduce((a, s) => a + s.senders, 0) && r.basis > 0);
t('recommendRefresh: a why', r.why.length > 0);

// ── AC3: demo deploy of sixhourly, read back by the deploy status (useDeployStatus → readDeployStatus, demo) ──
const settings = D.demoSettings();
const before = await B.readDeployStatus({ saved: true, groups: false, demo: true });
t('before a demo deploy: nothing installed', before.all.length === 0 && C.installedLoad(B.savedStatusOf(settings, before.all)) === null);
D.demoDeploy('sixhourly');
t('demo deploy records sixhourly', D.demoDeployedLoad() === 'sixhourly');
const after = await B.readDeployStatus({ saved: true, groups: false, demo: true });
const six = { ...settings, searchLoad: 'sixhourly' };
t('after the demo deploy: installed period is sixhourly', C.installedLoad(B.savedStatusOf(six, after.all)) === 'sixhourly');
t('installed sixhourly reads the same whatever the saved setting', C.installedLoad(B.savedStatusOf(settings, after.all)) === 'sixhourly');
t('the installed pulse_state runs at 00/06/12/18:05', after.all.find((x) => x.id === 'pulse_state')?.schedule.cronSchedule === '5 0,6,12,18 * * *');
for (const load of ['daily', 'hourly', 'fast', 'standard']) {
  D.demoDeploy(load);
  const s = await B.readDeployStatus({ saved: true, groups: false, demo: true });
  t(`demo deploy then read: ${load}`, C.installedLoad(B.savedStatusOf({ ...settings, searchLoad: load }, s.all)) === load);
}

// ── The UI wiring: the hook reads the demo status, Setup runs the demo deploy ──
const hook = readFileSync(join(root, 'src/components/useDeployStatus.ts'), 'utf8');
t('useDeployStatus reads the demo status through readDeployStatus', /readDeployStatus\(\{ saved, groups: readGroups, demo \}\)/.test(hook) && !/if \(demo\) return; \/\/ demo: nothing is read/.test(hook));
const setup = readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8');
t('Setup passes the demo deploy to FleetRunner', /onDemoDeploy=\{demo \? demoDeployNow : undefined\}/.test(setup) && /d\.demoDeploy\(normalizeLoad\(settings\.searchLoad\)\)/.test(setup));
const runner = readFileSync(join(root, 'src/components/FleetRunner.tsx'), 'utf8');
t('FleetRunner: Deploy on demo data, the real Deploy stays disabled', /onDemoDeploy && <Button variant="secondary" onClick=\{onDemoDeploy\}>Deploy on demo data<\/Button>/.test(runner) && /<Button variant="primary" disabled>Deploy<\/Button>/.test(runner));

if (fail) { console.log(`${fail} failed`); process.exit(1); }
