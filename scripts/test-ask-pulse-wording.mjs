// Spec 045 F8 (D5): Ask Pulse system prompt, example questions, and Ask bar placeholders use sender wording.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-ask-wording-'));
let fail = 0;
const t = (msg, fn) => { let r; try { r = fn(); } catch (e) { r = `threw ${e.message}`; } if (r !== true) { fail++; console.log(`FAIL ${msg}`, r === false ? '' : r); } };

execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/ai.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'ai.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
globalThis.window ??= { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '' };
const A = await import(join(tmp, 'ai.mjs'));
const prompt = A.systemPrompt({ dataset: 'pulse_lake' }, 'ctx');
t('system prompt mentions sender', () => /\bsenders?\b/.test(prompt));
t('system prompt ties `asset` to sender name', () => /`asset`[^.]*sender|sender[^.]*`asset`/i.test(prompt));
t('system prompt mentions asset, host, and sender synonyms', () => /"asset"/.test(prompt) && /host/.test(prompt) && /"sender"/.test(prompt));
t('action types keep the asset key', () => {
  const src = readFileSync(join(root, 'src/lib/ai.ts'), 'utf8');
  return /type: 'mute'; input: string; asset: string/.test(src) && /"asset":"\.\."/.test(src);
});

const askBar = readFileSync(join(root, 'src/components/AskBar.tsx'), 'utf8');
const sug = askBar.match(/const SUGGESTIONS = (\[[\s\S]*?\]);/)?.[1] ?? '';
t('Ask bar suggestions contain no asset prose', () => !/\bassets?\b/i.test(sug));
const ph = askBar.match(/placeholder="([^"]+)"/)?.[1] ?? '';
t('Ask bar placeholder contains no asset prose', () => !/\bassets?\b/i.test(ph));

const qsrc = readFileSync(join(root, 'src/lib/questions.ts'), 'utf8');
const noComments = qsrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const stripped = noComments.replace(/\.\s*asset|\[e\.asset\]|\basset\b(?=[,)\]:])/g, '');
t('questions.ts has no asset prose outside field refs', () => !/\bassets?\b/i.test(stripped));

// check-045.mjs is a development gate that is not part of the public source: run the sweep where it exists.
if (existsSync(join(root, 'scripts/check-045.mjs'))) {
  const list = execFileSync('node', ['scripts/check-045.mjs', '--list'], { cwd: root, encoding: 'utf8' });
  for (const f of ['src/lib/ai.ts', 'src/lib/questions.ts', 'src/components/AskBar.tsx']) {
    t(`${f}: not on check-045 --list`, () => !list.split('\n').some((l) => l.startsWith(`${f}:`)));
  }
} else console.log('skip check-045 --list (development gate, not in this tree)');

if (fail) process.exit(1);
console.log('ask-pulse-wording: ok');