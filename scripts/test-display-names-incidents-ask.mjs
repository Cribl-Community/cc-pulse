// Spec 070 F9: display names on Incidents and in Ask context / system prompt.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-f9-'));
let fail = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.log(`FAIL ${msg}`); } };

const inc = readFileSync(join(root, 'src/pages/Incidents.tsx'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
ok(/senderLabel\(/.test(inc), 'Incidents.tsx calls senderLabel');
ok(/to=\{assetPath\(/.test(inc) && !/to=\{assetPath\(lead\)\}>\{lead\.asset\}/.test(inc), 'incident links use assetPath without showing raw asset as link text only');
ok(/color="subtle"/.test(inc), 'Incidents shows received name in subtle Text');

const ask = readFileSync(join(root, 'src/components/AskBar.tsx'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
ok(/senderLabel\(/.test(ask), 'AskBar uses senderLabel');
ok(/ctxSender\(e\.asset, inventory\)/.test(ask) && /ctxSender\(a, inventory\)/.test(ask), 'AskBar context formats suspicious senders and inventory');

execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/senderNames.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'names.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const N = await import(join(tmp, 'names.mjs'));
const inv = { 'ntp-01': { name: 'ntp-paris-01' }, plain: {} };
const fmt = (asset, inventory) => {
  const { label, received } = N.senderLabel(asset, inventory);
  return received ? `${label} (${received})` : asset;
};
ok(fmt('ntp-01', inv) === 'ntp-paris-01 (ntp-01)' && fmt('plain', inv) === 'plain', 'context sender formatting');

execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/ai.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'ai.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
globalThis.window ??= { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '' };
const A = await import(join(tmp, 'ai.mjs'));
const prompt = A.systemPrompt({ dataset: 'pulse_lake' }, 'ctx');
ok(/display name/i.test(prompt) && /parentheses/i.test(prompt) && /when they differ/i.test(prompt), 'systemPrompt mentions display names in answers');

if (fail) process.exit(1);
console.log('display-names-incidents-ask: ok');