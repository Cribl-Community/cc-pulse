// Spec 046 F4 + R1 D8 step 6: the Alert shown while the load is every 5 minutes (experimental), in src/pages/Alerts.tsx.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'src/pages/Alerts.tsx'), 'utf8');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-note-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/cadence.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'c.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const C = await import(join(tmp, 'c.mjs'));

let fail = 0;
const t = (msg, ok) => { if (!ok) { fail++; console.log(`FAIL ${msg}`); } };

t('searches fewer = 1152', C.cadenceOf('standard').runsPerDay - C.cadenceOf('fast').runsPerDay === 1152);
t('later by 16 minutes', (C.alertDelayMaxS('fast') - C.alertDelayMaxS('standard')) / 60 === 16);
t('label', C.LOAD_LABEL.standard === 'Every 5 minutes (experimental)');
t('no longer offered is gone', !/no longer offered/.test(src));
t('text template', /Every 15 minutes runs \$\{fewer\.toLocaleString\('en-US'\)\} fewer searches a day and alerts about \$\{mins\} minutes later\./.test(src));
t('numbers computed', /cadenceOf\('standard'\)\.runsPerDay - cadenceOf\('fast'\)\.runsPerDay/.test(src) && /alertDelayMaxS\('fast'\) - alertDelayMaxS\('standard'\)/.test(src));
t('shown only for standard', /(settings\.searchLoad === 'standard'|EXPERIMENTAL_LOADS\.includes\(settings\.searchLoad\)) && <>[\s\S]*?appearance="info"/.test(src));
t('switch action saves fast via upd', /onClick=\{\(\) => upd\(\{ searchLoad: 'fast' \}\)\}>Switch to every 15 minutes</.test(src));
t('current label shown', /Current load: \$\{LOAD_LABEL\.standard\}/.test(src));
if (fail) process.exit(1);
console.log('ok');
