// F3: warmupEndsS and the Alerts Learning notice. Source inspection + rollup import.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-warmup-notice-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/rollup.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'r.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const R = await import(join(tmp, 'r.mjs'));
assert.equal(R.warmupEndsS(1000, 86400), 86800, 'warmupEndsS(1000, 86400)');

// The history check's min can be days older than the bucket rollup_ok measures (LOOKBACK). After a hole that
// leaves the lookback empty, warmupEndsS of that older bucket is already past while rollup_ok stays false.
const now = 1_800_000_000;
const lookback = 86400;
const history = now - 50 * 3600;
// Review 3: buckets only older than the lookback = a rollup behind, not warming. No Learning time (a "now" would move
// forward on every check and never arrive).
assert.equal(R.warmupOldestS({ historyOldest: history, lookbackOldest: undefined, nowS: now, lookbackS: lookback }), undefined, 'empty lookback with older buckets: no Learning time');
const young = now - 10 * 3600;
assert.equal(R.warmupOldestS({ historyOldest: history, lookbackOldest: young, nowS: now, lookbackS: lookback }), young, 'a younger lookback bucket wins over the history min');
assert.ok(R.warmupEndsS(young, lookback) > now, 'alerts stay off until that lookback bucket ages');
const covered = now - lookback;
assert.equal(R.warmupOldestS({ historyOldest: now - 80 * 3600, lookbackOldest: covered, nowS: now, lookbackS: lookback }), covered, 'a full lookback uses its own oldest');
assert.ok(R.warmupEndsS(covered, lookback) < now, 'a full lookback is past the warm-up');
const hour = now - 3600;
assert.equal(R.warmupOldestS({ historyOldest: hour, lookbackOldest: hour, nowS: now, lookbackS: lookback }), hour, 'one young bucket is the lookback min');
assert.equal(R.warmupOldestS({ historyOldest: hour, lookbackOldest: undefined, nowS: now, lookbackS: lookback }), hour, 'a history min still inside the lookback is kept');
assert.equal(R.warmupOldestS({ nowS: now, lookbackS: lookback }), undefined, 'no buckets: nothing to announce');

const alerts = readFileSync(join(root, 'src/pages/Alerts.tsx'), 'utf8');
assert.match(alerts, /warmupEndsS/, 'Alerts.tsx calls warmupEndsS');
assert.match(alerts, /alerts start at/i, 'Alerts.tsx has the alerts-start sentence');
assert.match(alerts, /States are live.*no incident opens until then/i, 'Alerts.tsx has the states-are-live clause');
assert.match(alerts, /layout="inline".*appearance="info"|appearance="info".*layout="inline"/s, 'Alerts.tsx: inline info Alert');
assert.match(alerts, /warmupNotice = <div className="span-12"><Alert /, 'Alerts.tsx: the Learning notice spans the page grid');
assert.doesNotMatch(alerts, /loadRollupContext|runSearch/, 'Alerts.tsx does not call loadRollupContext or runSearch');

const health = readFileSync(join(root, 'src/components/HealthSection.tsx'), 'utf8');
assert.match(health, /warmupEndsS/, 'HealthSection.tsx calls warmupEndsS');
assert.match(health, /Learning until/i, 'HealthSection.tsx has the Learning until row');
assert.doesNotMatch(health, /loadRollupContext|runSearch/, 'HealthSection.tsx does not call loadRollupContext or runSearch');

const state = readFileSync(join(root, 'src/state.tsx'), 'utf8');
assert.match(state, /rollupOldestS/, 'state.tsx exposes rollupOldestS on the pulse context');
assert.match(state, /warmupOldestS\(\{[^}]*historyOldest:\s*oldestS[^}]*lookbackOldest:\s*num\(rows\[0\]\?\.lookback_oldest\)/s, 'state.tsx feeds the lookback min, not only the history min, to the Learning notice');
assert.match(state, /setRollupOldestS\(learningOldest\)/, 'state.tsx publishes the lookback oldest');
assert.match(state, /learningOldest = v\.use \? warmupOldest : v\.reason === 'empty' \? now : undefined/, 'Learning only on use or empty; empty counts from now, behind has none');
// Review 2: the notice is true only when the deployed pulse_state reads the rollup (raw has no rollup_ok).
assert.match(state, /rollupOldestS: effectiveRollup\(settings\) === 'auto' && stateReadsRollup \? rollupOldestS : undefined/, 'the Learning time is published only while pulse_state reads the rollup');
assert.match(state, /setStateReadsRollup\(cad\.snapshotJob === 'pulse_state' && saved \? viaRollup : undefined\)/, 'stateReadsRollup comes from the deployed pulse_state');
// Review 2: a primed but still empty rollup keeps the snapshot (states from the raw tail) instead of clearing Overview.
assert.match(state, /rollupOk: !!rollupUse\(s\) \|\| rollupWarming\(s\)/, 'a warming rollup does not reject the snapshot');
assert.match(state, /r\.v\.use === false && r\.v\.reason === 'empty'/, 'warming means the empty verdict only');
assert.doesNotMatch(state, /setRollupOldestS\(oldestS\)/, 'state.tsx does not publish the history-check oldest');
assert.match(state, /verdictRef\.current = \{ dataset: s\.dataset, v, oldestS \}/, 'history coverage still uses the history-check oldest');

const deploy = readFileSync(join(root, 'src/lib/deploy.ts'), 'utf8');
assert.match(deploy, /lookback_bucket = iff\(bucket >= now\(\) - \$\{lookbackS\}, bucket, null\)/, 'fetchRollupCheck measures buckets inside the lookback');
assert.match(deploy, /oldest=min\(bucket\), lookback_oldest=min\(lookback_bucket\)/, 'fetchRollupCheck keeps the history min and the lookback min');
assert.match(deploy, /rollupCheckEarliest\(s\)/, 'the history min still reaches back past the lookback');
// Review 2 (blocking): the deploy's context reads as far back as the rollup check, so a rollup stalled past the
// lookback reads as behind (raw, no prime) instead of empty (prime + rollup mode, alerts silenced).
const ctxFn = deploy.slice(deploy.indexOf('export async function loadRollupContext'), deploy.indexOf('export const rollupCheckEarliest'));
assert.match(ctxFn, /rollupCheckEarliest\(s\), 'now'/, 'loadRollupContext reads the rollup check window');
assert.doesNotMatch(ctxFn, /`-\$\{lookbackSeconds\(s\.learning\.LOOKBACK\)\}s`/, 'loadRollupContext no longer stops at the lookback');
console.log('test-warmup-notice: ok');