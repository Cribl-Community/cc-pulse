// Spec 083 D8/D10: rollup span, dataset and gap per refresh period.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rollup-periods-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/rollup.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'r.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const R = await import(join(tmp, 'r.mjs'));

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } };

t('span standard/fast', R.rollupSpanOf('standard') === 300 && R.rollupSpanOf('fast') === 300);
t('span hourly', R.rollupSpanOf('hourly') === 900);
t('span sixhourly/daily', R.rollupSpanOf('sixhourly') === 3600 && R.rollupSpanOf('daily') === 3600);
t('dataset hourly', R.rollupDatasetOf('pulse_metrics', 'hourly') === 'pulse_metrics_15m');
t('dataset sixhourly', R.rollupDatasetOf('pulse_metrics', 'sixhourly') === 'pulse_metrics_1h');
t('dataset standard', R.rollupDatasetOf('pulse_metrics', 'standard') === 'pulse_metrics_5m');
t('gap', R.gapSOf('standard') === 120 && R.gapSOf('hourly') === 1800 && R.gapSOf('sixhourly') === 7200 && R.gapSOf('standard', 3600) === 7200);
t('rollupDataset kept', R.rollupDataset('x') === 'x_5m');

const saved = (ds) => ({ query: `dataset="pulse_metrics" | export to lake ${ds}`, schedule: { enabled: true } });
const base = { dataset: 'pulse_metrics', newestBucket: 1000, oldestBucket: 0, nowS: 1100, lookbackS: 1000 };
t('verdict hourly wants _15m', R.rollupVerdict({ ...base, load: 'hourly', saved: saved('pulse_metrics_5m') }).reason === 'wrong-target');
t('verdict hourly accepts _15m', R.rollupVerdict({ ...base, load: 'hourly', saved: saved('pulse_metrics_15m') }).reason !== 'wrong-target');

if (fail) process.exit(1);
console.log('ok');
