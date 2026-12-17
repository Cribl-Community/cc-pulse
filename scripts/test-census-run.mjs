// census runner (spec 078 D1). Run: node scripts/test-census-run.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-census-run-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/censusRun.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'r.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const R = await import(join(tmp, 'r.mjs'));

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };
const row = (i) => ({ worker_group: 'g', input: 'i' + i, asset_src: 'host', senders: 1, heartbeats: 2, minutes: 3, sender_minutes: 3 });
const nd = (rows, header) => (header ? JSON.stringify({ isFinished: true, totalEventCount: rows.length }) + '\n\n' : '') + rows.map((r) => JSON.stringify(r)).join('\n\n') + '\n';

function setup({ kv, total = 3, status = 'completed', fail: failAt } = {}) {
  const calls = []; const store = { ...(kv ? { 'census/latest': kv } : {}) };
  const req = async (path, init) => {
    calls.push({ path, method: init?.method ?? 'GET', json: init?.json });
    if (failAt && path.includes(failAt)) throw new Error('network down');
    if (path.endsWith('/search/jobs')) return { items: [{ id: 'J1' }] };
    if (path.endsWith('/status')) return { items: [{ status }] };
    const m = /limit=(\d+)&offset=(\d+)/.exec(path);
    const all = Array.from({ length: total }, (_, i) => row(i));
    return nd(all.slice(+m[2], +m[2] + +m[1]), +m[2] === 0);
  };
  const deps = { req, now: () => 10_000_000, sleep: async () => {}, demo: false,
    kvGet: async (k, f) => store[k] ?? f, kvPut: async (k, v) => { store[k] = v; } };
  return { calls, store, deps };
}

{ // fresh cache: no POST
  const s = setup({ kv: { at: 10_000_000 - 1800_000, rows: [row(1)] } });
  const r = await R.runCensus('pulse_metrics', s.deps);
  t('fresh cache reused', r.rows.length === 1 && s.calls.length === 0);
}
{ // stale: POST, -1h, write
  const s = setup({ kv: { at: 10_000_000 - 4000_000, rows: [row(1)] } });
  const r = await R.runCensus('pulse_metrics', s.deps);
  const post = s.calls.find((c) => c.method === 'POST');
  t('stale posts the census over -1h', post && post.path.endsWith('/search/jobs') && post.json.earliest === '-1h' && /pulse\.heartbeat/.test(post.json.query));
  t('stale writes census/latest {at, rows}', r.rows.length === 3 && s.store['census/latest'].at === 10_000_000 && s.store['census/latest'].rows.length === 3);
}
{ const s = setup({ kv: { at: 10_000_000, rows: [] } }); await R.runCensus('d', { ...s.deps, force: true }); t('force posts', s.calls.some((c) => c.method === 'POST')); }
{ const s = setup(); await R.runCensus('d', s.deps); t('missing posts', s.calls.some((c) => c.method === 'POST')); }
{ // paging and cap
  const s = setup({ total: 900 });
  const r = await R.runCensus('d', s.deps);
  const reads = s.calls.filter((c) => /results\?/.test(c.path));
  t('caps at 500', r.rows.length === 500 && s.store['census/latest'].rows.length === 500);
  t('pages with limit and offset', reads.length === 2 && /limit=250&offset=0/.test(reads[0].path) && /offset=250/.test(reads[1].path));
}
t('ndjson: blank lines and header ignored', R.parseNdjson('\n{"a":1}\n\n{"isFinished":true,"totalEventCount":1}\n{"b":2}\n').length === 2);
{ const s = setup({ status: 'failed' }); const r = await R.runCensus('d', s.deps); t('failed job → empty, error', r.rows.length === 0 && !!r.error && !s.store['census/latest']); }
{ const s = setup({ fail: '/search/jobs' }); const r = await R.runCensus('d', s.deps); t('network error → empty, error', r.rows.length === 0 && /network/.test(r.error)); }
{ // spec 081 F6: demo → the canned census of the six demo sources, with no request and no KV write
  const s = setup(); const r = await R.runCensus('d', { ...s.deps, demo: true });
  t('demo → demo census rows, no calls', r.rows.length === 6 && !r.error && s.calls.length === 0 && !s.store['census/latest']);
}

const hook = readFileSync(join(root, 'src/components/useCensus.tsx'), 'utf8') + readFileSync(join(root, 'src/lib/censusRun.ts'), 'utf8');
t('no setInterval', !/setInterval/.test(hook));
t('hook shape', /bySource\(rows\)/.test(hook) && /loading/.test(hook) && /refresh/.test(hook) && /error/.test(hook) && /\bat\b/.test(hook));

if (fail) { console.log(`${fail} failed`); process.exit(1); }
