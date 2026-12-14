// Spec 044 T6: demo data covers every health-check status and every nudge, and the demo UI shows them
// with no request. Run: node scripts/test-demo-guidance.mjs
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };

const tmp = mkdtempSync(join(tmpdir(), 'pulse-dg-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'),
  [join(root, src), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, out)}`], { stdio: 'pipe' });
build('src/lib/demo.ts', 'demo.mjs');
build('src/lib/health.ts', 'health.mjs');
build('src/lib/guidance.ts', 'guidance.mjs');

let fetches = 0;
globalThis.fetch = async () => { fetches++; throw new Error('no network in demo'); };
const D = await import(join(tmp, 'demo.mjs'));
const H = await import(join(tmp, 'health.mjs'));
const G = await import(join(tmp, 'guidance.mjs'));

// ---- health check on the demo input
const now = Date.parse('2026-11-26T10:00:00Z');
const input = D.demoHealthInput(now);
ok(JSON.stringify(input.groups.map((g) => g.id)) === JSON.stringify(D.setupFleet().groups.map((g) => g.id)), 'health input covers the five demo worker groups');
const rows = H.healthChecks(input);
const by = (s) => rows.filter((r) => r.status === s);
for (const s of ['ok', 'warn', 'fail', 'unknown']) ok(by(s).length >= 1, `demo health check has a ${s} row (${by(s).map((r) => r.id).join(', ')})`);
ok(by('unknown').every((r) => /403/.test(r.detail)), 'the unknown rows come from a 403 that names the policy path');
ok(by('warn').some((r) => r.id === 'stream.pack.prod-eu'), 'prod-eu runs an older pack than the bundled one');

// ---- nudges in each demo scenario
const sc = D.demoNudgeScenarios(now);
const ids = ['wait-heartbeats', 'wait-overdue', 'add-channel', 'check-identity'];
ok(JSON.stringify(D.DEMO_NUDGE_SCENARIOS.map((s) => s.id)) === JSON.stringify(ids), 'one demo scenario per nudge id, in order');
for (const id of ids) {
  const got = G.nudges({ ...sc[id], dismissed: {} }).map((n) => n.id);
  ok(got.includes(id), `scenario ${id} (${sc[id].setup}) → nudge ${id} [${got.join(', ')}]`);
  ok(sc[id].setup === 'waiting' || sc[id].setup === 'ready', `scenario ${id} models a waiting or ready install, not 'demo'`);
}
for (const id of ids) ok(G.nudges({ ...sc[id], setup: 'demo', dismissed: {} }).length === 0, `nudges() still returns [] for setup 'demo' (${id} inputs)`);
ok(fetches === 0, 'building the demo inputs and running both helpers made no fetch');

// ---- wiring: the demo UI shows them, locally
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const sec = strip(read('src/components/HealthSection.tsx'));
const dns = strip(read('src/components/DemoNextSteps.tsx'));
const setup = strip(read('src/pages/Setup.tsx'));
ok(/hostMode\(\) === 'demo' \? demoHealthInput\(Date\.now\(\)\) : await loadHealthInput\(/.test(sec), 'HealthSection: demo uses demoHealthInput, only live calls loadHealthInput');
ok(!/\bfetch\(|\bapi\(/.test(sec), 'HealthSection makes no fetch of its own');
ok(/\{demo && <HealthSummary /.test(setup), 'Setup renders the Health summary in demo mode');
ok(/newestDeployment && !demo && rows && <HealthSummary/.test(setup), 'Setup still renders the live Health summary only once deployed');
ok(/demoNudgeScenarios\(/.test(dns) && /nudges\(\{ \.\.\.scenarios\[pick\]/.test(dns) && /<NextStepsCard/.test(dns), 'DemoNextSteps feeds a demo scenario through nudges() into NextStepsCard');
ok(!/\bfetch\(|\bapi\(|kvstore|dismissNudge|loadGuidance/.test(dns), 'DemoNextSteps reads and writes nothing');
ok(/\{demo \? <DemoNextSteps /.test(setup), 'Setup shows DemoNextSteps in demo mode');
ok(!/\bfetch\(/.test(strip(read('src/lib/demo.ts'))), 'demo.ts has no fetch');

process.exit(fail ? 1 : 0);
