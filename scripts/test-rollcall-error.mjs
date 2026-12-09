// Review fix R1 (spec 076 D5, T0-2): a failed roll call's error reaches dailyGapReason in the real path,
// listScheduledJobs -> newestRollCall -> dailyGapReason, not only when a test hands it a RollCallJob.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rce-'));
const bundle = (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, out));
};
const S = await bundle('src/lib/snapshot.ts', 's.mjs');
const D = await bundle('src/lib/healthData.ts', 'd.mjs');

const now = Date.UTC(2026, 11, 9, 12, 0, 0);
const at7 = Date.UTC(2026, 11, 9, 7, 0, 0);
const rc = { hour: 7, tz: 'UTC' };
const tail = '. Compute now on the Overview loads the senders; a reload clears them. If it fails again, deploy Search from Setup.';
const getOf = (rows) => async () => ({ items: rows });
const pipeline = async (rows) => S.dailyGapReason(rc, S.newestRollCall(await D.listScheduledJobs(getOf(rows)), now));

// The error each field of the jobs response carries, in the order the diagnostics bundle reads them.
for (const [label, extra, want] of [
  ['error', { error: 'Search timed out' }, 'Search timed out'],
  ['errorMessage', { errorMessage: 'Dataset not found' }, 'Dataset not found'],
  ['stats.error', { stats: { error: 'Out of memory' } }, 'Out of memory'],
  ['statusMessage', { statusMessage: 'Cancelled by user' }, 'Cancelled by user'],
  ['error before errorMessage', { error: 'first', errorMessage: 'second' }, 'first'],
]) {
  const rows = [{ correlationId: 'pulse_roll_call', status: 'failed', timeCreated: at7, ...extra }];
  const jobs = await D.listScheduledJobs(getOf(rows));
  assert.equal(jobs[0].error, want, `listScheduledJobs keeps ${label}`);
  assert.equal(S.newestRollCall(jobs, now)?.error, want, `newestRollCall keeps ${label}`);
  assert.equal(await pipeline(rows), `The daily count at 07:00 failed: ${want}${tail}`, `failed text names the ${label}`);
}

// A long error is cut at 160 in the real path too.
const long = 'y'.repeat(300);
assert.equal(await pipeline([{ correlationId: 'pulse_roll_call', status: 'failed', timeCreated: at7, error: long }]),
  `The daily count at 07:00 failed: ${'y'.repeat(160)}${tail}`);

// No error on the row: no error field anywhere, and the text without ': <error>'.
const bare = [{ correlationId: 'pulse_roll_call', status: 'failed', timeCreated: at7, error: '' }];
const bareJobs = await D.listScheduledJobs(getOf(bare));
assert.equal('error' in bareJobs[0], false);
assert.deepEqual(S.newestRollCall(bareJobs, now), { status: 'failed', createdS: at7 / 1000 });
assert.equal(await pipeline(bare), `The daily count at 07:00 failed${tail}`);

// The newest job's error is the one shown, not an older failure's.
assert.equal(await pipeline([
  { correlationId: 'pulse_roll_call', status: 'failed', timeCreated: at7 - 86400e3 + 3600e3, error: 'old cause' },
  { correlationId: 'pulse_roll_call', status: 'failed', timeCreated: at7, error: 'new cause' },
]), `The daily count at 07:00 failed: new cause${tail}`);

console.log('rollcall error ok');
