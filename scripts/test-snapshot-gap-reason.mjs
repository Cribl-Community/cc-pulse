// Tests for snapshot.ts dailyGapReason (spec 076 D).
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-gr-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/snapshot.ts'), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, 's.mjs')}`], { stdio: 'pipe' });
const S = await import(join(tmp, 's.mjs'));

const rc = { hour: 7, tz: 'UTC' };
const t = Date.UTC(2026, 11, 8, 7, 0, 30) / 1000;
assert.equal(S.dailyGapReason(rc, undefined), S.dailyGapText(rc));
assert.equal(S.dailyGapReason(rc, { status: 'failed', createdS: t, error: 'boom' }),
  'The daily count at 07:00 failed: boom. Compute now on the Overview loads the senders; a reload clears them. If it fails again, deploy Search from Setup.');
assert.equal(S.dailyGapReason(rc, { status: 'failed', createdS: t }),
  'The daily count at 07:00 failed. Compute now on the Overview loads the senders; a reload clears them. If it fails again, deploy Search from Setup.');
assert.ok(S.dailyGapReason(rc, { status: 'failed', createdS: t, error: 'x'.repeat(300) }).includes(`: ${'x'.repeat(160)}.`));
assert.equal(S.dailyGapReason(rc, { status: 'completed', createdS: t }),
  'The daily count ran at 07:00 but saved no senders. Compute now on the Overview loads them; a reload clears them.');
assert.equal(S.dailyGapReason(rc, { status: 'running', createdS: t }),
  'The daily count started at 07:00 and has not finished. Reload in a few minutes.');
assert.ok(S.dailyGapReason({ hour: 7, tz: 'Europe/Paris' }, { status: 'running', createdS: t }).includes('at 08:00'));
assert.ok(S.dailyGapReason(rc, { status: 'running', createdS: Date.UTC(2026, 11, 8, 0, 5) / 1000 }).includes('at 00:05'));
assert.ok(!/^\s*import\s/m.test(readFileSync(join(root, 'src/lib/snapshot.ts'), 'utf8')));
console.log('snapshot-gap-reason ok');
