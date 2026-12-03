// Spec 072 F3: noSamplesText pack-aware empty copy.
// Run: node scripts/test-no-samples-text.mjs
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-nst-'));
const out = join(tmp, 'identity.mjs');
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/lib/identity.ts'), '--bundle', '--format=esm', `--outfile=${out}`,
], { stdio: 'pipe' });
const I = await import(out);

const base = { input: 'tcp:in_raw', durationS: 10 };

const t = (pack) => I.noSamplesText({ ...base, pack });
const live = (s) => {
  assert.ok(s.includes('tcp:in_raw'), 'mentions input');
  assert.ok(s.includes('10 s'), 'mentions duration');
  assert.ok(s.includes('Capture 25 s'), 'mentions Capture 25 s');
  assert.ok(s.includes('receiving data'), 'mentions receiving data');
  assert.ok(!s.includes('1.2 or later'), 'never says 1.2 or later');
  assert.ok(!s.includes('15 minutes'), 'live copy has no 15 minutes');
};

for (const pack of ['1.4.0', '1.10.0', undefined, 'not-a-version']) live(t(pack));

const old = t('1.3.0');
assert.ok(old.includes('15 minutes'), '1.3.0 mentions 15 minutes');
assert.ok(old.includes('3 samples per source'), '1.3.0 mentions samples per source');
assert.ok(old.includes('1.3.0'), '1.3.0 names pack version');
assert.ok(!old.includes('1.2 or later'));

const old12 = t('1.2.0');
assert.ok(old12.includes('1.2.0') && old12.includes('15 minutes'));

console.log('no-samples-text ok');