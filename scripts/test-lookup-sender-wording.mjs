// Spec 045 review: the pulse_assets lookup step's result is shown under the step.
// "asset(s)" hides from check-045 (a "(" reads as a call). Run the step and read what it returns.
// Run: node scripts/test-lookup-sender-wording.mjs
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-ls-'));
const esbuild = await import('esbuild');
const out = join(tmp, 'deploy.mjs');
await esbuild.build({
  entryPoints: [join(root, 'src/lib/deploy.ts')],
  bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'],
  outfile: out, logLevel: 'silent',
  define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false' },
});

const API = 'http://x/api/v1';
globalThis.window = { CRIBL_API_URL: API, CRIBL_BASE_PATH: '' };
const inv = { 'host-a': { team: 'net' }, 'host-b': { criticality: 2 } };
globalThis.fetch = async (url, init = {}) => {
  const path = String(url).replace(API, '');
  const method = (init.method ?? 'GET').toUpperCase();
  const res = (v, status = 200) => new Response(typeof v === 'string' ? v : JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
  if (path.startsWith('/kvstore/')) {
    const key = path.slice('/kvstore/'.length);
    if (key === 'inventory') return res(inv);
    if (key === 'clusters') return res({});
    if (key === 'policies/classify') return res([]);
    return res('not found', 404);
  }
  if (/\/system\/lookups\?filename=/.test(path) && method === 'PUT') return res({ filename: 'pulse_assets.csv.tmp' });
  if (/\/system\/lookups/.test(path) && method === 'GET') return res({ items: [{ id: 'pulse_assets.csv' }] });
  if (/\/system\/lookups/.test(path) && (method === 'POST' || method === 'PATCH')) return res({ items: [] });
  return res({ items: [] });
};

const D = await import(out);
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const recorded = [];
const steps = D.lookupSteps((kind, id, body) => recorded.push({ kind, id, body }));
const assets = steps.find((s) => s.id === 'assets');
t('lookup step id stays assets (pulse_assets.csv)', assets?.id === 'assets' && assets.title === 'Lookup pulse_assets.csv');
const msg = await assets.run();
t('pulse_assets step reports sender(s), not asset(s)', msg === 'published 2 sender(s)' && !/asset\(s\)/.test(msg) && !/\bassets?\b/i.test(msg));
t('the upload is still lookup pulse_assets.csv with the asset column', recorded.length === 1 && recorded[0].kind === 'lookup' && recorded[0].id === 'pulse_assets.csv' && String(recorded[0].body).startsWith('asset,criticality,'));

process.exit(fail ? 1 : 0);
