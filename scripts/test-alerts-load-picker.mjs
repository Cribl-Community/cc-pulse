// Spec 046 F3 + R1: the Search load picker in src/pages/Alerts.tsx (static inspection + cadence numbers).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'src/pages/Alerts.tsx'), 'utf8');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-picker-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/cadence.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'c.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const C = await import(join(tmp, 'c.mjs'));

let fail = 0;
const t = (msg, ok) => { if (!ok) { fail++; console.log(`FAIL ${msg}`); } };
const mins = (l) => Math.round(C.alertDelayMaxS(l) / 600) * 10;

// Spec 081 D1: shortest period first, Once a day replaces Economy.
t('offered order', C.OFFERED_LOADS.map((l) => C.LOAD_LABEL[l]).join('|') === 'Every 15 minutes|Every hour|Every 6 hours|Once a day|Every 5 minutes (experimental)');
t('fast numbers', C.cadenceOf('fast').runsPerDay === 601&& mins('fast') === 30);
t('hourly numbers', C.cadenceOf('hourly').runsPerDay === 146&& mins('hourly') === 120);
t('recommended is fast', C.RECOMMENDED_LOAD === 'fast');
t('picker uses OFFERED_LOADS', /OFFERED_LOADS/.test(src) && /LOAD_LABEL\[id\]/.test(src));
t('5 minutes under Advanced, tagged Experimental', /EXPERIMENTAL_LOADS/.test(src) && /Advanced/.test(src) && /'Experimental'|>Experimental</.test(src));
t('Advanced opens for a stored experimental load', /EXPERIMENTAL_LOADS[\s\S]{0,80}settings\.searchLoad|settings\.searchLoad[\s\S]{0,80}EXPERIMENTAL_LOADS/.test(src));
t('experimental warning and checkbox', /I understand every 5 minutes is experimental/.test(src) && /Use every 15 minutes/.test(src) && /searchesVsRecommended/.test(src));
t('Economy time zone is chosen', !/your browser's time zone/.test(src) && /tz/.test(src) && /minute/.test(src));
// Spec 081 D6: the delay is written by cadence.ts alertsText (alertDelayMaxS in minutes, above 2 hours in hours).
t('descriptions use cadenceOf and alertsText', /cadenceOf\(load/.test(src) && /alertsText\(load\)/.test(src) && /searches a day/.test(src)
  && C.alertsText('fast') === 'about 30 minutes' && C.alertsText('hourly') === 'about 2 hours' && C.alertsText('sixhourly') === 'about 8½ hours');
// Once a day turns off every incident alert (SPEC table: "no incident alerts"): its tile must say so.
const dailyLine = src.split('\n').find((l) => /load === 'daily'\) return/.test(l)) ?? '';
t('daily tile says No incident alerts', /return `No incident alerts · /.test(dailyLine) && /daily brief of missing senders at/.test(dailyLine) && /search a day`/.test(dailyLine));
t('daily is not alerting', C.cadenceOf('daily').runsPerDay === 2);
t('Recommended tag', /'Recommended'/.test(src));
t('no Default tag', !/tag: 'Default'|>Default</.test(src));
t('no hard-coded counts', !/1,176|1176|97 searches/.test(src));
if (fail) process.exit(1);
console.log('ok');
