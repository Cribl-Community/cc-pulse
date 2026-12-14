// runDoctor: diagnoseRun and runTimeline (spec 078 D9). Run: node scripts/test-run-doctor.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rd-'));
const bundle = (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, out));
};
const D = await bundle('src/lib/runDoctor.ts', 'd.mjs');
const N = await bundle('src/lib/census.ts', 'n.mjs');
const FX = join(root, 'scripts/fixtures/078');
const OOM = join(root, 'specs/078-fleet-size-and-run-doctor/fixtures/run-oom');
const rd = (p) => JSON.parse(readFileSync(join(FX, p), 'utf8'));
const evidence = (dir, extra = []) => {
  const base = dir === 'run-oom' ? OOM : join(FX, dir);
  const j = (f) => (existsSync(join(base, f)) ? JSON.parse(readFileSync(join(base, f), 'utf8')) : undefined);
  return { job: j('job.json'), metrics: j('metrics.json'), errorState: (j('error-state.json')?.errors ?? []).map((e) => e.message),
    logs: [{ file: 'search.log', lines: extra, truncated: false }] };
};
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const churn = N.bySource(rd('census-churn.json').rows);
const steady = N.bySource(rd('census-steady.json').rows);
const cap = { level: 'error', time: 1796974150000, message: 'func:eventstats exceeded the maximum, configured capacity of 50000' };

if (!existsSync(OOM)) console.log('skip run-oom checks (redacted customer fixture, kept out of the public tree)');
else {
const oom = evidence('run-oom', [cap]);
const f1 = D.diagnoseRun(oom, { load: 'daily', census: churn });
t('oom first and confirmed', f1[0]?.id === 'oom' && f1[0].confidence === 'confirmed');
t('oom quotes Mark-Compact', f1[0].evidence.some((e) => /Mark-Compact/.test(e.line)));
t('oom title has 18.8 M', f1[0].title === 'Search ran out of memory after 18.8 M heartbeat rows');
t('rows-cap follows oom', f1.some((f) => f.id === 'rows-cap' && f.follows === 'oom'));
t('suspect census: fix to Sender names', f1[0].fix.to === '/sender-names' && f1.find((f) => f.id === 'rows-cap').fix.to === '/sender-names');
const f1b = D.diagnoseRun(oom, { load: 'daily', census: steady });
t('no suspect: fix to the load setting', f1b[0].fix.to === '/settings/setup');
t('no census: fix to the load setting', D.diagnoseRun(oom, { load: 'daily' })[0].fix.to === '/settings/setup');
const capOnly = D.diagnoseRun({ ...oom, errorState: [] }, { load: 'daily' }).find((f) => f.id === 'rows-cap');
t('rows-cap alone has no follows', capOnly && capOnly.follows === undefined);
}

const ntf = evidence('run-notify', [{ level: 'warn', message: 'applying implicit topN to sort' }]);
const f2 = D.diagnoseRun(ntf, { load: 'daily' });
t('notify-preview first, sort-cap too', f2[0]?.id === 'notify-preview' && f2.some((f) => f.id === 'sort-cap'));

const run = (pct) => ({ job: { id: 'x', status: 'completed', timeStarted: 1_000_000, timeCompleted: 1_000_000 + 900_000 * pct }, logs: [], errorState: [] });
t('60 % of 15 min is slow', D.diagnoseRun(run(0.6), { load: 'fast' }).some((f) => f.id === 'slow'));
t('20 % has no findings', D.diagnoseRun(run(0.2), { load: 'fast' }).length === 0);

const odd = { job: { id: 'y', status: 'failed' }, errorState: [], logs: [{ file: 'search.log', truncated: false, lines: [{ level: 'error', message: 'Zork quux XYZ-42' }] }] };
const f4 = D.diagnoseRun(odd, { load: 'fast' });
t('unknown error → Not recognised quoting it', /not recognised/i.test(f4[0]?.title) && f4[0].evidence.some((e) => /XYZ-42/.test(e.line)));

if (existsSync(OOM)) {
const tl = D.runTimeline(evidence('run-oom', [{ level: 'error', time: 1796974100000, message: 'boom' }]));
t('timeline: ≥ 4 entries in time order', tl.length >= 4 && tl.every((e, i) => i === 0 || tl[i - 1].at <= e.at));
t('timeline includes the first error', tl.some((e) => /First error/.test(e.what) && /boom/.test(e.what)));
}
t('constants', D.RUN_LOG_MAX === 2 * 1024 * 1024 && D.RUN_LOGS_TOTAL_MAX === 8 * 1024 * 1024 && D.AI_THREAD_MAX === 60 * 1024);
t('no POST/PATCH/DELETE in runDoctor.ts', !/POST|PATCH|DELETE/.test(readFileSync(join(root, 'src/lib/runDoctor.ts'), 'utf8')));
process.exit(fail ? 1 : 0);
