// redactRun, runDigest and aiThread (spec 078 D10). Run: node scripts/test-run-digest.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-dg-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/runDoctor.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'd.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const D = await import(join(tmp, 'd.mjs'));

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const FX = join(root, 'specs/078-fleet-size-and-run-doctor/fixtures/run-oom');
if (!existsSync(FX)) console.log('skip run-oom checks (redacted customer fixture, kept out of the public tree)');
else {
const j = (f) => JSON.parse(readFileSync(join(FX, f), 'utf8'));
const job = { ...j('job.json'), hostname: 'ip-10-0-0-1', orgId: 'main-example-org-a1b2c3', workspaceId: 'ws-9f8e7d', headers: { Authorization: 'Bearer abc.def' } };
const logs = [{ level: 'error', message: 'fail for auth0|abc123 on ip-10-0-0-1 from 203.0.113.10 org main-example-org-a1b2c3 reading lookups/pulse_assets.csv' }];
for (let i = 0; i < 5000; i++) logs.push({ level: i % 2 ? 'warn' : 'error', message: `warn line ${i} ` + 'z'.repeat(200) });
for (let i = 0; i < 100; i++) logs.push({ level: 'info', message: 'info ' + i });
const run = { job, metrics: j('metrics.json'), errorState: j('error-state.json').errors.map((e) => e.message), logs: [{ file: 'search.log', lines: logs, truncated: false }] };

const red = D.redactRun(run);
const rs = JSON.stringify(red);
const leaks = ['"hostname"', '"user"', '"displayUsername"', 'user-redacted', 'A User', 'ip-10-0-0-1', 'main-example-org-a1b2c3', 'ws-9f8e7d', '203.0.113.10', 'auth0|', 'Bearer abc', 'lookups/pulse_assets.csv'].filter((s) => rs.includes(s));
t(`redactRun leaves nothing (${leaks.join(', ')})`, leaks.length === 0);
t('redactRun keeps the query', red.job.query.includes('summarize first_seen=min(_time)'));
t('redactRun does not change its input', run.job.user === 'user-redacted');

const findings = D.diagnoseRun(red, { load: 'daily' });
const dg = D.runDigest(red, findings, { load: 'daily' });
t('digest ≤ 30 KB', Buffer.byteLength(dg) <= 30 * 1024);
t('digest has the query and every finding title', dg.includes('summarize first_seen=min(_time)') && findings.length > 0 && findings.every((f) => dg.includes(f.title)));
const nWarn = dg.split('\n').filter((l) => /(warn|error): /.test(l) && /line \d+/.test(l)).length;
t(`digest has at most 200 warn/error lines (${nWarn})`, nWarn <= 200);
t('digest has no info lines', !dg.includes('info 5'));
}

const digest = 'DIGEST ' + 'd'.repeat(20 * 1024);
const turns = [];
for (let i = 0; i < 20; i++) turns.push({ role: 'user', content: `q${i} ` + 'x'.repeat(4096) }, { role: 'assistant', content: `a${i} ` + 'y'.repeat(4096) });
const th = D.aiThread(digest, turns);
const size = th.reduce((n, m) => n + Buffer.byteLength(m.content), 0);
t('aiThread ≤ AI_THREAD_MAX, digest first, newest kept, oldest dropped',
  size <= D.AI_THREAD_MAX && th[0].content === digest && th[0].role === 'user' && th.at(-1).content.startsWith('a19') && !th.some((m) => m.content.startsWith('q0 ')) && th[1].role === 'user');
t('aiThread keeps everything when small', D.aiThread('d', turns.slice(0, 2)).length === 3);
t('system prompt carries the catalog', ['oom', 'rows-cap', 'notify-preview', 'sort-cap', 'too-long'].every((id) => D.AI_SYSTEM_PROMPT.includes(id + ':')));

process.exit(fail ? 1 : 0);
