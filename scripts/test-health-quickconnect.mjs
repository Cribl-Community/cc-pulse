// Spec 086 F5: the stream.quickconnect health row. Run: node scripts/test-health-quickconnect.mjs
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'hqc-'));
const out = join(tmp, 'h.mjs');
await build({ entryPoints: [join(root, 'src/lib/health.ts')], outfile: out, bundle: true, format: 'esm', platform: 'node', logLevel: 'silent' });
const H = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });

let fail = 0;
const ok = (c, msg) => { console.log(`${c ? '✔' : '✘'} ${msg}`); if (!c) fail++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const qc = (id, extra = {}) => ({ id, type: 'http', sendToRoutes: false, connections: [{ output: 'o' }], ...extra });
const fix = (g) => ({ label: 'Open sources', to: `/settings/setup?sourcesOf=${g}` });
const row = (g, status, detail, f) => ({ id: `stream.quickconnect.${g}`, lane: 'stream', status, title: `QuickConnect on ${g}`, detail, ...(f ? { fix: fix(g) } : {}) });
const chk = (name, got, want) => ok(eq(got, want), `${name}${eq(got, want) ? '' : ' got ' + JSON.stringify(got)}`);

chk('ok: none', H.quickConnectCheck('g', { data: [{ id: 'a', type: 'http' }] }), row('g', 'ok', 'No source on g uses QuickConnect.'));
chk('ok: disabled ignored', H.quickConnectCheck('g', { data: [qc('a', { disabled: true })] }), row('g', 'ok', 'No source on g uses QuickConnect.'));
chk('warn 1', H.quickConnectCheck('g', { data: [qc('a')] }), row('g', 'warn', '1 source on g uses QuickConnect and bypasses Routes: http:a.', true));
chk('warn 2', H.quickConnectCheck('g', { data: [qc('a'), qc('b')] }), row('g', 'warn', '2 sources on g use QuickConnect and bypass Routes: http:a, http:b.', true));
chk('warn 5', H.quickConnectCheck('g', { data: ['a', 'b', 'c', 'd', 'e'].map((i) => qc(i)) }), row('g', 'warn', '5 sources on g use QuickConnect and bypass Routes: http:a, http:b, http:c …and 2 more.', true));
chk('unknown error', H.quickConnectCheck('g', { error: 'boom' }), row('g', 'unknown', 'Not checked: the request failed (boom).'));
chk('unknown missing', H.quickConnectCheck('g', undefined), row('g', 'unknown', 'Not checked: the inputs are not loaded.'));

const base = { nowMs: 1, groups: [{ id: 'g1', deployed: true }, { id: 'g2', deployed: false }], inputs: { g1: { data: [qc('a')] } } };
chk('healthChecks: one row for the deployed group only', H.healthChecks(base).filter((c) => c.id.startsWith('stream.quickconnect')).map((c) => c.id), ['stream.quickconnect.g1']);
ok(H.healthChecks({ ...base, inputs: {} }).filter((c) => c.id.startsWith('stream.quickconnect')).every((c) => c.status === 'unknown'), 'no slot: unknown, never fail');

const hd = readFileSync(join(root, 'src/lib/healthData.ts'), 'utf8');
ok(/system\/inputs/.test(hd) && /\binputs\b/.test(hd), 'healthData.ts fills inputs');
const pol = readFileSync(join(root, 'config/policies.yml'), 'utf8');
ok(/\/m\/\*\/system\/inputs'/.test(pol), 'the inputs GET is already granted');

process.exit(fail ? 1 : 0);
