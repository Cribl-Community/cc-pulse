// Spec 089 AC2 (F3): rerunListenPlan, the Setup guide's Listen in a re-run. A ticked deployed group gets measurePlan's
// probe steps only, a ticked new group setupListenPlan's steps, one listen-window last. Run: node scripts/test-rerun-plan.mjs
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rerun-plan-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, src), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, out)}`,
  '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
build('src/lib/deploy.ts', 'deploy.mjs');
build('src/lib/settings.ts', 'settings.mjs');
const D = await import(join(tmp, 'deploy.mjs'));
const { DEFAULT_SETTINGS } = await import(join(tmp, 'settings.mjs'));
rmSync(tmp, { recursive: true, force: true });

globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/' };
let store = {};
let calls = [];
const reset = () => { store = { 'keys/g1': { 'syslog:in_old': 'host' }, 'keys/g2': { 'syslog:in_new': 'ip' } }; calls = []; };
globalThis.fetch = async (url, init) => {
  const method = (init && init.method) || 'GET';
  const u = String(url);
  const body = init && init.body != null ? String(init.body) : '';
  calls.push({ method, path: u, body });
  const kv = u.split('/kvstore/')[1];
  if (kv && method === 'GET') return kv in store ? new Response(JSON.stringify(store[kv]), { status: 200 }) : new Response('', { status: 404 });
  if (kv && method === 'PUT') { store[kv] = JSON.parse(body); return new Response('{}', { status: 200 }); }
  if (u.includes('/version/commit')) return new Response('{"items":[{"commit":"abcdef123456"}]}', { status: 200 });
  if (method === 'GET') return new Response('{"items":[]}', { status: 200 });
  return new Response('{}', { status: 200 });
};
const run = async (steps) => { for (const s of steps.filter((x) => x.id.startsWith('probe-vars-') || x.id === 'listen-window')) await s.run(); };
const patched = (g, name) => calls.filter((c) => c.method === 'PATCH' && c.path.endsWith(`/m/${g}/p/cribl-pulse/lib/vars/${name}`)).pop();
const valueOf = (c) => JSON.parse(JSON.parse(c.body).value);
const s = DEFAULT_SETTINGS;
const extra = { g1: ['json:origin.node'], g2: ['json:mine'] };

// Only deployed groups ticked: probe-vars/commit/deploy, one listen-window last, no pack/route/dataset step.
reset();
const onlyWin = { startS: 1000, endS: 1600, groups: ['g1'] };
const only = D.rerunListenPlan([{ group: 'g1', inputs: [] }], ['g1'], s, onlyWin, { extra });
const onlyIds = only.map((x) => x.id);
assert.deepEqual(onlyIds, ['probe-vars-g1', 'commit-g1', 'deploy-g1', 'listen-window']);
assert.ok(!onlyIds.some((id) => /^(pack|route|dest)-|^dataset$/.test(id)), 'no pack, route or dataset step');
assert.equal(onlyIds.filter((id) => id === 'listen-window').length, 1);
await run(only);
assert.ok(patched('g1', 'PULSE_PROBE_UNTIL') && patched('g1', 'PULSE_PROBE_RULES'), 'UNTIL and RULES set on g1');
assert.ok(patched('g1', 'PULSE_PROBE_INPUTS'), 'PULSE_PROBE_INPUTS set on g1, as measurePlan does (no stale source filter)');
assert.deepEqual(valueOf(patched('g1', 'PULSE_PROBE_INPUTS')), [], 'every source probed');
assert.equal(valueOf(patched('g1', 'PULSE_PROBE_RULES'))[0], 'json:origin.node', 'drawer rule first');
assert.equal(store['setup/listen'].rules.g1[0], 'json:origin.node', 'KV setup/listen.rules holds g1 rules, drawer first');
assert.deepEqual(store['setup/listen'].rules.g1, valueOf(patched('g1', 'PULSE_PROBE_RULES')));
assert.equal(store['setup/listen'].startS, 1000);
assert.equal(store['setup/listen'].endS, 1600);
// Without extra, the rules are still recorded.
reset();
await run(D.rerunListenPlan([{ group: 'g1', inputs: [] }], ['g1'], s, { startS: 1000, endS: 1600, groups: ['g1'] }));
assert.ok(Array.isArray(store['setup/listen'].rules?.g1), 'rules recorded without drawer rules');

// A mix: g1 deployed (probe only), g2 new (setupListenPlan's steps), g3 deployed but unticked (nothing).
reset();
const win = { startS: 1000, endS: 1600, groups: ['g1', 'g2'] };
const targets = [{ group: 'g1', inputs: [] }, { group: 'g2', inputs: ['syslog:in_new'] }];
const plan = D.rerunListenPlan(targets, ['g1', 'g3'], s, win, { extra });
const ids = plan.map((x) => x.id);
assert.deepEqual(ids, ['dataset', 'probe-vars-g1', 'commit-g1', 'deploy-g1', 'pack-g2', 'dest-g2', 'route-g2', 'probe-vars-g2', 'commit-g2', 'deploy-g2', 'listen-window']);
assert.equal(ids.filter((id) => id === 'dataset').length, 1, 'dataset once');
assert.equal(ids.at(-1), 'listen-window', 'listen-window last');
assert.ok(!ids.some((id) => id.includes('g3')), 'unticked g3 in no step id');
const newIds = D.setupListenPlan([targets[1]], s, { startS: 1000, endS: 1600 }).map((x) => x.id);
assert.deepEqual(ids.filter((id) => id.endsWith('-g2') || id === 'dataset'), newIds.filter((id) => id !== 'listen-window'), 'g2 gets setupListenPlan\'s steps');
await run(plan);
assert.equal(valueOf(patched('g1', 'PULSE_PROBE_RULES'))[0], 'json:origin.node');
assert.equal(valueOf(patched('g2', 'PULSE_PROBE_RULES'))[0], 'json:mine');
const w = store['setup/listen'];
assert.deepEqual(Object.keys(w.rules).sort(), ['g1', 'g2'], 'one window with every group\'s rules');
assert.equal(w.rules.g1[0], 'json:origin.node');
assert.equal(w.rules.g2[0], 'json:mine');
assert.equal(w.startS, 1000);
assert.equal(w.endS, 1600);
assert.deepEqual(w.groups, ['g1', 'g2']);

// The existing plans are unchanged.
assert.deepEqual(D.measurePlan(['g1', 'g2'], { nowS: 1000 }).map((x) => x.id), ['probe-vars-g1', 'commit-g1', 'deploy-g1', 'probe-vars-g2', 'commit-g2', 'deploy-g2', 'listen-window']);
reset();
await run(D.measurePlan(['g1'], { nowS: 1000 }));
assert.deepEqual(store['setup/listen'], { startS: 1000, endS: 1300, groups: ['g1'] }, 'measurePlan without window/extra saves its own window, no rules');
assert.deepEqual(D.listenPlan(['g2'], ['syslog:in_new'], s, { nowS: 1000 }).map((x) => x.id), ['dataset', 'pack-g2', 'dest-g2', 'route-g2', 'probe-vars-g2', 'commit-g2', 'deploy-g2', 'listen-window']);
assert.deepEqual(D.setupListenPlan(targets, s, { startS: 1000, endS: 1600 }).map((x) => x.id),
  ['dataset', 'pack-g1', 'dest-g1', 'route-g1', 'probe-vars-g1', 'commit-g1', 'deploy-g1', 'pack-g2', 'dest-g2', 'route-g2', 'probe-vars-g2', 'commit-g2', 'deploy-g2', 'listen-window']);
console.log('test-rerun-plan: ok');
