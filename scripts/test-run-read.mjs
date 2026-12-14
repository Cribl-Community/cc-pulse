// readRun and errorStateFromDiag (spec 078 D8). Run: node scripts/test-run-read.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rr-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/runDoctor.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'd.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const D = await import(join(tmp, 'd.mjs'));

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const tarEntry = (name, content) => {
  const body = Buffer.from(content);
  const h = Buffer.alloc(512);
  h.write(name, 0);
  h.write('0000644\0', 100);
  h.write(body.length.toString(8).padStart(11, '0') + '\0', 124);
  h.write('0', 156);
  h.write('ustar\0', 257);
  h.write('        ', 148);
  let sum = 0; for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
  return Buffer.concat([h, body, Buffer.alloc((512 - (body.length % 512)) % 512)]);
};
const tgz = (entries) => {
  const g = gzipSync(Buffer.concat([...entries.map(([n, c]) => tarEntry(n, c)), Buffer.alloc(1024)]));
  return g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength);
};

const withErr = tgz([['job/job.json', '{}'], ['job/error-state.json', JSON.stringify({ errors: [{ message: 'heap out of memory' }, { message: 'second' }] })]]);
const without = tgz([['job/job.json', '{"a":1}']]);
t('errorStateFromDiag: messages when present', JSON.stringify(await D.errorStateFromDiag(withErr)) === JSON.stringify(['heap out of memory', 'second']));
t('errorStateFromDiag: [] when absent', (await D.errorStateFromDiag(without)).length === 0);

const make = (status, opts = {}) => {
  const calls = [];
  const get = async (path, as) => {
    calls.push(path);
    if (opts.forbid?.some((f) => path.includes(f))) throw Object.assign(new Error('403'), { status: 403 });
    if (path.endsWith('/metrics')) return { items: [{ totalMetrics: { eventsIn: 5 } }] };
    if (path.endsWith('/logs')) return { items: [{ file: 'search.root-1.log' }, { file: 'search.log' }, { file: 'search.root-0.log' }] };
    if (path.includes('/logs/')) {
      const big = opts.big ? Array.from({ length: opts.big }, (_, i) => JSON.stringify({ level: 'info', message: `line ${i} ${'x'.repeat(90)}` })).join('\n') : '{"level":"error","message":"boom"}\n';
      return big;
    }
    if (path.includes('/diag')) return withErr;
    return { items: [{ id: 'j1', status }] };
  };
  return { get, calls };
};

{
  const { get, calls } = make('failed');
  const r = await D.readRun('j1', get);
  t('only GET-style paths under /m/default_search/search/jobs', calls.every((c) => c.startsWith('/m/default_search/search/jobs/j1')));
  const order = r.logs.map((l) => l.file);
  t('search.log first, then stage files', order[0] === 'search.log' && order.slice(1).join() === 'search.root-0.log,search.root-1.log');
  t('failed run: diag fetched, errorState filled', calls.some((c) => c.endsWith('/diag?includeResults=false')) && r.errorState?.[0] === 'heap out of memory');
  t('metrics read', r.metrics?.totalMetrics?.eventsIn === 5);
}
{
  const { get, calls } = make('completed');
  const r = await D.readRun('j1', get);
  t('completed run: no diag', !calls.some((c) => c.includes('/diag')) && r.errorState === undefined);
}
{
  const { get } = make('completed', { big: 40000 });
  const r = await D.readRun('j1', get);
  const size = r.logs.reduce((a, l) => a + l.lines.reduce((b, x) => b + JSON.stringify(x).length, 0), 0);
  t('big log cut and marked truncated', r.logs[0].truncated === true && r.logs[0].lines.length < 40000);
  t('last line kept (cut from the start)', JSON.stringify(r.logs[0].lines.at(-1)).includes('line 39999'));
  t('total within RUN_LOGS_TOTAL_MAX', size <= D.RUN_LOGS_TOTAL_MAX);
}
{
  const { get } = make('failed', { big: 60000 });
  const r = await D.readRun('j1', get);
  t('each file within RUN_LOG_MAX', r.logs.every((l) => JSON.stringify(l.lines).length <= D.RUN_LOG_MAX * 1.1));
}
{
  const { get } = make('failed', { forbid: ['/metrics', '/diag'] });
  const r = await D.readRun('j1', get);
  t('403 on metrics and diag goes to forbidden', r.forbidden?.some((p) => p.endsWith('/metrics')) && r.forbidden?.some((p) => p.endsWith('/diag')) && r.metrics === undefined);
}

if (fail) { console.log(`${fail} failed`); process.exit(1); }
