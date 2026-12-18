// Spec 090 outside-review fixes: drawer rules reach a new Listen and a Measure, a pending rule that names nothing
// stops being "Not measured yet", probeRulePlan re-checks the window when it runs, the drawer only in the guide.
// Run: node scripts/test-setup-review-090.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-review-090-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, src), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, out)}`,
  '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
build('src/lib/deploy.ts', 'deploy.mjs');
build('src/lib/settings.ts', 'settings.mjs');
build('src/lib/keyProbe.ts', 'probe.mjs');
const D = await import(join(tmp, 'deploy.mjs'));
const { DEFAULT_SETTINGS } = await import(join(tmp, 'settings.mjs'));
const P = await import(join(tmp, 'probe.mjs'));
rmSync(tmp, { recursive: true, force: true });

globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/' };
const store = { 'keys/g1': { 'tcp:in_pan': 'ip' } };
const vars = [];
globalThis.fetch = async (url, init) => {
  const method = (init && init.method) || 'GET';
  const u = String(url);
  const body = init && init.body != null ? String(init.body) : '';
  const kv = u.split('/kvstore/')[1];
  if (kv && method === 'GET') return kv in store ? new Response(JSON.stringify(store[kv]), { status: 200 }) : new Response('', { status: 404 });
  if (kv && method === 'PUT') { store[kv] = JSON.parse(body); return new Response('{}', { status: 200 }); }
  if (method === 'PATCH' && u.includes('/lib/vars/')) vars.push({ id: u.split('/lib/vars/')[1], value: JSON.parse(body).value });
  if (u.includes('/version/commit')) return new Response('{"items":[{"commit":"abcdef123456"}]}', { status: 200 });
  if (method === 'GET') return new Response('{"items":[]}', { status: 200 });
  return new Response('{}', { status: 200 });
};
const probeSteps = (steps) => steps.filter((x) => x.id.startsWith('probe-vars-') || x.id === 'listen-window');
const rulesVar = () => JSON.parse(vars.filter((v) => v.id === 'PULSE_PROBE_RULES').at(-1).value);

// 1. A new Listen carries the drawer's rules: first in PULSE_PROBE_RULES and in the window record.
const win = { startS: 1000, endS: 1600, groups: ['g1'] };
for (const s of probeSteps(D.setupListenPlan([{ group: 'g1', inputs: [] }], DEFAULT_SETTINGS, win, { extra: { g1: ['json:origin.node'] } }))) await s.run();
assert.equal(rulesVar()[0], 'json:origin.node', 'Listen again probes the drawer rule first');
assert.equal(win.rules.g1[0], 'json:origin.node', 'the Listen window records the drawer rule');

// 1b. A Measure carries them too, and records the rules (without extra it records none, as before).
vars.length = 0;
const m = D.measurePlan(['g1'], { nowS: 2000, extra: { g1: ['kv:devid'] } });
for (const s of probeSteps(m)) await s.run();
assert.equal(rulesVar()[0], 'kv:devid', 'Measure probes the drawer rule first');
assert.equal(store['setup/listen'].rules.g1[0], 'kv:devid', 'the Measure window records each group\'s rules');

// 2. A pending rule: Not measured until rows come, or until PENDING_GRACE_S after it was picked (it names nothing).
const rules = { g1: ['ip', 'json:none'] };
const pending = { g1: ['json:none'] };
const since = { [P.pendingKey('g1', 'json:none')]: 5000 };
assert.deepEqual(P.probedRules(rules, pending, [], { since, nowS: 5000 + P.PENDING_GRACE_S - 1 }).g1, ['ip'], 'within the grace: not measured yet');
assert.deepEqual(P.probedRules(rules, pending, [], { since, nowS: 5000 + P.PENDING_GRACE_S }).g1, ['ip', 'json:none'], 'after the grace with no row: measured (names nothing)');
assert.deepEqual(P.probedRules(rules, pending, [], { nowS: 99999 }).g1, ['ip'], 'no time recorded: waits for rows, as before');
assert.deepEqual(P.probedRules(rules, pending, [{ worker_group: 'g1', rule: 'json:none' }], { since, nowS: 5001 }).g1, ['ip', 'json:none'], 'a row ends the wait at once');

// 5. probeRulePlan re-checks the window when its first step runs, with the clock the drawer passes.
store['setup/listen'] = { startS: 3000, endS: 3600, rules: { g1: ['ip'] } };
vars.length = 0;
const plan = D.probeRulePlan('g1', ['json:x'], { window: { startS: 3000, endS: 3600 }, nowS: 3100, clock: () => 3600 });
assert.equal(plan.length > 0, true, 'open at plan time: a plan');
await assert.rejects(() => plan[0].run(), /Listen again to measure this rule/, 'ended before the confirmation: the first step fails');
assert.equal(vars.length, 0, 'and writes no pack variable');
const open = D.probeRulePlan('g1', ['json:x'], { window: { startS: 3000, endS: 3600 }, nowS: 3100, clock: () => 3200 });
await open[0].run();
assert.equal(rulesVar()[0], 'json:x', 'still open: the rule is written');

// 3, 4. The drawer only in the guide (Key Advisor link otherwise), seeded with the selected key.
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const keys = strip(readFileSync(join(root, 'src/components/SetupKeys.tsx'), 'utf8'));
assert.ok(/\{writeRules && <div><Button[^>]*onClick=\{\(\) => setRuleFor\(s\)\}/.test(keys), 'Write a rule… only with writeRules');
assert.ok(/!writeRules && !s\.recommended && <Link[^>]*senderNamesLink\(s\)/.test(keys), 'outside the guide: the Sender names link');
assert.ok(/spec=\{picks\[sourceId\(ruleFor\)\] \?\? ruleFor\.recommended \?\? ''\}/.test(keys), 'the drawer starts from the selected key');
assert.ok(/<SetupKeys demo=\{demo\} writeRules=\{guided\}/.test(strip(readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8'))), 'Setup passes writeRules = guided');
console.log('test-setup-review-090: ok');
