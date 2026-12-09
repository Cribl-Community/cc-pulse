// Tests for snapshot.ts dailyGapText and its use in useSnapshotGap (spec 075 D6).
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-dg-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/snapshot.ts'), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, 's.mjs')}`], { stdio: 'pipe' });
const S = await import(join(tmp, 's.mjs'));

assert.ok(S.dailyGapText({ hour: 7, tz: 'Europe/Paris' }).includes('at 07:00 Europe/Paris.'));
assert.ok(S.dailyGapText({ hour: 7, minute: 5, tz: 'Europe/Paris' }).includes('07:05'));
assert.ok(S.dailyGapText({ hour: 7, tz: 'UTC' }).endsWith('A reload clears them.'));
const src = readFileSync(join(root, 'src/lib/snapshot.ts'), 'utf8');
assert.ok(!/^\s*import\s/m.test(src));
const hook = readFileSync(join(root, 'src/components/useSnapshotGap.tsx'), 'utf8');
assert.ok(hook.includes('dailyGapText(') && hook.includes("stateReason === 'empty'"));
console.log('daily-gap ok');
