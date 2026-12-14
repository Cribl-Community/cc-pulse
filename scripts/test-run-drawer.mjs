// The run Drawer on Settings → Health (spec 078 D8/D11). Run: node scripts/test-run-drawer.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rd-'));
const bundle = (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, out));
};
const RD = await bundle('src/lib/runDrawer.ts', 'rd.mjs');
const H = await bundle('src/lib/healthRuns.ts', 'h.mjs');
const D = await bundle('src/lib/runDoctor.ts', 'd.mjs');
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
const src = (f) => strip(readFileSync(join(root, f), 'utf8'));

/* AC1: ?job=<id> and the row click */
const ID = 'pulse_roll_call.1796973979133.55AFBF';
t('?job=<id> is read from the URL', RD.jobFromParams(new URLSearchParams(`job=${encodeURIComponent(ID)}`)) === ID);
t('no ?job → no Drawer', RD.jobFromParams(new URLSearchParams('x=1')) === null && RD.jobFromParams(new URLSearchParams('job=')) === null);
const set = RD.withJob(new URLSearchParams('tab=health'), ID);
t('a click sets ?job and keeps other params', set.get('job') === ID && set.get('tab') === 'health');
t('closing removes ?job', RD.withJob(set, null).get('job') === null && RD.withJob(set, null).get('tab') === 'health');

const NOW = Date.UTC(2026, 11, 11, 12, 0, 0);
const rows = H.runRows([
  { correlationId: 'pulse_state', id: 'pulse_state.1.A', status: 'failed', timeCreated: NOW - 60_000, timeStarted: NOW - 60_000, timeCompleted: NOW - 30_000 },
  { correlationId: 'pulse_state', id: 'pulse_state.1.A', status: 'failed', timeCreated: NOW - 90_000, timeStarted: NOW - 90_000, timeCompleted: NOW - 80_000 },
  { correlationId: 'pulse_roll_call', status: 'completed', timeCreated: NOW - 120_000 },
], NOW, 'fast');
t('rows keep a unique table key', new Set(rows.map((r) => r.id)).size === rows.length);
t('the id a row click opens is the bare job id (no #)', rows.every((r) => typeof r.jobId === 'string' && !r.jobId.includes('#')) &&
  rows.filter((r) => r.search === 'pulse_state').every((r) => r.jobId === 'pulse_state.1.A'));
t('a job with no id falls back to its correlationId', rows.find((r) => r.search === 'pulse_roll_call')?.jobId === 'pulse_roll_call');
const health = src('src/pages/Health.tsx');
t('Health reads ?job and renders RunDrawer for it', /useSearchParams/.test(health) && /jobFromParams\(params\)/.test(health) && /<RunDrawer\s+jobId=\{openJob\}/.test(health));
t('a row click calls setJob with r.jobId, not the row key', /setJob\(r\.jobId\)/.test(health) && !/setJob\(r\.id\)/.test(health) && /jobId:\s*r\.jobId/.test(health));
t('closing the Drawer clears ?job', /onClose=\{\(\)\s*=>\s*setJob\(null\)\}/.test(health));
t('readRun URL for a row id has no %23', !RD.runJobPath(rows[0].jobId).includes('%23'));

/* AC2: timeline, findings with follows labels and fixes, collapsed query */
const drawer = src('src/components/RunDrawer.tsx');
t('Drawer calls readRun(jobId), diagnoseRun and runTimeline', /readRun\(jobId\)/.test(drawer) && /diagnoseRun\(run/.test(drawer) && /runTimeline\(run\)/.test(drawer));
t('Drawer shows fix buttons and follows labels', /f\.fix\.label/.test(drawer) && /navigate\(f\.fix!?\.to\)/.test(drawer) && /followsLabel\(f, findings\)/.test(drawer));
t('the query sits in a collapsed Collapse', /<Collapse title="Query" defaultExpanded=\{false\}>/.test(drawer));
const fs = [{ id: 'oom', title: 'Search ran out of memory after 18.8 M heartbeat rows', cause: '', evidence: [], confidence: 'confirmed' },
  { id: 'rows-cap', title: 'More than 50,000 sender rows reached one step', cause: '', evidence: [], confidence: 'confirmed', follows: 'oom' }];
t('follows label names the earlier finding', RD.followsLabel(fs[1], fs) === 'Follows from: Search ran out of memory after 18.8 M heartbeat rows' && RD.followsLabel(fs[0], fs) === undefined);
t('jobQuery reads the query text', RD.jobQuery({ query: 'dataset="x" | summarize n=count()' }) === 'dataset="x" | summarize n=count()' && RD.jobQuery({}) === '');
const odd = { job: { id: 'j', status: 'failed' }, logs: [{ file: 'search.log', lines: [{ level: 'error', message: 'Zork XYZ-42' }], truncated: false }], errorState: [] };
const nr = D.diagnoseRun(odd, { load: 'fast' });
t('a Not recognised finding is detected and quotes the error', nr.some(RD.isNotRecognised) && nr.find(RD.isNotRecognised).evidence.some((e) => /XYZ-42/.test(e.line)));
t('a Not recognised finding shows its evidence lines and the Download button', /f\.evidence\.map/.test(drawer) && /isNotRecognised\(f\)\s*&&\s*downloadButton\(true\)/.test(drawer));

/* AC3: a 403 becomes a note naming the path */
const base = '/m/default_search/search/jobs/j1';
const get = async (path) => {
  if (path === `${base}/metrics`) throw Object.assign(new Error('403'), { status: 403 });
  if (path === base) return { items: [{ id: 'j1', status: 'completed', query: 'x' }] };
  if (path === `${base}/logs`) return [];
  return {};
};
const run = await D.readRun('j1', get);
const notes = RD.forbiddenNotes(run.forbidden);
t('readRun records the 403 path', Array.isArray(run.forbidden) && run.forbidden.includes(`${base}/metrics`));
t('the note names the 403 path', notes.length === 1 && notes[0].includes(`GET ${base}/metrics`) && /403/.test(notes[0]));
t('no 403 → no notes', RD.forbiddenNotes(undefined).length === 0);
t('Drawer renders one Alert per forbidden note and a read error', /notes\.map\(\(n\)\s*=>\s*<Alert/.test(drawer) && /Could not read this run/.test(drawer));

/* AC4: Download for support and the Cribl Search link */
t('diag path is includeResults=false', RD.supportDiagPath('a.b') === '/m/default_search/search/jobs/a.b/diag?includeResults=false');
t('file name is <id>.tar.gz', RD.supportFileName(ID) === `${ID}.tar.gz`);
{
  const calls = []; const made = []; let clicked = 0; let revoked = 0;
  const fetchFn = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, blob: async () => new Blob([new Uint8Array([31, 139])]) }; };
  const doc = { createElement: (tag) => { const a = { tag, href: '', download: '', click: () => { clicked++; }, remove: () => {} }; made.push(a); return a; }, body: { appendChild: () => {} } };
  const urls = { createObjectURL: () => 'blob:x', revokeObjectURL: () => { revoked++; } };
  const name = await RD.downloadSupport(ID, '/api/v1', fetchFn, doc, urls);
  t('download GETs /diag?includeResults=false', calls.length === 1 && calls[0].init.method === 'GET' && calls[0].url === `/api/v1/m/default_search/search/jobs/${ID}/diag?includeResults=false`);
  t('download clicks <a download="<id>.tar.gz">', name === `${ID}.tar.gz` && made.length === 1 && made[0].tag === 'a' && made[0].download === `${ID}.tar.gz` && made[0].href === 'blob:x' && clicked === 1);
  const r403 = await RD.downloadSupport(ID, '', async () => ({ ok: false, status: 403, blob: async () => new Blob([]) }), doc, urls).catch((e) => e);
  t('a 403 on the download names the path', r403?.status === 403 && r403.message.includes(`/m/default_search/search/jobs/${ID}/diag`));
  await new Promise((r) => setTimeout(r, 1100));
  t('the blob URL is revoked', revoked === 1);
}
t('Cribl Search link opens the job, target _top', RD.searchJobHref('a.b') === '/search/jobs/a.b' && /href=\{searchJobHref\(jobId\)\}\s+target="_top"/.test(drawer));
t('steps read Diagnostics → Exclude Results', RD.SEARCH_DIAG_STEPS === 'Diagnostics → Exclude Results' && /SEARCH_DIAG_STEPS/.test(drawer));
t('the link and Download are outside the run-loaded branch (always shown)', /<Text variant="body-md-semibold">Support<\/Text>/.test(drawer) && /\{!unknown && <div className="row">\{downloadButton\(false\)\}/.test(drawer));
t('room for Ask AI (F11)', /id="run-ask-ai"/.test(drawer));

/* AC5: GET only */
const writes = /method:\s*['"](POST|PUT|PATCH|DELETE)['"]/;
t('runDrawer.ts and RunDrawer.tsx make GET requests only', !writes.test(src('src/lib/runDrawer.ts')) && !writes.test(drawer) && /method: 'GET'/.test(src('src/lib/runDrawer.ts')));
t('Drawer calls no write helper', !/\b(kvPut|api\(|runSearch|deployGroup|publishLookup)\b/.test(drawer));

if (fail) { console.log(`\n${fail} failed`); process.exit(1); }
console.log('\nAll run-drawer tests pass');
