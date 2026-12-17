// Spec 083 T8: after a switch to Every hour / Every 6 hours at P (settings.periodSince) the new _15m / _1h rollup
// counts as ready from P. Before the fix rollup_ok (kql.ts rollupFlag) and rollupDecision (deploy.ts) asked for an
// oldest bucket LOOKBACK - 600 s old, so a deploy after the switch kept raw (keptRaw) and the searches stayed raw until
// another deploy. Now a current rollup whose oldest bucket is at or before P + one bucket span is ready, in both.
// Without periodSince nothing changes.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rollup-since-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral',
  '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
build('src/lib/deploy.ts', 'd.mjs');
build('src/lib/kql.ts', 'k.mjs');
const D = await import(join(tmp, 'd.mjs'));
const K = await import(join(tmp, 'k.mjs'));

let fail = 0;
const t = (msg, fn) => { let r; try { r = fn(); } catch (e) { r = `threw ${e.message}`; } if (r !== true) { fail++; console.log(`FAIL ${msg}`, r === false ? '' : r); } };
const j = JSON.stringify;

const base = { dataset: 'pulse_metrics', destination: 'pulse_lake', rollup: 'auto', notify: { targets: [], email: '' }, rollCall: { hour: 7, tz: 'UTC', allClear: false },
  learning: { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 } };
const SPAN = { hourly: 900, sixhourly: 3600 };
const SUFFIX = { hourly: '15m', sixhourly: '1h' };
const P = 1_800_000_000;
const now = P + 2 * 3600; // two hours after the switch: far from a lookback old
const savedFor = (load) => ({ query: `dataset="pulse_metrics" | export to lake pulse_metrics_${SUFFIX[load]}`, schedule: { enabled: true } });
// The rollup written since the switch: oldest bucket at P, newest one bucket ago (within the lag limit).
const ctx = (load, oldest) => ({ saved: savedFor(load), newestBucket: now - SPAN[load], oldestBucket: oldest, lookbackOldest: oldest, nowS: now, recordedMode: 'raw' });

for (const load of ['hourly', 'sixhourly']) {
  const s = { ...base, searchLoad: load };
  // The acceptance case: switch at P, rollup oldest bucket P -> rollup mode, not keptRaw.
  t(`${load}: switch at P, oldest bucket P -> rollup mode, not keptRaw`, () => {
    const d = D.rollupDecision({ ...s, periodSince: P }, ctx(load, P));
    return (d.rollup === true && !d.keptRaw && d.ready === true) || j(d);
  });
  t(`${load}: oldest bucket P + one span is still ready`, () => {
    const d = D.rollupDecision({ ...s, periodSince: P }, ctx(load, P + SPAN[load]));
    return (d.rollup === true && !d.keptRaw) || j(d);
  });
  t(`${load}: oldest bucket after P + one span keeps raw (a hole after the switch)`, () => {
    const d = D.rollupDecision({ ...s, periodSince: P }, ctx(load, P + SPAN[load] + 1));
    return (d.rollup === false && d.keptRaw === true) || j(d);
  });
  t(`${load}: a backfilled bucket before P is ready too`, () => {
    const d = D.rollupDecision({ ...s, periodSince: P }, ctx(load, P - 3600));
    return (d.rollup === true && !d.keptRaw) || j(d);
  });
  t(`${load}: a rollup that is behind is not made ready by P`, () => {
    const c = { ...ctx(load, P), newestBucket: now - 86400 };
    const d = D.rollupDecision({ ...s, periodSince: P }, c);
    return (d.rollup === false && !d.ready) || j(d);
  });
  // Without periodSince nothing changes: the same rollup is still warming up (keptRaw), as before.
  t(`${load}: without periodSince the same rollup keeps raw`, () => {
    const d = D.rollupDecision(s, ctx(load, P));
    return (d.rollup === false && d.keptRaw === true && d.readyAtS === P + 86400 - 600) || j(d);
  });

  // Query text: pulse_state's rollup_ok.
  const state = (x) => K.savedSearches(x).find((d) => d.id === 'pulse_state')?.query ?? '';
  const flag = (q) => /\| extend rollup_ok = (.*)/.exec(q)?.[1] ?? '';
  const withP = flag(state({ ...s, periodSince: P }));
  const without = flag(state(s));
  const OLD = 'now() - oldest_bucket >= 85800';
  t(`${load}: rollup_ok without periodSince is unchanged`, () =>
    without === `isnotnull(newest_bucket) and now() - newest_bucket <= ${/<= (\d+)/.exec(without)?.[1]} and ${OLD}` || without);
  t(`${load}: rollup_ok with periodSince accepts oldest_bucket <= P + span`, () =>
    withP === without.replace(OLD, `(${OLD} or oldest_bucket <= ${P + SPAN[load]})`) || withP);
  // The rendered flag, run in JS: P -> ok, P + span -> ok, past it -> not ok until a lookback old.
  const lag = Number(/<= (\d+)/.exec(withP)?.[1]);
  const ok = (oldest, newest, n, p) => newest != null && n - newest <= lag && (n - oldest >= 85800 || (p !== undefined && oldest <= p + SPAN[load]));
  t(`${load}: simulated rollup_ok`, () => {
    const got = [ok(P, now - SPAN[load], now, P), ok(P + SPAN[load], now - SPAN[load], now, P), ok(P + SPAN[load] + 1, now - SPAN[load], now, P),
      ok(P, now - SPAN[load], now, undefined), ok(P, now - SPAN[load], P + 86400, undefined)];
    return j(got) === j([true, true, false, false, false]) || j(got);
  });
}

// Every 5 / 15 minutes without periodSince: the rollup_ok text is byte-for-byte the old one (check-083 R1).
for (const load of ['fast', 'standard']) {
  const q = K.savedSearches({ ...base, searchLoad: load }).find((d) => d.id === 'pulse_state')?.query ?? '';
  t(`${load}: rollup_ok has no periodSince branch`, () => (/rollup_ok = .*now\(\) - oldest_bucket >= 85800$/m.test(q) && !/oldest_bucket <=/.test(q)) || q.slice(-300));
}

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('test-rollup-since-ready: all passed');
