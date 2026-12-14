// Gap banner uses the first finding, and See why links (spec 078 F12). Run: node scripts/test-gap-why.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-gap-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/snapshot.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 's.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const S = await import(join(tmp, 's.mjs'));

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const rc = { hour: 8, minute: 0, tz: 'UTC' };
const createdS = Date.UTC(2026, 11, 11, 8, 0) / 1000;
const finding = { title: 'Search ran out of memory after 18.8 M heartbeat rows' };
const a = S.dailyGapReason(rc, { status: 'failed', createdS, id: 'j1' }, finding);
t('failed, no error, finding → ends with the title', a.includes(`The daily count at 08:00 failed: ${finding.title}.`));
const b = S.dailyGapReason(rc, { status: 'failed', createdS, error: 'boom' }, finding);
t('error text wins, as in 076', b.includes('failed: boom.') && !b.includes('ran out'));
t('no finding → unchanged', S.dailyGapReason(rc, { status: 'failed', createdS }).includes('failed. Compute now'));
const j = S.newestRollCall([{ id: 'j9', correlationId: 'pulse_roll_call', status: 'failed', timeCreated: 5000 }], 6000);
t('newestRollCall carries id', j?.id === 'j9');

const ui = readFileSync(join(root, 'src/components/useSnapshotGap.tsx'), 'utf8');
t('gap cta links See why to /settings/health?job=<id>', /See why/.test(ui) && /\/settings\/health\?job=/.test(ui));
// R1: the banner title is a light, session-cached read, never the full readRun (logs up to 8 MB) on every page view.
t('hook does not call the full readRun', !/readRun\(/.test(ui) && /gapFinding\(/.test(ui));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/runDoctor.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'd.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const D = await import(join(tmp, 'd.mjs'));
{
  const calls = [];
  const get = async (path) => {
    calls.push(path);
    if (path.endsWith('/metrics')) return { items: [{ totalMetrics: { eventsIn: 18_800_000 } }] };
    if (path.includes('/logs')) return { items: [{ file: 'search.log' }] };
    if (path.includes('/diag')) return new ArrayBuffer(0); // not a gzip: errorState [] (the title still comes from job + metrics)
    return { items: [{ id: 'g1', status: 'failed' }] };
  };
  const f1 = await D.gapFinding('g1', 'daily', get);
  t('gapFinding: no log listing, no log file', calls.length > 0 && !calls.some((c) => c.includes('/logs')));
  t('gapFinding: job and /diag read', calls.some((c) => c.endsWith('/jobs/g1')) && calls.some((c) => c.endsWith('/diag?includeResults=false')));
  t('gapFinding: returns the first finding title', f1?.title === 'Not recognised');
  const n = calls.length;
  const f2 = await D.gapFinding('g1', 'daily', get);
  t('gapFinding: second view of the same run makes no request (session cache)', calls.length === n && f2?.title === f1?.title);
}
const OOM_FX = join(root, 'specs/078-fleet-size-and-run-doctor/fixtures/run-oom');
if (!existsSync(OOM_FX)) console.log('skip run-oom checks (redacted customer fixture, kept out of the public tree)');
else {
  // The customer case (run-oom): the light read (no search.log) still words the same title, from error-state + metrics.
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
  const f = await D.gapFinding('oom1', 'daily', get);
  t('gapFinding(run-oom): the OOM title with the row count, no log read', f?.title === 'Search ran out of memory after 18.8 M heartbeat rows' && !calls.some((c) => c.includes('/logs')));
}
{
  let tries = 0;
  const get = async () => { tries++; throw Object.assign(new Error('500'), { status: 500 }); };
  await D.gapFinding('g2', 'daily', get).catch(() => undefined);
  await D.gapFinding('g2', 'daily', get).catch(() => undefined);
  t('gapFinding: a failed read is not cached', tries === 2);
}
const ident = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8');
t('Sender names gap line renders gap.cta', /CensusRowsSection/.test(ident) && /<Alert appearance="warning" title=\{gap\.title\}>[^\n]*\{gap\.cta\}/.test(ident));

process.exit(fail ? 1 : 0);
