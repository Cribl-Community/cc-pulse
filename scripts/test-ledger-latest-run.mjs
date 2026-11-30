// Review R1 (spec 051): on fast, pulse_ledger_asset / pulse_ledger_source must read the latest pulse_state
// run inside the freshness window, not every row from the last 900s. Writers run 4 minutes after pulse_state
// (chainStepS 240) and freshS('fast') is 900, equal to the period, so a previous state job that finished
// ≥4 minutes late is still inside now()-900 (keepLastN 2) and would be aggregated with the current snapshot.
// Hourly (1800s window, 3600s period, writers +600s) has the same hole once a state run is ~40 minutes late.
// Standard and daily stay the inline window (D1). No KQL interpreter offline — the query text is the check.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-ledlat-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/kql.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'k.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/cadence.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'c.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const K = await import(join(tmp, 'k.mjs'));
const C = await import(join(tmp, 'c.mjs'));

const L = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
let n = 0, fail = 0;
const chk = (m, ok, msg) => { n++; if (!ok) { fail++; console.log(`FAIL [${m}] ${msg}`); } };

// A previous state tick stays inside the window once it is late by at least this many seconds.
const overlapLateS = (load) => C.cadenceOf(load).everyS + C.chainStepS(load) - C.freshS(load);
chk('fast', overlapLateS('fast') === 240, 'fast: a state run ≥4 minutes late still sits inside the 900s window');
chk('hourly', overlapLateS('hourly') === 2400, 'hourly: a state run ≥40 minutes late still sits inside the 1800s window');
chk('standard', overlapLateS('standard') === 120, 'standard: the same arithmetic is 2 minutes, but the query text stays unchanged (D1)');

// Spec 054: no tabular `let` (the org reads it as empty), so every read is inlined: the latest-run filter, or the count of it.
const marker = (fresh) => `jobName == "pulse_state" | where computed_at >= now() - ${fresh} | eventstats mx = max(computed_at) | `;
const readsOf = (q) => (q.match(/jobName == "pulse_state"/g) || []).length;

for (const load of ['fast', 'hourly']) {
  const fresh = C.freshS(load);
  for (const rollup of ['off', 'auto']) for (const kind of ['asset', 'source']) {
    const m = `${load}/${rollup}/${kind}`;
    const s = { dataset: 'pulse_metrics', learning: L, rollup, searchLoad: load, notify: { targets: [], email: '', routes: [], remindH: 0 } };
    const q = K.ledgerQuery(s, kind);
    const mark = marker(fresh);
    const reads = readsOf(q);
    const filtered = q.split(mark).length - 1;
    chk(m, reads > 0 && reads === filtered, `every pulse_state read is the latest run in the ${fresh}s window (reads ${reads}, filtered ${filtered})`);
    const keep = rollup === 'auto' ? 'computed_at == mx and rollup_ok' : 'computed_at == mx';
    chk(m, !q.includes('computed_at >= now() - 300'), 'no standard 300s window');
    chk(m, !/(^|\n)let /.test(q) && !/\bsnap\b/.test(q), 'no tabular let (Cribl Search accepts it and reads it as empty, spec 054)');
    chk(m, q.includes(`${mark}summarize n_snap = countif(${keep})`), 'gone() counts the rows of the same latest-run snapshot (n_snap)');
    chk(m, /rollup_ok/.test(q) === (rollup === 'auto'), 'rollup_ok only in rollup mode');
    if (kind === 'asset') chk(m, q.startsWith(`dataset="$vt_results" | where ${marker(fresh)}where ${keep} | project-away mx\n| extend lv`), 'the main stream: latest run first, then rollup_ok (a newer not-ok run is not replaced by an older ok one); mx does not leak onto ledger rows');
    else chk(m, q.startsWith(`dataset="$vt_results" | where ${marker(fresh)}where ${keep}\n| extend lv`), 'the source stream: latest run first, then rollup_ok');
  }
  const heavy = { dataset: 'pulse_metrics', learning: { ...L, GRACE_S: 600 }, rollup: 'auto', searchLoad: load, notify: { targets: [], email: '', routes: [], remindH: 4 } };
  const asset = K.ledgerQuery(heavy, 'asset');
  chk(load, asset.length > 0 && asset.length <= 4000, `pulse_ledger_asset with grace + reminders ≤ 4,000 chars (${asset.length})`);
  chk(load, readsOf(asset) === asset.split(marker(fresh)).length - 1, 'the grace + reminders query still keeps only the latest pulse_state run');
}

for (const load of ['standard', 'daily']) {
  for (const rollup of ['off', 'auto']) for (const kind of ['asset', 'source']) {
    const m = `${load}/${rollup}/${kind}`;
    const s = { dataset: 'pulse_metrics', learning: L, rollup, searchLoad: load, notify: { targets: [], email: '', routes: [], remindH: 0 } };
    const q = K.ledgerQuery(s, kind);
    chk(m, readsOf(q) >= 1 && !/jobName == "pulse_state" \| where computed_at >= now\(\) - \d+ \| eventstats/.test(q), 'no latest-run clause (byte-identical window)');
    chk(m, !/(^|\n)let /.test(q), 'no let');
    chk(m, q.startsWith('dataset="$vt_results" | where jobName == "pulse_state" | where computed_at >= now() - 300'), 'still the inline 300s window');
  }
}

console.log(fail ? `ledger-latest-run: ${fail} failure(s)` : `ledger-latest-run OK (${n} checks)`);
process.exit(fail ? 1 : 0);
