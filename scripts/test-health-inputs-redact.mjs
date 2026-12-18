// Spec 086 review fix: HealthInput.inputs (written into the diagnostics bundle's health.json) carries only the fields
// the QuickConnect check reads, never a source's auth, TLS or bucket settings. Run: node scripts/test-health-inputs-redact.mjs
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-health-redact-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/healthData.ts'), '--bundle', '--format=esm', '--platform=node',
  `--outfile=${join(tmp, 'hd.mjs')}`, '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/' };
const H = await import(join(tmp, 'hd.mjs'));
rmSync(tmp, { recursive: true, force: true });

const raw = {
  id: 'in_s3', type: 's3', disabled: false, sendToRoutes: false,
  connections: [{ output: 's3_archive', pipeline: 'main', extra: 'x' }, 'junk'],
  awsSecretKey: 'SECRET-1', awsApiKey: 'AKIA-2', assumeRoleArn: 'arn:aws:iam::1:role/r', bucket: 'customer-bucket',
  tls: { passphrase: 'SECRET-3', privKeyPath: '/k' }, authToken: 'SECRET-4', host: '10.0.0.1',
};
assert.deepEqual(H.inputForHealth(raw), { id: 'in_s3', type: 's3', sendToRoutes: false, connections: [{ output: 's3_archive', pipeline: 'main' }, {}] },
  'inputForHealth keeps id, type, disabled, sendToRoutes and connections output/pipeline only');
assert.deepEqual(H.inputForHealth({ id: 'a', type: 'syslog', disabled: true }), { id: 'a', type: 'syslog', disabled: true }, 'a plain source');

const get = async (p) => {
  if (p === '/m/g1/system/inputs') return { items: [raw] };
  throw new Error(`404 ${p}`);
};
const hi = await H.loadHealthInput({ nowMs: 0, groups: [{ id: 'g1', deployed: true }], targets: [], routeTargets: [], email: '' }, get);
const text = JSON.stringify(hi.inputs);
assert.ok(hi.inputs?.g1 && 'data' in hi.inputs.g1, 'the inputs slot is loaded');
for (const s of ['SECRET', 'AKIA', 'arn:aws', 'customer-bucket', 'passphrase', '10.0.0.1']) assert.ok(!text.includes(s), `HealthInput.inputs has no ${s}`);
console.log('test-health-inputs-redact: ok');
