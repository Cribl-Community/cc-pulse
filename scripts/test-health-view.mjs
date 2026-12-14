// Health section helpers and source rules (spec 044 §4). Run: node scripts/test-health-view.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-hv-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/healthView.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'v.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const V = await import(join(tmp, 'v.mjs'));
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };
const c = (id, lane, status) => ({ id, lane, status, title: id, detail: 'd ' + id });

const checks = [c('a', 'identity', 'ok'), c('b', 'search', 'warn'), c('c', 'stream', 'ok'), c('d', 'stream', 'fail'), c('e', 'lake', 'unknown'), c('f', 'search', 'fail'), c('g', 'lake', 'ok')];
t('lane order', V.LANES.join() === 'stream,lake,search,alerts,identity');
t('stream worst = fail', V.laneWorst(checks, 'stream') === 'fail');
t('lake worst: unknown beats ok', V.laneWorst(checks, 'lake') === 'unknown');
t('search worst: fail beats warn', V.laneWorst(checks, 'search') === 'fail');
t('identity worst = ok', V.laneWorst(checks, 'identity') === 'ok');
t('empty lane = unknown', V.laneWorst(checks, 'alerts') === 'unknown');
t('five tiles in order', V.lanes(checks).map((l) => l.label).join() === 'Stream,Lake,Search,Alerts,Sender names');
t('collapsed: only fail/warn, problems first by lane', V.orderRows(checks, false).map((r) => r.id).join() === 'd,f,b');
t('expanded: bad first, then rest by lane', V.orderRows(checks, true).map((r) => r.id).join() === 'd,f,b,c,e,g,a');
t('summary pass', V.summaryLine({ problems: 0, warnings: 0 }) === 'All checks pass');
t('summary counts', V.summaryLine({ problems: 2, warnings: 1 }) === '2 problems, 1 warning'.replace('1 warning', '1 warning'));
t('status labels', V.STATUS_LABEL.unknown === 'Not checked' && V.STATUS_LABEL.fail === 'Problem');

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const sec = strip(readFileSync(join(root, 'src/components/HealthSection.tsx'), 'utf8'));
const setup = strip(readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8'));
const data = strip(readFileSync(join(root, 'src/lib/healthData.ts'), 'utf8'));
t('no POST to /search/jobs in health sources', ![sec, setup, data].some((s) => /search\/jobs[^;]*method:\s*['"]POST/.test(s)));
t('no job start helpers', ![sec, setup, data].some((s) => /runJob\(|startJob\(|createJob\(/.test(s)));
t('no timer in the section', !/setInterval|setTimeout/.test(sec));
t('section has id health and title', /id="health"/.test(sec) && /Health check/.test(sec) && /Check again/.test(sec) && /Show all \$\{/.test(sec));
t('Setup renders its summary only once deployed', /newestDeployment && !demo && rows && <HealthSummary/.test(setup));
t('scrolls on #health', /#health/.test(sec) && /scrollIntoView/.test(sec));
process.exit(fail ? 1 : 0);
