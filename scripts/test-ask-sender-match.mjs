// R5: Ask actions resolve a display name or a received name before setOverride.
// A display name must not become the override key, and ack must not drop the step.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-r5-'));
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const ask = strip(readFileSync(join(root, 'src/components/AskBar.tsx'), 'utf8'));
ok(/matchesSender\(/.test(ask), 'Ask bar calls matchesSender');
ok(/resolveAskAsset\(/.test(ask), 'mute, unmute, ack, and threshold resolve the sender');
ok(!/x\.asset === a\.asset/.test(ask), 'ack does not require the action string to equal the received name');
ok(!/asset:\s*a\.asset/.test(ask), 'setOverride does not take the action string as the sender key');
ok(/askAsset\(a\.asset/.test(ask), 'each sender action resolves a.asset before it runs');
ok(/!inventory\[e\.asset\]\?\.team\)\.map\(\(e\) => ctxSender\(e\.asset, inventory\)\)/.test(ask), 'the ownerless list names senders by their display name');
ok(!/\.map\(\(e\) => e\.asset\)/.test(ask), 'the ownerless list is not received names only');

const esbuild = await import('esbuild');
const out = join(tmp, 'names.mjs');
await esbuild.build({
  entryPoints: [join(root, 'src/lib/senderNames.ts')],
  bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent',
});
const { resolveAskAsset } = await import(out);

const INPUT = 'syslog:in_syslog';
const OTHER = 'syslog:other';
const fleet = [
  { asset: 'ntp-01', input: INPUT },
  { asset: '10.1.2.4', input: INPUT },
  { asset: '10.9.9.9', input: OTHER },
  { asset: 'plain', input: INPUT },
];
const inv = {
  'ntp-01': { name: 'ntp-paris-01' },
  '10.1.2.4': { name: 'fw-paris-01' },
  '10.9.9.9': { name: 'fw-paris-01' },
  '007200001234': { name: 'PA-3260-PAR-A' },
  plain: {},
};

ok(resolveAskAsset('ntp-paris-01', fleet, inv, INPUT) === 'ntp-01', 'display name resolves to the received name');
ok(resolveAskAsset('NTP-PARIS-01', fleet, inv, INPUT) === 'ntp-01', 'display name match is case-insensitive');
ok(resolveAskAsset('ntp-01', fleet, inv, INPUT) === 'ntp-01', 'received name stays the received name');
ok(resolveAskAsset('ntp-paris-01 (ntp-01)', fleet, inv, INPUT) === 'ntp-01', 'display (received) uses the received name');
ok(resolveAskAsset('ntp-0', fleet, inv, INPUT) === 'ntp-01', 'a unique substring matches the sender');
ok(resolveAskAsset('fw-paris-01', fleet, inv, INPUT) === '10.1.2.4', 'same display name on this input resolves here');
ok(resolveAskAsset('fw-paris-01', fleet, inv, OTHER) === '10.9.9.9', 'same display name on the other input resolves there');
ok(resolveAskAsset('fw-paris-01', fleet, inv) === undefined, 'the same display name with no input is ambiguous');
ok(resolveAskAsset('paris', fleet, inv, INPUT) === undefined, 'a substring that hits two senders on the input is not written');
ok(resolveAskAsset('plain', fleet, inv, INPUT) === 'plain', 'a sender with no display name stays the received name');
ok(resolveAskAsset('PA-3260-PAR-A', fleet, inv, INPUT) === '007200001234', 'a display name in inventory still resolves when the sender is not on this input');
ok(resolveAskAsset('brand-new-host', fleet, inv, INPUT) === 'brand-new-host', 'an unknown received name is kept');
ok(resolveAskAsset('', fleet, inv, INPUT) === undefined, 'an empty name resolves to nothing');
ok(resolveAskAsset('zzz', fleet, inv, INPUT) === 'zzz', 'a name that matches nobody is kept as a received name');

const aiOut = join(tmp, 'ai.mjs');
await esbuild.build({
  entryPoints: [join(root, 'src/lib/ai.ts')],
  bundle: true, format: 'esm', platform: 'neutral', outfile: aiOut, logLevel: 'silent',
});
globalThis.window ??= { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '' };
const { systemPrompt } = await import(aiOut);
const prompt = systemPrompt({ dataset: 'pulse_lake' }, 'ctx');
ok(/display name or its received name/.test(prompt), 'the system prompt tells the model that a change action may use either name');

if (fail) process.exit(1);
console.log('ask-sender-match: ok');
