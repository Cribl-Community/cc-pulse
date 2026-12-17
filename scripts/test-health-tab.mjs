// Settings → Health tab (spec 078 D7/D9). Run: node scripts/test-health-tab.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-ht-'));
const bundle = (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, out));
};
const R = await bundle('src/lib/healthRuns.ts', 'r.mjs');
const N = await bundle('src/lib/nav.ts', 'n.mjs');
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const src = (f) => strip(readFileSync(join(root, f), 'utf8'));

/* tab order and route */
const keys = N.SETTINGS_TABS.map((x) => x.key);
t('Health tab sits between Setup and Thresholds', keys.indexOf('health') === keys.indexOf('setup') + 1 && keys.indexOf('health') === keys.indexOf('thresholds') - 1);
t('/settings/health is a settings path', N.settingsPath('health') === '/settings/health');
t('Settings renders Health for the tab', /health:\s*Health/.test(src('src/pages/Settings.tsx')));

/* Setup: summary only */
const setup = src('src/pages/Setup.tsx');
t('Setup no longer renders HealthSection', !/<HealthSection/.test(setup) && /<HealthSummary/.test(setup));
const sec = src('src/components/HealthSection.tsx');
t('summary links to /settings/health, no redirect', /to="\/settings\/health"/.test(sec) && !/<Navigate/.test(sec));

/* runs */
const NOW = Date.UTC(2026, 11, 11, 12, 0, 0);
const MIN = 60_000;
const job = (n, status, startAgoMin, durMin, extra = {}) => ({ correlationId: `pulse_${n}`, id: `id${n}`, status, timeCreated: NOW - startAgoMin * MIN, timeStarted: NOW - startAgoMin * MIN, timeCompleted: NOW - (startAgoMin - durMin) * MIN, ...extra });
const jobs = [
  job('ok', 'completed', 10, 1, { rowsIn: 500, cpuS: 4 }),
  job('slow', 'completed', 100, 40, { cpuS: 6 }),
  // T0-1: the jobs list item never has an error field, so the fixture has none either (R2).
  job('bad', 'failed', 200, 2),
  job('old', 'completed', 25 * 60, 1),
  { ...job('other', 'completed', 20, 1), correlationId: 'user_search' },
];
const all = R.runRows(jobs, NOW, 'hourly');
t('only pulse_* runs of the last 24 h', all.length === 3 && all.every((r) => r.search.startsWith('pulse_')) && !all.some((r) => r.search === 'pulse_old'));
t('newest first', all.map((r) => r.search).join() === 'pulse_ok,pulse_slow,pulse_bad');
t("default filter 'Failed and slow'", R.filterRuns(all, 'bad').map((r) => r.search).join() === 'pulse_slow,pulse_bad');
t("'All' shows every run", R.filterRuns(all, 'all').length === 3);
const by = Object.fromEntries(all.map((r) => [r.search, r]));
t('healthy run: verdict —', by.pulse_ok.verdict === '—');
t('failed run, not read yet: no fake "Not recognised" from the bare list item', by.pulse_bad.verdict === R.VERDICT_OPEN);
t('failed run, read in flight: reading text', R.runRows(jobs, NOW, 'hourly', { idbad: 'reading' }).find((r) => r.search === 'pulse_bad').verdict === R.VERDICT_READING);
t('failed run, read gave nothing: open the run', R.runRows(jobs, NOW, 'hourly', { idbad: null }).find((r) => r.search === 'pulse_bad').verdict === R.VERDICT_OPEN);
t('slow run: first finding title', /interval/.test(by.pulse_slow.verdict));
t('verdictReads: failed runs only, skips ones already read, capped', R.verdictReads(all).join() === 'idbad' && R.verdictReads(all, { idbad: null }).length === 0 &&
  R.verdictReads([...Array(30)].map((_, i) => ({ jobId: `f${i}`, failed: true })), {}).length === R.RUN_VERDICT_READS);

const OOM_FX = join(root, 'specs/078-fleet-size-and-run-doctor/fixtures/run-oom');
if (!existsSync(OOM_FX)) console.log('skip run-oom checks (redacted customer fixture, kept out of the public tree)');
else /* R2: the customer OOM run (run-oom), listed with no error field, gets the D9 headline the Drawer gives */
{
  const fx = OOM_FX;
  const tarEntry = (name, content) => {
    const body = Buffer.from(content);
    const h = Buffer.alloc(512);
    h.write(name, 0); h.write('0000644\0', 100); h.write(body.length.toString(8).padStart(11, '0') + '\0', 124); h.write('0', 156); h.write('ustar\0', 257);
    return Buffer.concat([h, body, Buffer.alloc((512 - (body.length % 512)) % 512)]);
  };
  const g = gzipSync(Buffer.concat([tarEntry('job/error-state.json', readFileSync(join(fx, 'error-state.json'), 'utf8')), Buffer.alloc(1024)]));
  const diag = g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength);
  const calls = [];
  const get = async (path) => {
    calls.push(path);
    if (path.endsWith('/metrics')) return JSON.parse(readFileSync(join(fx, 'metrics.json'), 'utf8'));
    if (path.includes('/logs')) return readFileSync(join(fx, 'search.log'), 'utf8');
    if (path.includes('/diag')) return diag;
    return { ...JSON.parse(readFileSync(join(fx, 'job.json'), 'utf8')), status: 'failed' };
  };
  const oomJobs = [job('oom', 'failed', 30, 5)];
  t('run-oom list item has no error field', !('error' in oomJobs[0]));
  const before = R.runRows(oomJobs, NOW, 'daily');
  t('before the read: not "Not recognised"', before[0].verdict !== 'Not recognised');
  const got = {};
  await R.readVerdicts(R.verdictReads(before), 'daily', (id, v) => { got[id] = v; }, { get });
  const after = R.runRows(oomJobs, NOW, 'daily', got);
  t('after the read: the Verdict is the OOM headline', after[0].verdict === 'Search ran out of memory after 18.8 M heartbeat rows');
  t('the Verdict read is GET-only job, metrics and /diag, no log files', calls.some((c) => c.endsWith('/diag?includeResults=false')) && !calls.some((c) => c.includes('/logs')));
  const failing = {};
  await R.readVerdicts(['boom'], 'daily', (id, v) => { failing[id] = v; }, { get: async () => { throw Object.assign(new Error('500'), { status: 500 }); } });
  t('a read that throws records null, the row says open the run', failing.boom === null);
  const stopped = [];
  await R.readVerdicts(['a', 'b'], 'daily', (id) => stopped.push(id), { get, live: () => false });
  t('an unmounted page stops reading', stopped.length === 0);
}
const hsrc = src('src/pages/Health.tsx');
t('Health reads the failed runs and passes the verdicts to runRows', /readVerdicts\(/.test(hsrc) && /verdictReads\(/.test(hsrc) && /runRows\(jobs, now, settings\.searchLoad, verdicts\)/.test(hsrc));
const st = R.runStats(all);
t('stats: runs, failed, slowest, CPU', st.runs === 3 && st.failed === 1 && st.slowest.search === 'pulse_slow' && st.cpuS === 10);
t('duration text', R.formatDuration(40 * 60) === '40 min 0 s' && R.formatDuration(undefined) === '—');

/* page source: GET only, tokens only, four cards, full-width table */
const page = src('src/pages/Health.tsx') + src('src/lib/healthRuns.ts') + sec;
t('no POST/PATCH/DELETE/PUT in the page code', !/method:\s*['"](POST|PATCH|DELETE|PUT)['"]|\.post\(/.test(page));
// R4 / D1: Settings → Health is one of the three places the census runs. The page goes through useCensus (runCensus:
// census/latest reused while younger than CENSUS_TTL_S, the D1 ad-hoc job otherwise), never a bare KV read that
// skips the TTL; Check again re-runs it; the census and its `at` reach the checks and the Drawer.
t('Health runs the census through useCensus, re-run on Check again', /useCensus\(\{\s*reloadKey/.test(hsrc) && !/CENSUS_KEY|kvGet/.test(hsrc));
t('Health hands the census and its at to the checks and the Drawer', /census, censusRows: counted\.rows, \.\.\.\(censusAt !== undefined \? \{ censusAt \}/.test(hsrc) && /<RunDrawer .*\(census \? \{ census \} : \{\}\)/.test(hsrc));
t('HealthSection applies the newest census at render, not the one loaded with', /const \{ census, censusAt, censusRows \} = args;/.test(sec) && /\[input, demo, snapshot, rollupMode, rollupReadyAtMs, census, censusAt, censusRows\]/.test(sec));
const hook = src('src/components/useCensus.tsx');
t('useCensus re-runs on reloadKey without force, and can be skipped', /\[dataset, tick, force, reloadKey, skip\]/.test(hook) && /if \(skip\)/.test(hook));
t('no hard-coded colours', !/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsl\(/.test(page));
const health = src('src/pages/Health.tsx');
t('at most 4 Metric cards', (health.match(/<Metric /g) ?? []).length === 4);
t('runs table is full width', /<Section span=\{12\} title="Search runs"/.test(health));
t("filter labels", /Failed and slow/.test(health) && /label: 'All'/.test(health));
t('columns', ['Search', 'Started', 'Status', 'Duration', 'Rows in', 'Verdict'].every((c) => health.includes(`label: '${c}'`)));
t('header: checked ago and Check again', /Checked/.test(health) && /Check again/.test(health));
process.exit(fail ? 1 : 0);
