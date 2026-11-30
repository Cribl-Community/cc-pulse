// Spec 044 §2: ui/guidance KV helper + source-level assertions. Run: node scripts/test-next-steps.mjs
import { readFileSync, readdirSync, statSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };

const tmp = mkdtempSync(join(tmpdir(), 'pulse-ns-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/guidanceKv.ts'), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, 'k.mjs')}`], { stdio: 'pipe' });
globalThis.window = { CRIBL_API_URL: 'http://x/api/v1' };
const store = {}; let failPut = false;
globalThis.fetch = async (url, init = {}) => {
  const key = String(url).split('/kvstore/')[1];
  if (init.method === 'PUT') { if (failPut) return new Response('no', { status: 500 }); store[key] = init.body; return new Response('', { status: 200 }); }
  return key in store ? new Response(store[key], { status: 200 }) : new Response('', { status: 404 });
};
const K = await import(join(tmp, 'k.mjs'));
ok(JSON.stringify(await K.loadGuidance()) === '{}', 'empty KV reads as {}');
const d = await K.dismissNudge('add-channel', '1', new Date('2026-11-25T10:00:00Z'));
ok(d['add-channel'].key === '1' && d['add-channel'].at === '2026-11-25T10:00:00.000Z', 'dismiss returns { at, key }');
ok(JSON.parse(store['ui/guidance'])['add-channel'].key === '1', 'written to KV key ui/guidance');
await K.dismissNudge('check-identity', 'a/b');
const all = await K.loadGuidance();
ok(all['add-channel'] && all['check-identity'].key === 'a/b', 'a second dismissal keeps the first');
failPut = true;
let threw = false; try { await K.dismissNudge('x', '1'); } catch { threw = true; }
ok(threw, 'a failed write rejects');

const ov = read('src/pages/Overview.tsx'), card = read('src/components/NextStepsCard.tsx'), setup = read('src/pages/Setup.tsx');
ok(!/Heartbeats arrive every 5 minutes/.test(ov) && !/Waiting for the first heartbeats/.test(ov), 'Overview: old waiting text removed');
ok(/NextStepsCard/.test(ov) && /nudges\(/.test(read('src/components/useNextSteps.ts')),'Overview renders NextStepsCard built on nudges()');
ok(/Next steps/.test(card) && /Could not save — try again/.test(card) && /if \(!items\.length\) return null/.test(card), 'card title, failure text, empty → null');
ok(/<NextStepsCard/.test(setup) && /<AddChannelModal/.test(setup) && !/navigate\(['"`]\/settings\/alerts/.test(setup), 'Setup renders the card and AddChannelModal, no navigate to /settings/alerts');
const files = [];
(function walk(dir) { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } })(join(root, 'src'));
ok(!files.some((f) => /\b(localStorage|sessionStorage)\b/.test(readFileSync(f, 'utf8'))), 'no localStorage/sessionStorage in src/');

process.exit(fail ? 1 : 0);
