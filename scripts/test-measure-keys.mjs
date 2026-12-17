// F9 (spec 080 D7): Measure keys (5 min) on Sender names, its plan, the results view, Changing rows, keyHint('ip').
// Run: node scripts/test-measure-keys.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-measure-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, src), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, out)}`,
  '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
build('src/lib/deploy.ts', 'deploy.mjs');
build('src/lib/keyProbe.ts', 'probe.mjs');
build('src/lib/nav.ts', 'nav.mjs');
build('src/lib/measureKeys.ts', 'measure.mjs');
build('src/lib/keysStep.ts', 'keys.mjs');
build('src/lib/census.ts', 'census.mjs');
const D = await import(join(tmp, 'deploy.mjs'));
const P = await import(join(tmp, 'probe.mjs'));
const NAV = await import(join(tmp, 'nav.mjs'));
const M = await import(join(tmp, 'measure.mjs'));
const K = await import(join(tmp, 'keys.mjs'));
const C = await import(join(tmp, 'census.mjs'));
const src = (f) => readFileSync(join(root, f), 'utf8');

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log(`  ✔ ${name}`); };

globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/' };
const realFetch = globalThis.fetch;
const store = { 'keys/g1': { 'tcp:in_pan': 'csv:2 | ip' } };
let calls = [];
globalThis.fetch = async (url, init) => {
  const method = (init && init.method) || 'GET';
  const u = String(url);
  const body = init && init.body != null ? String(init.body) : '';
  calls.push({ method, u, body });
  const kv = u.split('/kvstore/')[1];
  if (kv && method === 'GET') return kv in store ? new Response(JSON.stringify(store[kv]), { status: 200 }) : new Response('', { status: 404 });
  if (kv && method === 'PUT') { store[kv] = JSON.parse(body); return new Response('{}', { status: 200 }); }
  if (u.includes('/version/commit')) return new Response('{"items":[{"commit":"abcdef123456"}]}', { status: 200 });
  if (method === 'GET') return new Response('{"items":[]}', { status: 200 });
  return new Response('{}', { status: 200 });
};
const varPatch = (id) => calls.filter((c) => c.method === 'PATCH' && c.u.includes(`/lib/vars/${id}`));
const val = (c) => JSON.parse(c.body).value;

try {
  await t('the confirmation has the exact D7 text and names the groups', () => {
    assert.equal(M.MEASURE_TEXT, 'Workers send extra rows for 5 minutes, and keep up to 5 raw events per minute from each pack source in the Pulse dataset. Nothing else changes.');
    assert.equal(M.MEASURE_KEYS, 'Measure keys (5 min)');
    const two = M.measureGroupsLine(['wg-prod', 'wg-dc']);
    assert.ok(two.includes('wg-prod') && two.includes('wg-dc'), two);
    assert.ok(M.measureGroupsLine(['wg-prod']).includes('worker group wg-prod'));
    const modal = src('src/components/MeasureKeys.tsx');
    assert.ok(/MEASURE_TEXT/.test(modal) && /measureGroupsLine\(chosen\)/.test(modal), 'the modal shows the D7 text and the groups line');
  });

  await t('measurePlan: only the two pack-var PATCHes plus commit/deploy per group, then the window', async () => {
    const plan = D.measurePlan(['g1', 'g2'], { nowS: 1000 });
    assert.deepEqual(plan.map((s) => s.id), ['probe-vars-g1', 'commit-g1', 'deploy-g1', 'probe-vars-g2', 'commit-g2', 'deploy-g2', 'listen-window']);
    const text = JSON.stringify(plan.map((s) => [s.title, s.detail]));
    assert.ok(!/saved|alert|roll ?call|lookup|dataset|route|install/i.test(text), 'no pack, route, saved search or alert step');
    calls = [];
    for (const st of plan) await st.run();
    const writes = calls.filter((c) => c.method !== 'GET' && !c.u.includes('/kvstore/'));
    const patches = writes.filter((c) => c.method === 'PATCH' && c.u.includes('/lib/vars/'));
    assert.ok(patches.every((c) => /\/lib\/vars\/PULSE_PROBE_(UNTIL|INPUTS|RULES)$/.test(c.u)), `only probe vars are PATCHed: ${patches.map((c) => c.u).join(', ')}`);
    assert.equal(patches.length, 6, 'three PATCHes per group (until, inputs, rules)');
    assert.ok(varPatch('PULSE_PROBE_INPUTS').every((c) => val(c) === '[]'), 'no inputs chosen: the whole group');
    assert.ok(writes.every((c) => /\/lib\/vars\/PULSE_PROBE_|\/version\/commit|deploy/.test(c.u)), `nothing else written: ${writes.map((c) => `${c.method} ${c.u}`).join(', ')}`);
    assert.ok(!calls.some((c) => /saved|search\/|alerts|routes|packs/.test(c.u.split('/kvstore/')[0])), 'no saved search, alert, route or pack call');
    assert.ok(varPatch('PULSE_PROBE_UNTIL').every((c) => val(c) === '1300'), 'until = now + 5 min');
    assert.deepEqual(JSON.parse(val(varPatch('PULSE_PROBE_RULES')[0])), P.probeRules(['csv:2 | ip']), 'rules from the group\'s keys');
    assert.ok(varPatch('PULSE_PROBE_UNTIL').some((c) => c.u.includes('/m/g1/')) && varPatch('PULSE_PROBE_UNTIL').some((c) => c.u.includes('/m/g2/')), 'on each chosen group');
    assert.deepEqual(store['setup/listen'], { startS: 1000, endS: 1300, groups: ['g1', 'g2'] }, 'window with the groups');
  });

  await t('results open the Sender keys table filtered to the chosen groups, also after a deployment', () => {
    const path = NAV.measureKeysPath(['wg-prod', 'wg-dc']);
    assert.equal(path, '/settings/setup?view=keys&groups=wg-prod%2Cwg-dc');
    const q = path.split('?')[1];
    assert.deepEqual(NAV.groupsOfSearch(q), ['wg-prod', 'wg-dc']);
    assert.equal(NAV.resolveSetupView(q, false), 'keys', 'deployed (no guide): view=keys with groups stays keys');
    assert.equal(NAV.resolveSetupView(q, true), 'keys');
    assert.equal(NAV.resolveSetupView('view=keys', false), 'overview', 'plain guide-only keys still falls back outside the guide');
    assert.equal(NAV.resolveSetupView('view=listen&groups=a', false), 'overview');
    assert.equal(NAV.resolveSetupView('view=listen', true), 'listen');
    assert.equal(NAV.resolveSetupView('view=search', false), 'search');
    assert.equal(NAV.resolveSetupView('', true), 'stream');
    assert.equal(NAV.resolveSetupView('', false), 'overview');
    const setup = src('src/pages/Setup.tsx');
    assert.ok(/resolveSetupView\(params\.toString\(\), guided\)/.test(setup), 'Setup decides the view with resolveSetupView');
    assert.ok(/groups=\{measuredGroups\.length \? measuredGroups :/.test(setup), 'the URL groups filter the Sender keys table');
    const modal = src('src/components/MeasureKeys.tsx');
    assert.ok(/navigate\(measureKeysPath\(chosen\)\)/.test(modal) && /measurePlan\(chosen\)/.test(modal), 'the modal runs measurePlan, then opens the results');
  });

  await t('the Sender keys table shows only the chosen groups', () => {
    const mk = (g, i) => ({ worker_group: g, input: i, rule: 'ip', senders: 5, events: 100, sender_slots: 15, port_values: 0, ip_values: 5 });
    const tot = (g, i) => ({ worker_group: g, input: i, events: 100, slots: 3, asset_src: 'ip' });
    const rows = [mk('wg-prod', 'syslog:a'), mk('wg-dc', 'syslog:b'), mk('wg-other', 'syslog:c')];
    const totals = [tot('wg-prod', 'syslog:a'), tot('wg-dc', 'syslog:b'), tot('wg-other', 'syslog:c')];
    const chosen = ['wg-prod', 'wg-dc'];
    const shown = P.sourceKeys(K.inGroups(rows, chosen), K.inGroups(totals, chosen), {});
    assert.deepEqual([...new Set(shown.map((s) => s.worker_group))].sort(), ['wg-dc', 'wg-prod']);
    assert.equal(K.inGroups(rows, []).length, 3, 'no groups: every row');
    const keys = src('src/components/SetupKeys.tsx');
    assert.ok(/inGroups\(all\.rows, groups\)/.test(keys) && /inGroups\(all\.totals, groups\)/.test(keys), 'SetupKeys filters rows and totals by its groups');
  });

  await t("a 'Measure keys (5 min)' button sits next to Check all sources", () => {
    const id = src('src/pages/Identity.tsx');
    const at = id.indexOf('disabled>Check all sources</Button>}');
    const btn = id.indexOf('{MEASURE_KEYS}</Button>');
    assert.ok(at > 0 && btn > at && btn - at < 300, 'the button follows Check all sources in the same action row');
    assert.ok(/<MeasureKeysModal /.test(id), 'Identity opens the confirmation');
  });

  await t('078 Changing rows link to Measure keys', () => {
    const cr = src('src/components/CensusRows.tsx');
    assert.ok(/s\.suspect\s*\?[\s\S]{0,200}onMeasure && <Button[^>]*onClick=\{\(\) => onMeasure\(s\)\}>Measure keys</.test(cr), 'Changing rows have a Measure keys button');
    assert.ok(/onMeasure=\{onMeasure\}/.test(cr), 'CensusRowsSection passes it on');
    assert.ok(/onMeasure=\{\(c\) => setMeasureFor\(\[c\.worker_group\]\)\}/.test(src('src/pages/Identity.tsx')), 'Identity opens Measure keys for the row\'s group');
  });

  await t("keyHint('ip') points to Measure keys", () => {
    const h = C.keyHint('ip');
    assert.ok(h.includes('Measure keys for this source'), h);
    assert.ok(!h.includes('host is not a top-level field'), h);
  });
} finally {
  globalThis.fetch = realFetch;
}
console.log(`test-measure-keys: ${n} ok`);
