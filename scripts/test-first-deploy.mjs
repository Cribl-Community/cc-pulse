// First-deploy confirmation asks for the load first (spec 044 D7). Run: node scripts/test-first-deploy.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-fd-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/beforeDeploy.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'b.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const B = await import(join(tmp, 'b.mjs'));
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

t('not chosen: load page first', B.firstConfirmPage(false) === 'load');
t('chosen: plan page first', B.firstConfirmPage(true) === 'plan');

const setup = readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8');
const runner = readFileSync(join(root, 'src/components/FleetRunner.tsx'), 'utf8');
t('runner has exactly one Modal', (runner.match(/<Modal\b/g) ?? []).length === 1);
t('intro page title and Next', /title: 'How often should Pulse check\?'/.test(setup) && /intro\.onNext/.test(runner) && />Next</.test(runner));
t('preselects RECOMMENDED_LOAD', /useState<SearchLoad>\(RECOMMENDED_LOAD\)/.test(setup));
t('Next saves both settings', /saveLoad\(\{ searchLoad: pickLoad, searchLoadChosenAt:/.test(setup) && /saveLoadChoice\(/.test(setup));
t('Deploy opens via firstConfirmPage', /firstConfirmPage\(loadChosen\)/.test(setup));
process.exit(fail ? 1 : 0);
