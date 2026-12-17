// Spec 084 D11a/D11b foundations: the seen dataset constants and the pulse_seen cadence.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'seen-cad-'));
const bundle = async (src, name) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, name)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, name));
};
const R = await bundle('src/lib/rollup.ts', 'r.mjs');
const C = await bundle('src/lib/cadence.ts', 'c.mjs');
const K = await bundle('src/lib/kql.ts', 'k.mjs');

let fail = 0;
const t = (msg, fn) => { let r; try { r = fn(); } catch (e) { r = `threw ${e.message}`; } if (r !== true) { fail++; console.log(`FAIL ${msg}`, r === false ? '' : r); } else console.log(`ok ${msg}`); };

t('seenDataset', () => R.seenDataset('pulse_metrics') === 'pulse_metrics_seen');
t('SEEN_READ_S is 74 h', () => R.SEEN_READ_S === 266400);
t('seenReadClause: _time filter right after dataset=', () =>
  R.seenReadClause('pulse_metrics') === 'dataset="pulse_metrics_seen" | where _time >= now() - 266400');

const rc = { hour: 7, minute: 0, tz: 'UTC' };
for (const l of ['standard', 'fast', 'hourly', 'sixhourly'])
  t(`pulse_seen cron on ${l}`, () => C.cadenceOf(l, rc).crons.pulse_seen === '20 7 * * *');
t('pulse_seen cron on daily is h + 3', () => C.cadenceOf('daily', rc).crons.pulse_seen === '20 10 * * *');
t('pulse_seen on daily wraps past midnight', () => C.cadenceOf('daily', { hour: 22, minute: 30, tz: 'UTC' }).crons.pulse_seen === '20 1 * * *');
t('default roll-call hour 6 (7 on sixhourly)', () => C.cadenceOf('fast').crons.pulse_seen === '20 6 * * *' && C.cadenceOf('sixhourly').crons.pulse_seen === '20 7 * * *');
t('runsPerDay + 1', () => {
  const r = Object.fromEntries(C.LOADS.map((l) => [l, C.cadenceOf(l).runsPerDay]));
  return JSON.stringify(r) === JSON.stringify({ standard: 1753, fast: 601, hourly: 146, sixhourly: 46, daily: 2 }) || JSON.stringify(r);
});
t('ACCURACY_LABEL.daily', () => C.ACCURACY_LABEL.daily === 'Seen today or not');

// withPeriodSince never adds `_time >= P` to a _seen read.
t('periodSince leaves a _seen read alone', () => {
  const s = { dataset: 'pulse_metrics', learning: { LOOKBACK: '-24h', GRACE_S: 0 }, notify: {}, rollup: 'auto', searchLoad: 'fast', periodSince: 1700000000 };
  const defs = K.savedSearches(s);
  return defs.every((d) => !/dataset="pulse_metrics_seen"[^\n]*\n\s*\|\s*where\s+_time\s*>=\s*1700000000/.test(d.query));
});

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('test-seen-cadence: all passed');
