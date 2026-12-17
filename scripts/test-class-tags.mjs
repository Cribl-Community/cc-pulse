// Tests for classTagLabel in src/lib/classRules.ts (spec 079 F11).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(mkdtempSync(join(tmpdir(), 'pulse-ct-')), 'c.mjs');
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/classRules.ts'), '--bundle', '--format=esm', `--outfile=${out}`], { stdio: 'pipe' });
const { classTagLabel } = await import(out);

assert.equal(classTagLabel({ alert: false, waitS: 0 }), 'Not alerted');
assert.equal(classTagLabel({ alert: false, waitS: 432000 }), 'Not alerted');
assert.equal(classTagLabel({ alert: true, waitS: 432000 }), 'Alerts after 5 d');
assert.equal(classTagLabel({ alert: true, waitS: 0 }), '');
assert.equal(classTagLabel({ alert: true, waitS: 3600 }), '');
console.log('test-class-tags: ok');
