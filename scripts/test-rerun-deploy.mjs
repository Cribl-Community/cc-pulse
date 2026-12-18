#!/usr/bin/env node
// Spec 089 D3/D9 (F7): the re-run's Deploy step. Builds the re-run Deploy plan the way Setup builds it (chosenKeys,
// finalTarget, rerunFinal, fleetPlan): keys equal to today's give no group step, so the button reads Nothing to deploy
// and Finish ends the re-run; one changed key gives the key-change section and a plan for that group only. FleetRunner's
// onEnded (Setup: endRerun) fires after a run that left nothing to Retry, never after a failed one.
// Run: node scripts/test-rerun-deploy.mjs
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(root, 'node_modules/.tmp-rerun-deploy-entry.mjs');
const out = join(root, 'node_modules/.tmp-rerun-deploy-bundle.mjs');

const CORE = `
import { createElement as h } from 'react';
const bag = () => (globalThis.__capra ??= { modals: [] });
export function Alert(p) { return h('div', null, p.title, p.children); }
export function Text(p) { return h('span', null, p.children); }
export function Button(p) { return h('button', { type: 'button' }, p.children); }
export function Table() { return null; }
export function Modal(p) { bag().modals.push(p); return p.isOpen ? h('div', null, p.title, p.children) : null; }
`;
const PLAN = `
export async function runAll(steps, seed) { return { failed: [], state: globalThis.__plan.nextState ?? seed }; }
export async function retryLane(steps, state) { return { failed: [], state: globalThis.__plan.nextState ?? state }; }
export function skipLane(steps, state) { return state; }
`;

writeFileSync(entry, [
  "export * as KS from '../src/lib/keysStep.ts';",
  "export * as U from '../src/lib/setup.ts';",
  "export * as D from '../src/lib/deploy.ts';",
  "export { fleetPlan } from '../src/lib/fleetPlan.ts';",
  "export { DEFAULT_SETTINGS } from '../src/lib/settings.ts';",
  "export { FleetRunner } from '../src/components/FleetRunner.tsx';",
  "export { renderToStaticMarkup } from 'react-dom/server';",
  "export { createElement as h } from 'react';",
].join('\n'));

const plugin = {
  name: 'rerun-deploy-fakes',
  setup(b) {
    b.onResolve({ filter: /^@capra\/core$/ }, (a) => (a.importer.endsWith('FleetRunner.tsx') ? { path: 'core', namespace: 'fake' } : undefined));
    b.onResolve({ filter: /\/plan$/ }, (a) => (a.importer.endsWith('FleetRunner.tsx') ? { path: 'plan', namespace: 'fake' } : undefined));
    b.onLoad({ filter: /.*/, namespace: 'fake' }, (a) => ({ loader: 'js', resolveDir: root, contents: a.path === 'core' ? CORE : PLAN }));
  },
};

await build({
  entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', jsx: 'automatic', logLevel: 'error', outfile: out, plugins: [plugin],
  loader: { '.css': 'empty', '.svg': 'empty', '.png': 'empty' },
  define: {
    'window.CRIBL_API_URL': '"http://pulse.test/api/v1"',
    'window.CRIBL_BASE_PATH': '"/"',
    'process.env.NODE_ENV': '"production"',
    'import.meta.env': '{"DEV":false,"PROD":true,"MODE":"test","BASE_URL":"/"}',
  },
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
});

let P;
try { P = await import(`${out}?t=${Date.now()}`); } finally { rmSync(entry, { force: true }); rmSync(out, { force: true }); }
const { KS, U, D, fleetPlan, DEFAULT_SETTINGS: s } = P;

// No network: the run log's KV writes (FleetRunner) answer {} and are never asserted on.
globalThis.fetch = async () => new Response('{}', { status: 200 });

let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };

/* ── the re-run Deploy plan, built as Setup builds it ── */
const hb = [15, 30, 60, 120, 300, 600, 900, 1800, 3600, 21600, 86400].find((p) => !D.periodChanged({ group: 'g1', hbPeriod: p }, s));
ok(hb !== undefined, `the default settings' heartbeat period is found (${hb} s)`);
const rec = (group, inputs) => ({ group, inputs, filter: 'true', at: '2026-12-01T00:00:00Z', pack: D.PACK_VERSION, app: '1.0.0', hbPeriod: hb });
const prev = { g1: rec('g1', ['syslog:in_fw']), g2: rec('g2', ['tcp:in_b']) };
const opt = (rule) => ({ rule, senders: 3, perSlot: 3, churn: 0, matched: 1, changing: false, flags: [], names: [], namesTop: true, measured: true });
const src = (worker_group, input, used, recommended) => ({ worker_group, input, events: 100, slots: 10, current: used, used,
  options: [opt(used), opt(recommended)], recommended, why: '', srcs: [], counted: 'probe' });
const sources = [src('g1', 'syslog:in_fw', 'host', 'json:origin.node'), src('g2', 'tcp:in_b', 'ip', 'ip')];
const deployed = ['g1', 'g2'];

/** Setup.tsx: liveTargets with finalFor = rerunFinal(finalTarget(guided, …), …), then plans.stream. */
const planOf = (picks, rerun, groups = deployed) => {
  const chosen = KS.chosenKeys(sources, picks, rerun);
  const targets = ['g1', 'g2', 'g3'].filter((g) => groups.includes(g) || g === 'g3' && groups.includes('g3')).map((g) => {
    const final = KS.rerunFinal(KS.finalTarget(true, sources, chosen, g), { rerun, deployed: deployed.includes(g), group: g, sources, chosen });
    return { group: g, mode: 'selected', inputs: prev[g]?.inputs ?? ['syslog:in_new'], prev: prev[g] ?? null, installed: prev[g] ? D.PACK_VERSION : undefined, ...(final ? { final } : {}) };
  });
  return { chosen, targets, plan: fleetPlan(targets, s, { alerts: false, enabled: true }), lines: rerun ? KS.keyChangeLines(sources, chosen) : [] };
};
const clean = { read: true, waiting: 0, mixed: false };

{ // keys equal to today's: no group step, Nothing to deploy
  const r = planOf({}, true);
  ok(r.chosen['g1/syslog:in_fw'] === 'host' && r.chosen['g2/tcp:in_b'] === 'ip', 'a re-run starts each source on today\'s key');
  ok(r.targets.every((t) => !t.final), 'no target carries a final plan when no key changes');
  ok(r.plan.steps.length === 0, `keys equal to today's: zero steps in the Stream plan (got ${r.plan.steps.map((x) => x.id).join(', ')})`);
  ok(r.plan.lanes.filter((l) => l.id === 'g1' || l.id === 'g2').every((l) => l.unchanged === 'up to date' && l.steps.length === 0), 'both deployed groups are up to date (no pack, no route)');
  ok(r.lines.length === 0, 'no key-change line');
  ok(U.nothingToDeploy({ rerun: true, streamSteps: r.plan.steps.length, invalid: r.plan.invalid.length, keyChanges: r.lines.length, search: clean }) === true,
    'nothingToDeploy: the button reads Nothing to deploy and Finish shows');
  ok(U.NOTHING_TO_DEPLOY === 'Nothing to deploy', 'NOTHING_TO_DEPLOY');
}

{ // one changed key: the key-change section, and a plan for that group only
  const r = planOf({ 'g1/syslog:in_fw': 'json:origin.node' }, true);
  ok(JSON.stringify(r.lines) === JSON.stringify(['g1/syslog:in_fw: host \u2192 json:origin.node']), `the key-change line (got ${JSON.stringify(r.lines)})`);
  ok(KS.keyChangeHead(r.lines.length) === '1 source changes its sender key', 'the key-change head');
  ok(/old names stop/.test(KS.KEY_CHANGE_NOTE) && /new names start/.test(KS.KEY_CHANGE_NOTE) && /Retire old names/.test(KS.KEY_CHANGE_NOTE), 'the 074 sentence');
  const g1 = r.targets.find((t) => t.group === 'g1'), g2 = r.targets.find((t) => t.group === 'g2');
  ok(JSON.stringify(g1.final) === JSON.stringify({ keys: { 'syslog:in_fw': 'json:origin.node' } }) && !g2.final, 'only g1 carries the final plan, with its new key');
  const ids = r.plan.steps.map((x) => x.id);
  ok(ids.some((id) => id.startsWith('g1/')) && ids.includes('g1/keys-final'), `g1 gets steps, keys-final among them (got ${ids.join(', ')})`);
  ok(!ids.some((id) => id.startsWith('g2/')) && r.plan.lanes.find((l) => l.id === 'g2')?.unchanged === 'up to date', 'g2 (no change) gets no step');
  ok(U.nothingToDeploy({ rerun: true, streamSteps: r.plan.steps.length, invalid: 0, keyChanges: r.lines.length, search: clean }) === false, 'a key change is something to deploy');
}

{ // a new group in a re-run keeps its final plan; a first run is unchanged (080)
  const r = planOf({}, true, ['g1', 'g2', 'g3']);
  ok(!!r.targets.find((t) => t.group === 'g3')?.final && r.plan.steps.some((x) => x.id.startsWith('g3/')), 'a newly ticked group still gets the full Deploy plan');
  const first = planOf({}, false);
  ok(first.targets.every((t) => !!t.final), 'a first run keeps the final plan on every ticked group');
}

{ // nothingToDeploy: never outside a re-run, never with Search waiting or unread, a second period, or a blocked group
  const base = { rerun: true, streamSteps: 0, invalid: 0, keyChanges: 0, search: clean };
  const cases = [
    [{ ...base, rerun: false }, 'a first run or the Setup overview'],
    [{ ...base, streamSteps: 3 }, 'a Stream step (a period switch on a group)'],
    [{ ...base, invalid: 1 }, 'a blocked group'],
    [{ ...base, search: { ...clean, waiting: 2 } }, 'Search changes waiting'],
    [{ ...base, search: { ...clean, read: false } }, 'Search not read yet'],
    [{ ...base, search: { ...clean, mixed: true } }, 'two refresh periods running'],
  ];
  for (const [o, what] of cases) ok(U.nothingToDeploy(o) === false, `not "Nothing to deploy" with ${what}`);
}

/* ── FleetRunner onEnded: after a run that left nothing to Retry, not after a failed one ── */
{
  const step = (id) => ({ id, title: id, detail: id, run: async () => 'ok' });
  const steps = [step('g1/pack'), step('g1/commit')];
  const lanes = [{ id: 'g1', title: 'g1', steps }];
  const runOnce = async (nextState) => {
    globalThis.__plan = { nextState };
    globalThis.__capra = { modals: [] };
    let ended = 0;
    P.renderToStaticMarkup(P.h(P.FleetRunner, { lanes, steps, rows: [], open: true, onClose: () => {}, onEnded: () => { ended++; }, children: () => null }));
    await globalThis.__capra.modals.at(-1).onConfirm();
    return ended;
  };
  ok(await runOnce({ 'g1/pack': { s: 'done' }, 'g1/commit': { s: 'done' } }) === 1, 'a successful Deploy calls onEnded once (Setup: endRerun writes null to setup/guide)');
  ok(await runOnce({ 'g1/pack': { s: 'failed', msg: 'boom' }, 'g1/commit': { s: 'skipped' } }) === 0, 'a failed Deploy does not call onEnded: setup/guide stays, Retry stays in the guide');
}

/* ── Setup.tsx wiring ── */
{
  const setup = readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8');
  const runner = readFileSync(join(root, 'src/components/FleetRunner.tsx'), 'utf8');
  ok(/rerunFinal\(finalTarget\(guided, keysState\?\.sources, chosenNow, group\)/.test(setup), 'Setup: finalFor goes through rerunFinal');
  ok(/keyChangeLines\(keysState\.sources, chosenNow\)/.test(setup) && /keyChangeHead\(keyChanges\.length\), \.\.\.keyChanges, KEY_CHANGE_NOTE\]/.test(setup)
    && /\.\.\.keySection\]/.test(setup) && /notes=\{confirmLines\}/.test(setup), 'Setup: the Deploy confirmation carries the key-change section');
  ok(/<Button variant="primary" disabled>\{NOTHING_TO_DEPLOY\}<\/Button>/.test(setup), 'Setup: the Nothing to deploy button is disabled');
  ok(/onClick=\{\(\) => \{ endRerun\(\); go\('overview'\); \}\}>Finish<\/Button>/.test(setup), 'Setup: Finish ends the re-run and returns to the overview');
  ok(/onEnded=\{rerun \? endRerun : undefined\}/.test(setup), 'Setup: a run with nothing left to Retry ends the re-run');
  ok(/if \(!runEnded\(runLanes, runSteps, final\)\) return;\s*onEnded\?\.\(\);/.test(runner), 'FleetRunner: onEnded only after runEnded');
  ok(/demo \? \(\s*<div className="row">[\s\S]*?<Button variant="primary" disabled>Deploy<\/Button>/.test(runner), 'demo mode keeps Deploy disabled');
  const state = readFileSync(join(root, 'src/state.tsx'), 'utf8');
  ok(/kvPut\(GUIDE_KEY, null\)/.test(state) && !/kvDelete\(GUIDE_KEY/.test(state), 'endRerun writes null to setup/guide, never a DELETE');
}

console.log(fail ? `\n${fail} check(s) failed` : '\nAll re-run Deploy checks pass');
process.exit(fail ? 1 : 0);
