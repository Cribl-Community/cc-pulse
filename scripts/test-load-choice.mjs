// Load choice: searchLoadChosenAt, isLoadChosen, and the Modal component. Run: node scripts/test-load-choice.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-lc-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/settings.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 's.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const S = await import(join(tmp, 's.mjs'));
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const at = '2026-11-26T10:00:00.000Z';
t('persists searchLoadChosenAt', S.normalizeSettings({ searchLoadChosenAt: at }).searchLoadChosenAt === at);
t('old settings still load', !('searchLoadChosenAt' in S.normalizeSettings({ searchLoad: 'fast' })) && S.normalizeSettings({ searchLoad: 'fast' }).searchLoad === 'fast');
t('garbage dropped', S.normalizeSettings({ searchLoadChosenAt: 'nope' }).searchLoadChosenAt === undefined);
t('roll call minute', S.normalizeRollCall({ hour: 7 }).minute === 0 && S.normalizeRollCall({ minute: 45 }).minute === 45 && S.normalizeRollCall({ minute: 20 }).minute === 0);
t('roll call zone', S.normalizeRollCall({ tz: 'Asia/Kolkata' }).tz === 'Asia/Kolkata' && S.normalizeRollCall({ tz: 'Mars/Olympus' }).tz !== 'Mars/Olympus');
t('default has none', S.DEFAULT_SETTINGS.searchLoadChosenAt === undefined);
t('isLoadChosen: nothing', S.isLoadChosen({}, null) === false);
t('isLoadChosen: chosenAt', S.isLoadChosen({ searchLoadChosenAt: at }, null) === true);
t('isLoadChosen: installed', S.isLoadChosen({}, 'hourly') === true && S.isLoadChosen({}, 'mixed') === true);

const c = readFileSync(join(root, 'src/components/LoadChoiceModal.tsx'), 'utf8');
t('tiles from OFFERED_LOADS in order, no sort', /OFFERED_LOADS/.test(c) && !/OFFERED_LOADS\]\.sort|offeredByFrequency/.test(c) && /<RadioTile/.test(c) && /<RadioGroup/.test(c));
t('5 minutes under Advanced, tagged Experimental', /EXPERIMENTAL_LOADS/.test(c) && /Advanced/.test(c) && /Experimental/.test(c));
t('experimental warning and checkbox', /I understand every 5 minutes is experimental/.test(c) && /Use every 15 minutes/.test(c) && /searchesVsRecommended/.test(c));
t('Economy minute and zone', /minute/.test(c) && /tz/.test(c));
t('numbers from cadenceOf', /runsPerDay/.test(c) && /snapshotMaxAgeS/.test(c) && /cadenceOf\(/.test(c));
t('no hard-coded counts', !/\b(1752|145)\b/.test(c));
t('Recommended tag and preselect', /RECOMMENDED_LOAD/.test(c) && /Recommended/.test(c) && /useState<SearchLoad>\(start\)/.test(c));
t('footer', /Cancel/.test(c) && /`Use \$\{/.test(c) && /size="lg"/.test(c));
t('no why-not-5 line, stays note kept', !/Why not every 5 minutes\?/.test(c) && /stays as it is/.test(c));
t('body exported separately', /export function LoadChoiceBody/.test(c) && /export function LoadChoiceModal/.test(c));
t('no Cribl calls', !/fetch\(|kvPut|kvGet|from '\.\.\/lib\/api'|saveSettings/.test(c));
process.exit(fail ? 1 : 0);
