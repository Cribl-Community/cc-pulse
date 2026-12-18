// R2 (spec 090 A2/B3): the rules later plans write reach Setup's in-memory window, and a stale window never wipes the
// rules KV setup/listen holds for other groups. Run: node scripts/test-setup-window-rules.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-win-rules-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, src), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, out)}`,
  '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
build('src/lib/deploy.ts', 'deploy.mjs');
build('src/lib/settings.ts', 'settings.mjs');
build('src/lib/keyProbe.ts', 'probe.mjs');
build('src/lib/listenStep.ts', 'listen.mjs');
const D = await import(join(tmp, 'deploy.mjs'));
const { DEFAULT_SETTINGS } = await import(join(tmp, 'settings.mjs'));
const P = await import(join(tmp, 'probe.mjs'));
const L = await import(join(tmp, 'listen.mjs'));
rmSync(tmp, { recursive: true, force: true });

globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/' };
const store = { 'keys/04-2025': { 'tcp:in_pan': 'csv:2 | ip' }, 'keys/wg-dc': { 'syslog:in_custom': 'json:host' } };
globalThis.fetch = async (url, init) => {
  const method = (init && init.method) || 'GET';
  const u = String(url);
  const body = init && init.body != null ? String(init.body) : '';
  const kv = u.split('/kvstore/')[1];
  if (kv && method === 'GET') return kv in store ? new Response(JSON.stringify(store[kv]), { status: 200 }) : new Response('', { status: 404 });
  if (kv && method === 'PUT') { store[kv] = JSON.parse(body); return new Response('{}', { status: 200 }); }
  if (u.includes('/version/commit')) return new Response('{"items":[{"commit":"abcdef123456"}]}', { status: 200 });
  if (method === 'GET') return new Response('{"items":[]}', { status: 200 });
  return new Response('{}', { status: 200 });
};
const run = async (steps) => { for (const s of steps.filter((x) => x.id.startsWith('probe-vars-') || x.id === 'listen-window')) await s.run(); };

// Setup's Listen on two groups: KV setup/listen holds both groups' rules.
const targets = [{ group: '04-2025', inputs: ['tcp:in_pan'] }, { group: 'wg-dc', inputs: ['syslog:in_custom'] }];
await run(D.setupListenPlan(targets, DEFAULT_SETTINGS, L.newListenWindow(1000, targets.map((t) => t.group))));
const dcRules = P.probeRulesFor(store['keys/wg-dc'], []);
assert.deepEqual(store['setup/listen'].rules['wg-dc'], dcRules);

// A stale in-memory window (no rules) for the same listen.
const stale = { startS: 1000, endS: 1300, groups: ['04-2025', 'wg-dc'] };

// "Use this rule" on 04-2025: probeRulePlan hands back the record it saved and keeps wg-dc's rules.
let got = null;
await run(D.probeRulePlan('04-2025', ['json:mine'], { window: stale, nowS: 1100, onWindow: (w) => { got = w; } }));
const mine = P.probeRulesFor(store['keys/04-2025'], ['json:mine']);
assert.deepEqual(store['setup/listen'].rules['04-2025'], mine, 'the new rules are saved');
assert.deepEqual(store['setup/listen'].rules['wg-dc'], dcRules, 'a stale window does not wipe the other group\'s rules');
assert.equal(store['setup/listen'].endS, 1300, 'the end is kept');
assert.deepEqual(got, store['setup/listen'], 'onWindow receives the saved record');

// B3: with that window in memory, the rule just picked shows Not measured yet until a read has probe rows for it.
const totals = [{ worker_group: '04-2025', input: 'tcp:in_pan', events: 600, slots: 2, asset_src: 'ip' }];
const rows = [{ worker_group: '04-2025', input: 'tcp:in_pan', rule: 'ip', senders: 4, events: 600, sender_slots: 8, port_values: 0, ip_values: 4 }];
const pending = { '04-2025': ['json:mine'] };
const opt = (rws, rule) => P.sourceKeys(rws, totals, {}, [], true, { picks: { '04-2025/tcp:in_pan': 'json:mine' }, probed: P.probedRules(got.rules, pending, rws) })[0]
  .options.find((o) => o.rule === rule);
assert.equal(opt(rows, 'json:mine')?.measured, false, 'picked in the drawer, no probe rows yet: not measured');
assert.equal(opt(rows, 'ip')?.measured, true, 'a rule the listen probed stays measured');
const later = [...rows, { ...rows[0], rule: 'json:mine', senders: 3 }];
assert.equal(opt(later, 'json:mine')?.measured, true, 'probe rows for it: measured');
assert.equal(P.probedRules(undefined, pending, rows), undefined, 'a window without rules stays "unknown"');
assert.deepEqual(P.probedRules(got.rules, pending, rows)['wg-dc'], dcRules, 'other groups untouched');

// "Listen 10 min more" with a stale window: the record it saves keeps every group's rules and is handed back.
got = null;
await run(D.extendPlan(['04-2025'], { window: stale, nowS: 1100, extra: { '04-2025': ['json:mine'] }, onWindow: (w) => { got = w; } }));
assert.equal(store['setup/listen'].endS, 1900, 'extended by 10 min');
assert.deepEqual(store['setup/listen'].rules, { '04-2025': mine, 'wg-dc': dcRules }, 'extend keeps the other group\'s rules');
assert.deepEqual(got, store['setup/listen'], 'onWindow receives the extended record');

// The UI hands those records to Setup's window.
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const code = (f) => strip(readFileSync(join(root, f), 'utf8'));
assert.ok(/probeRulePlan\([^;]*onWindow: onWin/.test(code('src/components/SetupKeyDrawer.tsx')), 'the drawer passes onWin to probeRulePlan');
const keysSrc = code('src/components/SetupKeys.tsx');
assert.ok(/<SetupKeyDrawer[^>]*onWin=\{onWin\}/.test(keysSrc), 'SetupKeys gives the drawer onWin');
assert.ok(/probed: probedRules\(win\.rules, pending, rows, \{ since: pendingAt \}\)/.test(keysSrc) && /setPending\(/.test(keysSrc), 'SetupKeys holds drawer rules as pending');
const listen = code('src/components/SetupListen.tsx');
assert.ok(/extendPlan\(groups, \{[^}]*onWindow:/.test(listen) && /extended\.w \?\?/.test(listen), 'SetupListen goes on with the window extendPlan saved');
console.log('test-setup-window-rules: ok');
