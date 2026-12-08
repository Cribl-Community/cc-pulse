// D1 lookup budget: pulse_state <= 3, pulse_roll_call <= 5, others <= 1, for every load x rollup.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-budget-'));
const bundle = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
bundle('src/lib/kql.ts', 'k.mjs');
bundle('src/lib/maintenance.ts', 'm.mjs');
const K = await import(join(tmp, 'k.mjs'));
const M = await import(join(tmp, 'm.mjs'));

let fail = 0;
const bad = (msg) => { fail++; console.log(`FAIL ${msg}`); };
const base = (searchLoad, rollup) => ({ dataset: 'd', learning: { LOOKBACK: '-24h', GRACE_S: 0, MIN_GAP: 60, K: 4, MAX_GAP: 3600, LEARN_MIN: 30, FUTURE_S: 60, LAG_MAX: 600, VOL_MIN: 0.3 },
  notify: {}, rollup, searchLoad, rollCall: { hour: 6, tz: 'UTC', allClear: false } });
const count = (q, s) => q.split(s).length - 1;

for (const load of ['fast', 'standard', 'hourly', 'daily']) for (const rollup of ['off', 'auto']) {
  const defs = K.savedSearches(base(load, rollup));
  if (!defs.length) bad(`no searches for load ${load} rollup ${rollup}`);
  for (const d of defs) {
    const n = count(d.query, '| lookup ');
    const max = d.id === 'pulse_state' ? 3 : d.id === 'pulse_roll_call' ? 5 : 1;
    if (n > max) bad(`${d.id} load=${load} rollup=${rollup} has ${n} lookups (max ${max})`);
    if (d.id === 'pulse_alert_missing' && count(d.query, 'lookup pulse_names.csv on asset') !== 1) bad(`${d.id} load=${load} rollup=${rollup} needs exactly one 'lookup pulse_names.csv on asset' (lookups ${n})`);
    if (d.id === 'pulse_state') {
      if (count(d.query, 'lookup pulse_maintenance') !== 1) bad(`${d.id} load=${load} rollup=${rollup} needs one lookup pulse_maintenance (lookups ${n})`);
      if (count(d.query, 'mv-expand') !== 1) bad(`${d.id} load=${load} rollup=${rollup} needs one mv-expand (lookups ${n})`);
    }
  }
}

const h = M.windowsTable([{ id: 'a', scope: '*', start: 0, end: 9e9, reason: 'x' }]).header.join(', ');
if (h !== 'mw_key, mw_start, mw_end, mw_reason') bad(`windowsTable header is ${h}`);

if (fail) process.exit(1);
console.log('lookup budget ok');
