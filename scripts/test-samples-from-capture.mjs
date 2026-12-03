// Unit tests for samplesFromCapture in src/lib/identity.ts (spec 071 F2)
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-sfc-'));
const out = join(tmp, 'identity.mjs');
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/lib/identity.ts'), '--bundle', '--format=esm', `--outfile=${out}`,
], { stdio: 'pipe' });
const I = await import(out);

const pan = readFileSync(join(root, 'scripts/fixtures/capture-pan-071.ndjson'), 'utf8')
  .trim()
  .split('\n')
  .map((l) => JSON.parse(l));
const sm = I.samplesFromCapture(pan);

assert.equal(sm.length, 24);
assert.equal(sm[0].raw, pan[0]._raw);
assert.equal(sm[0].src_ip, '10.20.0.10');
const f0 = sm[0].fields;
assert.equal(f0.host, 'localhost');
assert.equal(f0.sourcetype, 'pan:traffic');
for (const k of Object.keys(f0)) {
  assert.ok(!k.startsWith('__'));
  assert.ok(!['_raw', '_time', 'cribl_breaker', 'cribl_pipe'].includes(k));
}

const ipv6 = I.samplesFromCapture([{ _raw: '[x]', __srcIpPort: '[fe80::1]:514' }]);
assert.equal(ipv6[0].src_ip, 'fe80::1');

const ranked = I.candidates(sm);
const top = ranked[0]?.score;
const c2 = ranked.find((c) => c.spec === 'csv:2')?.score;
assert.ok(top !== undefined && c2 === top, `csv:2 must hold top score (top ${ranked[0]?.spec} ${top}, csv:2 ${c2})`);