// T3: Check column shows keyVerdict.renamed, and the Sources summary sums it (spec 072 D5).
// Run: node scripts/test-identity-scan-renamed.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-renamed-'));
const bundle = (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [
    join(root, src), '--bundle', '--format=esm', `--outfile=${join(tmp, out)}`,
  ], { stdio: 'pipe' });
};
bundle('src/lib/identity.ts', 'identity.mjs');
bundle('src/lib/identityScan.ts', 'identityScan.mjs');
const I = await import(join(tmp, 'identity.mjs'));
const S = await import(join(tmp, 'identityScan.mjs'));

assert.equal(I.namesWouldChange(3), '3 names would change');
assert.equal(I.namesWouldChange(1), '1 name would change');
assert.equal(S.scanSummaryLine('3 of 4 finished', 3), '3 of 4 finished · 3 names would change');
assert.equal(S.scanSummaryLine('Captures 10 s from each of 2 sources, about 10 s', 0),
  'Captures 10 s from each of 2 sources, about 10 s');

const verdict = (renamed) => ({ verdict: { status: 'ok', current: { distinct: 1, ipShare: 0 }, renamed, why: '' }, samples: [] });
const rows = new Map([
  ['a', verdict(3)],
  ['b', verdict(0)],
  ['c', verdict(1)],
  ['d', { error: new Error('capture') }],
]);
assert.equal(S.scanRenamedTotal(rows), 4);
assert.equal(S.scanRenamedTotal([verdict(2), { error: new Error('x') }]), 2);

const page = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8');
const startKa = page.indexOf('function KeyAdvisor');
const id = startKa >= 0 ? page.slice(0, startKa) : page;
const tag = page.slice(page.indexOf('function CheckVerdictTag'), page.indexOf('const sampleFromRow'));
assert.match(tag, /verdict\.renamed > 0/, 'Check cell shows the renamed count only when it is greater than 0');
assert.match(tag, /namesWouldChange\(verdict\.renamed\)/, 'Check cell uses the D5 sentence (3 names would change)');
assert.match(id, /scanRenamedTotal\(scanResults\)/, 'the scan summary sums renamed across finished rows');
assert.match(id, /scanSummaryLine\(`\$\{scanProgress\.done\} of \$\{scanProgress\.total\} finished`, renamedTotal\)/,
  'the running summary line includes the renamed total');
assert.match(id, /scanSummaryLine\(scanEstimate\(srcs\.length\), renamedTotal\)/,
  'the idle summary line includes the renamed total after the check');

console.log('test-identity-scan-renamed: ok');
