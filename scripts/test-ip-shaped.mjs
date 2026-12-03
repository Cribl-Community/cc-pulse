// Spec 072 F1: isIpShaped and sourceIdentity D2 (src/lib/identity.ts)
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-ip-'));
const out = join(tmp, 'identity.mjs');
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/lib/identity.ts'), '--bundle', '--format=esm', `--outfile=${out}`,
], { stdio: 'pipe' });
const I = await import(out);

const yes = [
  '10.1.2.3', '10.1.2.3:514', '2001:db8::7', '[2001:db8::7]:5514', '::ffff:10.0.0.1', '::1',
  '::', '[::]:443',
  '2001:0db8:0000:0000:0000:0000:0000:0001',
  '0:0:0:0:0:ffff:10.0.0.1',
  '2001:db8::10.0.0.1', '64:ff9b::192.0.2.1', '[2001:db8::10.0.0.1]:5514',
  '::10.0.0.1', '1:2:3:4:5::10.0.0.1',
];
for (const v of yes) assert.equal(I.isIpShaped(v), true, `isIpShaped(${v})`);

const no = [
  'fw-par-01', '007200001234', '1fw-par', '999.1.1.1', '10.1.2',
  '00:50:56:ab:cd:ef', '00:50:56:AB:CD:EF', '2001:db8:7',
  ':::', '1::2::3', '1:2:3:4:5:6::10.0.0.1', '2001:db8::256.0.0.1',
];
for (const v of no) assert.equal(I.isIpShaped(v), false, `isIpShaped(${v})`);
assert.equal(I.isIpShaped(42), false);
assert.equal(I.isIpShaped(null), false);

const allIp = I.sourceIdentity([{ asset: '10.0.0.1', key_src: 'host' }, { asset: '10.0.0.2', key_src: 'host' }]);
assert.equal(allIp.health, 'fallback');
assert.equal(
  allIp.why,
  'Cribl put the sending IP in `host` (raw TCP and UDP sources do this). Relays, NAT and load balancers can hide or merge senders. Check this source to see if the events name them.',
);

const mixed = I.sourceIdentity([
  { asset: '10.0.0.1', key_src: 'host' },
  { asset: 'web-01', key_src: 'host' },
  { asset: 'web-02', key_src: 'host' },
]);
assert.equal(mixed.health, 'strong');
assert.match(mixed.why, /1/);
assert.match(mixed.why, /IP address/);

const twoIp = I.sourceIdentity([
  { asset: '10.0.0.1', key_src: 'host' },
  { asset: '10.0.0.2', key_src: 'host' },
  { asset: 'web-01', key_src: 'host' },
]);
assert.equal(twoIp.health, 'strong');
assert.match(twoIp.why, /IP addresses/);

const named = I.sourceIdentity([{ asset: 'web-01', key_src: 'host' }, { asset: 'web-02', key_src: 'host' }]);
assert.equal(named.health, 'strong');
assert.ok(!/IP address/.test(named.why));

const byIp = I.sourceIdentity([{ asset: '10.0.0.1', key_src: 'ip' }, { asset: '10.0.0.2', key_src: 'ip' }]);
assert.equal(byIp.health, 'fallback');
assert.match(byIp.why, /sender IP only/);

const none = I.sourceIdentity([{ asset: '(source)', key_src: 'none' }]);
assert.equal(none.health, 'source');

const loop = I.sourceIdentity([{ asset: '127.0.0.1', key_src: 'host' }]);
assert.equal(loop.health, 'weak');

console.log('test-ip-shaped: ok');