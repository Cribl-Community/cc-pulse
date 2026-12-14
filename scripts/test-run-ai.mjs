// Ask AI about a run (spec 078 D10). Run: node scripts/test-run-ai.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-ai-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/runAi.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'a.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const A = await import(join(tmp, 'a.mjs'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/runDoctor.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'd.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const D = await import(join(tmp, 'd.mjs'));

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const calls = [];
const fake = async (ai, system, user) => { calls.push({ ai, system, user }); return `answer ${calls.length} {"type":"deploy"}`; };
const ai = { provider: 'cribl', model: 'm' };
const digest = 'DIGEST redacted';

let turns = await A.askAboutRun(fake, ai, digest, []);
t('first call: digest is the first user message', calls[0].user.length === 1 && calls[0].user[0].role === 'user' && calls[0].user[0].content === digest);
t('first call: catalog system prompt', calls[0].system === D.AI_SYSTEM_PROMPT);
t('answer kept as plain text, nothing parsed', turns[turns.length - 1].content === 'answer 1 {"type":"deploy"}' && turns.length === 1);

turns = await A.askAboutRun(fake, ai, digest, turns, 'and then?');
const u = calls[1].user;
t('follow-up sends [digest, answer, question]', u.length === 3 && u[0].content === digest && u[1].role === 'assistant' && u[1].content === 'answer 1 {"type":"deploy"}' && u[2].content === 'and then?');

const big = 'x'.repeat(20000);
let long = [];
for (let i = 0; i < 8; i++) long = await A.askAboutRun(async () => big, ai, digest, long, big);
const last = (await (async () => { await A.askAboutRun(fake, ai, digest, long, 'q'); return calls[calls.length - 1].user; })());
t('thread capped, digest kept', last[0].content === digest && last.reduce((n, m) => n + m.content.length, 0) <= D.AI_THREAD_MAX + 1);

let threw = false;
try { await A.askAboutRun(async () => { throw new Error('boom'); }, ai, digest, [], 'q'); } catch (e) { threw = e.message === 'boom'; }
t('a failing complete() rejects so the UI can show a note', threw);

t('AI off: external provider without a key', A.aiIsOff({ provider: 'openai' }) && !A.aiIsOff({ provider: 'openai', apiKeySet: true }) && !A.aiIsOff({ provider: 'cribl' }));

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all ok');
