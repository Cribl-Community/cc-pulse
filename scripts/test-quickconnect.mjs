// Spec 086 F1: pure QuickConnect helpers. Run: node scripts/test-quickconnect.mjs
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'qc-'));
const out = join(tmp, 'qc.mjs');
await build({ entryPoints: [join(root, 'src/lib/quickConnect.ts')], outfile: out, bundle: true, format: 'esm', platform: 'node', logLevel: 'silent' });
const m = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });

let fail = 0;
const ok = (c, msg) => { console.log(`${c ? '✔' : '✘'} ${msg}`); if (!c) fail++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const api = readFileSync(join(root, 'src/lib/api.ts'), 'utf8');
ok(/sendToRoutes\?: boolean/.test(api) && /connections\?: \{ output\?: string; pipeline\?: string \}\[\]/.test(api), 'Input has the two optional fields');

const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/086/inputs-quickconnect.json'), 'utf8'));
const def = fx.groups.default;
const qc = def.filter((i) => !i.disabled && m.isQuickConnect(i));
ok(eq(qc.map((i) => `${i.type}:${i.id}`), ['syslog:firewall_syslog']), 'default: only syslog:firewall_syslog');
ok(eq(m.quickConnectOutputs(qc[0]), ['firewall_logs']), 'outputs firewall_logs');
const sp = def.find((i) => i.type === 'splunk' && i.id === 'in_splunk_tcp');
ok(sp && !m.isQuickConnect(sp), 'splunk:in_splunk_tcp is not QuickConnect');
ok(!m.isQuickConnect({}) && !m.isQuickConnect({ sendToRoutes: null }) && !m.isQuickConnect({ sendToRoutes: true }) && !m.isQuickConnect({ sendToRoutes: 'false' }) && m.isQuickConnect({ sendToRoutes: false }), 'isQuickConnect is strict');
ok(eq(m.quickConnectOutputs({ id: 'a', type: 't', connections: [{ output: 'b' }, { output: '' }, { pipeline: 'p' }, { output: 'a' }, { output: 'b' }] }), ['b', 'a']), 'outputs distinct, non-empty, ordered');
ok(m.quickConnectLabel({ type: 'syslog', id: 'x' }) === 'syslog:x · QuickConnect', 'label');
const t = "Sends straight to A, B and bypasses Routes, so Pulse can't see it. To watch it, first add a Route in Stream that sends it to the same Destinations, then switch the source to Routes (Connected Destinations → Send to Routes), then commit and deploy.";
ok(m.quickConnectText(['A', 'B']) === t, 'text with outputs');
ok(m.quickConnectText([]) === t.replace('A, B', 'its Destinations'), 'text with no outputs');
ok(m.everyExceptText(0) === undefined && m.everyExceptText(1) === 'Watches every source except 1 on QuickConnect' && m.everyExceptText(2) === 'Watches every source except 2 on QuickConnect', 'everyExceptText');

const inputs = [{ id: 'q', type: 'syslog', sendToRoutes: false, connections: [{ output: 'o' }] }, { id: 'r', type: 'http', sendToRoutes: true }];
const srcs = [{ id: 'q', type: 'syslog', picked: true }, { id: 'r', type: 'http', picked: true }, { id: 'q', type: 'http', picked: true }];
const snap = JSON.stringify(inputs);
const res = m.markQuickConnect(srcs, inputs);
ok(res[0].locked === true && res[0].picked === false && eq(res[0].quickConnect, ['o']), 'QuickConnect source locked, unpicked');
ok(eq(res[1], srcs[1]) && eq(res[2], srcs[2]) && !('quickConnect' in res[1]), 'others unchanged (type and id both match)');
ok(JSON.stringify(inputs) === snap && srcs[0].picked === true, 'inputs not mutated');

ok(eq(m.nowQuickConnect(['syslog:q', 'http:r', 'x:y'], inputs), ['syslog:q']), 'nowQuickConnect');
ok(eq(m.nowQuickConnect(['syslog:q'], [{ ...inputs[0], disabled: true }]), []), 'disabled input ignored');
ok(eq(m.nowQuickConnect(undefined, inputs), []), 'undefined prev → []');
ok(m.WAS_WATCHED === 'was watched, now QuickConnect', 'WAS_WATCHED');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('test-quickconnect: ok');
