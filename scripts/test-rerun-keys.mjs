// Spec 089: per-group listen mode and re-run sender key helpers, run on the real src/lib files.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(join(tmpdir(), 'pulse-rerunkeys-'));
const load = async (name) => {
  const out = join(dir, `${name}.mjs`);
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, `src/lib/${name}.ts`), '--bundle', '--platform=node', '--format=esm', '--log-level=error', `--outfile=${out}`], { stdio: 'inherit' });
  return import(out);
};
let L, K;
try { L = await load('listenStep'); K = await load('keysStep'); } finally { rmSync(dir, { recursive: true, force: true }); }

let fail = 0;
const ok = (c, msg) => { if (!c) fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}`); };
const J = JSON.stringify;

ok(L.startModeOf('g1', ['g1']) === 'measure' && L.startModeOf('g2', ['g1']) === 'listen' && L.startModeOf('g2', []) === 'listen', 'startModeOf');
ok(L.listenWhat('g1', ['g1']) === 'probe only' && L.listenWhat('g2', ['g1']) === 'installs the pack and route', 'listenWhat');

const src = (g, i, used, recommended) => ({ worker_group: g, input: i, used, recommended, options: [] });
const a = src('g1', 'syslog:in_fw', 'host', 'json:origin.node');
const none = src('g1', 'x', undefined, 'json:origin.node');
const same = src('g1', 'y', 'host', 'host');
ok(K.preselected(a, true) === 'host' && K.preselected(a, false) === 'json:origin.node' && K.preselected(none, true) === 'json:origin.node', 'preselected');
const id = 'g1/syslog:in_fw';
ok(J(K.chosenKeys([a], {})) === J({ [id]: 'json:origin.node' }), 'chosenKeys without rerun is unchanged');
ok(J(K.chosenKeys([a], {}, true)) === J({ [id]: 'host' }), 'chosenKeys rerun preselects used');
ok(J(K.chosenKeys([a], { [id]: 'ip' }, true)) === J({ [id]: 'ip' }), 'a pick wins');
ok(K.rerunNote(a) === 'Today Pulse uses `host`. Pick `json:origin.node` to switch.', 'rerunNote differs');
ok(K.rerunNote(same) === undefined && K.rerunNote(none) === undefined, 'rerunNote undefined when same or no used');
const b = src('g2', 'tcp:in_b', 'ip', 'ip');
ok(J(K.keyChangeLines([a, b, same], { [id]: 'json:origin.node', 'g2/tcp:in_b': 'ip', 'g1/y': 'host' })) === J(['g1/syslog:in_fw: host \u2192 json:origin.node']), 'keyChangeLines');
ok(K.keyChangeHead(1) === '1 source changes its sender key' && K.keyChangeHead(3) === '3 sources change their sender key', 'keyChangeHead');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all passed');
