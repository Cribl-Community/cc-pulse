// Tests for snapshot.ts newestRollCall (spec 076 D5).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rc-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/snapshot.ts'), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, 's.mjs')}`], { stdio: 'pipe' });
const S = await import(join(tmp, 's.mjs'));

const now = Date.UTC(2026, 11, 9, 12, 0, 0);
const h = 3600 * 1000;
const j = (correlationId, status, ago) => ({ correlationId, status, timeCreated: now - ago });
assert.equal(S.newestRollCall([], now), undefined);
assert.equal(S.newestRollCall([j('pulse_roll_call', 'failed', 27 * h)], now), undefined);
assert.equal(S.newestRollCall([j('pulse_other', 'failed', h)], now), undefined);
assert.deepEqual(
  S.newestRollCall([j('pulse_roll_call', 'failed', 20 * h), j('pulse_roll_call', 'completed', 3 * h), j('pulse_other', 'x', h)], now),
  { status: 'completed', createdS: (now - 3 * h) / 1000 });
// The picked job's error is carried into RollCallJob (review fix R1).
assert.deepEqual(
  S.newestRollCall([{ ...j('pulse_roll_call', 'failed', 2 * h), error: 'boom' }], now),
  { status: 'failed', createdS: (now - 2 * h) / 1000, error: 'boom' });
console.log('rollcall pick ok');
