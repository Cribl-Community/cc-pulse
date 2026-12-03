// T4: acknowledge dialogs and the asset empty state name senders via senderLabel, not the raw key.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.log(`FAIL ${msg}`); } };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const asset = strip(readFileSync(join(root, 'src/pages/Asset.tsx'), 'utf8'));
ok(/senderPlain\(asset,\s*inventory\)/.test(asset), 'Asset empty state and ack modal call senderPlain');
ok(!/title=\{`Acknowledge \$\{asset\}\?`/.test(asset), 'Asset ack modal title is not the raw received name');
ok(!/when \{asset\} sends again/.test(asset), 'Asset ack body does not name the sender by raw key only');

const ov = strip(readFileSync(join(root, 'src/pages/Overview.tsx'), 'utf8'));
ok(/senderPlain\(ack\.asset,\s*inventory\)/.test(ov), 'Overview ack success text and modal call senderPlain');
ok(!/title=\{`Acknowledge \$\{ack\?\.asset/.test(ov), 'Overview ack modal title is not the raw received name');
ok(!/\$\{ack\.asset\} acknowledged/.test(ov), 'Overview ack success text is not the raw received name only');

const esbuild = await import('esbuild');
const out = join(root, 'node_modules/.cache-pulse-test-sender-plain.mjs');
await esbuild.build({
  entryPoints: [join(root, 'src/lib/senderNames.ts')],
  bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent',
});
const { senderPlain } = await import(out);
ok(senderPlain('ntp-01', { 'ntp-01': { name: 'ntp-paris-01' } }) === 'ntp-paris-01 (ntp-01)', 'senderPlain: display with received in parentheses');
ok(senderPlain('plain', {}) === 'plain', 'senderPlain: received name alone when no display name');

if (fail) process.exit(1);
console.log('ack-sender-label: ok');