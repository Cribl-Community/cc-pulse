// Spec 089 outside-review fixes: a no-used source's key change is listed, and the Sender keys step drops a first-run window.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(join(tmpdir(), 'pulse-rerun089-'));
const load = async (name) => {
  const out = join(dir, `${name}.mjs`);
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, `src/lib/${name}.ts`), '--bundle', '--platform=node', '--format=esm', '--log-level=error', `--outfile=${out}`], { stdio: 'inherit' });
  return import(out);
};
let K;
try { K = await load('keysStep'); } finally { rmSync(dir, { recursive: true, force: true }); }

let fail = 0;
const ok = (c, msg) => { if (!c) fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}`); };
const J = JSON.stringify;

const src = (g, i, used, current, recommended) => ({ worker_group: g, input: i, used, current, recommended, options: [] });
const noUsed = src('g1', 'http:in_c', '', 'auto', 'json:origin.node');
const sameRule = src('g1', 'http:in_d', '', 'json:origin.node', 'json:origin.node');
const changed = src('g1', 'syslog:in_fw', 'host', 'host', 'json:origin.node');
const kept = src('g2', 'tcp:in_b', 'ip', 'ip', 'ip');

const chosen = K.chosenKeys([noUsed, sameRule, changed, kept], {}, true);
ok(chosen['g1/http:in_c'] === 'json:origin.node', 'a no-used source preselects its recommendation in a re-run');
const lines = K.keyChangeLines([noUsed, sameRule, changed, kept], chosen);
ok(J(lines) === J(['g1/http:in_c: auto \u2192 json:origin.node']), `a no-used source is listed against today's rule (got ${J(lines)})`);
ok(K.keyChangeLines([sameRule], { 'g1/http:in_d': 'json:origin.node' }).length === 0, 'a no-used source whose rule is already today\'s is not listed');
ok(J(K.keyChangeLines([changed], { 'g1/syslog:in_fw': 'json:origin.node' })) === J(['g1/syslog:in_fw: host \u2192 json:origin.node']), 'a used source still lists used → chosen');

const final = { keys: { 'http:in_c': 'json:origin.node' } };
ok(K.rerunFinal(final, { rerun: true, deployed: true, group: 'g1', sources: [noUsed], chosen }) === final,
  'rerunFinal keeps the final plan when the only change is a no-used source, so the listed change is deployed');
ok(K.rerunFinal(final, { rerun: true, deployed: true, group: 'g2', sources: [kept], chosen: { 'g2/tcp:in_b': 'ip' } }) === undefined,
  'an unchanged deployed group still has no final plan');

const setup = readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8');
const keysTag = setup.slice(setup.indexOf('<SetupKeys '), setup.indexOf('<SetupKeys ') + 600);
ok(/const keysWin = rerun \? rerunWin\(listenWin, rerun\.startedAt\) : listenWin/.test(setup), 'Setup drops a first-run window for the Sender keys step');
ok(/readKeysWin = \(\) => readListenWin\(\)\.then\(\(w\) => \(rerun \? rerunWin\(w, rerun\.startedAt\) : w\)\)/.test(setup), 'the keys step\'s KV read is filtered the same way');
ok(/win=\{keysWin\}/.test(keysTag) && /readWin=\{readKeysWin\}/.test(keysTag) && /listenGroups\(keysWin,/.test(keysTag), 'SetupKeys gets the filtered window and read');

if (fail) { console.error(`${fail} failed`); process.exit(1); }
console.log('all passed');
