// Spec 043 D7: packEdits, .crbl unpacking, the pack step on an edited group, setPackVar. Run: node scripts/test-pack-edits.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-pe-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const load = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
};
const P = await load('src/lib/packEdits.ts', 'pe');
const D = await load('src/lib/deploy.ts', 'deploy');
const A = await load('src/lib/api.ts', 'api');

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };
const fx = (f) => readFileSync(join(root, 'specs/043-safe-upgrades/fixtures', f), 'utf8');

/* a tar builder */
const tar = (files) => {
  const parts = [];
  for (const [name, text] of Object.entries(files)) {
    const body = Buffer.from(text); const h = Buffer.alloc(512);
    h.write(name, 0); h.write('0000644\0', 100); h.write(body.length.toString(8).padStart(11, '0') + '\0', 124); h.write('0', 156);
    parts.push(h, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
};
const crbl = (files) => gzipSync(tar(files));

/* 1 · fixtures */
const shipped = { 'default/vars.yml': fx('vars.default_only.yml'), 'default/pipelines/pulse_heartbeat/conf.yml': fx('pulse_heartbeat.conf.yml') };
const onGroup = { 'default/vars.yml': fx('vars.merge.yml'), 'default/pipelines/pulse_heartbeat/conf.yml': fx('pulse_heartbeat.conf.yml') };
t('04-2025 fixtures → []', JSON.stringify(P.packEdits(shipped, onGroup)) === '[]');

/* 2 · a changed filter, and re-serialization alone */
const conf = fx('pulse_heartbeat.conf.yml');
const m = /^(\s*filter:\s*)(.+)$/m.exec(conf);
const e = P.packEdits(shipped, { ...onGroup, 'default/pipelines/pulse_heartbeat/conf.yml': conf.replace(m[0], `${m[1]}"false"`) });
t('changed filter → one row with path and both values', e.length === 1 && e[0].path === 'functions[0].filter' && e[0].shipped === 'true' && e[0].onGroup === 'false');
const a = 'functions:\n  - id: a\n    filter: "x == 1"\n    conf:\n      text: long folded\n        text here\n';
const b = "functions:\n- id: 'a'\n  filter: 'x == 1'\n  conf:\n    text: 'long folded text here'\n";
t('quotes / folding / indentation alone → none', P.packEdits({ 'f.yml': a }, { 'f.yml': b }).length === 0);
const e3 = P.packEdits({ 'f.yml': a }, { 'f.yml': b.replace('x == 1', 'x == 2') });
t('nested path functions[0].filter', e3.length === 1 && e3[0].path === 'functions[0].filter');
t('a user change to PULSE_SOURCE_LABEL is an edit', P.packEdits(shipped, { ...onGroup, 'default/vars.yml': fx('vars.merge.yml').replace(`value: "'(source)'"`, `value: "'(x)'"`) }).length === 1);

/* 3 · tar reader */
const un = await P.unpackCrbl(crbl({ 'default/vars.yml': 'a: 1\n', 'default/pipelines/p/conf.yml': 'x: ' + 'y'.repeat(700) + '\n' }));
t('tar reader extracts a gzipped tar', un['default/vars.yml'] === 'a: 1\n' && un['default/pipelines/p/conf.yml'].length === 704 && Object.keys(un).length === 2);

/* 4 · the pack step on an edited group, setPackVar */
const calls = [];
// `fault` (R7): 'safe403' = merge_safe answers 403, 'safe500' = 500, 'default404' = the default_only export fails,
// 'corrupt' = the merge export is not a .crbl, 'throw' = the merge_safe fetch itself throws.
const stub = (editedConf, fault) => {
  calls.length = 0;
  globalThis.window = { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '' };
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace(/^.*\/api\/v1/, ''); const method = (init.method ?? 'GET').toUpperCase();
    calls.push({ method, path, body: init.body });
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    if (/\/packs$/.test(path) && method === 'GET') return json({ items: [{ id: 'cribl-pulse', version: '0.0.1' }] });
    if (/export\?mode=merge_safe/.test(path)) {
      if (fault === 'throw') throw new TypeError('Failed to fetch');
      if (fault === 'safe403') return json({ message: 'Forbidden' }, 403);
      if (fault === 'safe500') return json({ message: 'boom' }, 500);
      return editedConf ? json({ message: 'conflicts in default/pipelines/pulse_heartbeat/conf.yml' }, 409) : new Response('x', { status: 200 });
    }
    if (/export\?mode=default_only/.test(path)) return fault === 'default404' ? json({ message: 'nope' }, 404) : new Response(crbl(shipped));
    if (/export\?mode=merge/.test(path) && fault === 'corrupt') return new Response('not a gzip at all');
    if (/export\?mode=merge/.test(path)) return new Response(crbl({ ...onGroup, 'default/pipelines/pulse_heartbeat/conf.yml': conf.replace(m[0], `${m[1]}"false"`) }));
    if (/\/lib\/vars\//.test(path) && method === 'GET') return json({ items: [{ id: 'PULSE_WORKER_GROUP', label: 'Worker Group name', tags: 'pulse' }] });
    if (/kvstore\/keys\/g/.test(path)) return json({ a: 'b' });
    return json({ items: [] });
  };
};
stub(true);
const pack = D.deployPlan('g', [], { dataset: 'pulse_metrics', destination: 'pulse_lake' }).find((s) => s.id === 'pack');
const msg = await pack.run();
t(`edited group: message (${msg})`, /^pack \S+ kept: edited on the group \(1 change\), not upgraded/.test(msg));
t('edited group: no PATCH of the pack source, no upload', !calls.some((c) => /\/packs/.test(c.path) && /^(PATCH|PUT|POST)$/.test(c.method)));
const patches = calls.filter((c) => c.method === 'PATCH' && /lib\/vars/.test(c.path));
t('edited group: variables still set', patches.length >= 1 && patches.some((c) => /PULSE_WORKER_GROUP/.test(c.path)));
t("setPackVar PATCH keeps label and tags", patches.every((c) => !/PULSE_WORKER_GROUP/.test(c.path) || (JSON.parse(c.body).label === 'Worker Group name' && JSON.parse(c.body).tags === 'pulse')));

stub(false);
await D.deployPlan('g', [], { dataset: 'pulse_metrics', destination: 'pulse_lake' }).find((s) => s.id === 'pack').run().catch(() => {});
t('unedited group: pack source is PATCHed (upgrade goes on)', calls.some((c) => c.method === 'PATCH' && /\/packs\/cribl-pulse$/.test(c.path)));

/* 5 · R7: fail closed. An export that can't be read keeps the pack: no upload, no PATCH of the pack source. */
for (const fault of ['safe403', 'safe500', 'default404', 'corrupt', 'throw']) {
  stub(true, fault);
  let rejected = false;
  try { await D.groupPackEdits('g'); } catch { rejected = true; }
  t(`${fault}: groupPackEdits throws instead of returning [] (unedited)`, rejected);
  stub(true, fault);
  const out = await D.deployPlan('g', [], { dataset: 'pulse_metrics', destination: 'pulse_lake' }).find((s) => s.id === 'pack').run().catch((e) => `threw ${e?.message}`);
  t(`${fault}: pack step keeps the pack (${out})`, /^pack 0\.0\.1 kept: its edits on the group could not be read \(.+\), not upgraded/.test(out));
  t(`${fault}: no upload, no PATCH of the pack source`, !calls.some((c) => /\/packs/.test(c.path) && /^(PATCH|PUT|POST)$/.test(c.method)));
  t(`${fault}: Pulse's variables still set`, calls.some((c) => c.method === 'PATCH' && /lib\/vars\/PULSE_WORKER_GROUP/.test(c.path)));
}
t('403: the message names the status', await (async () => { stub(true, 'safe403');
  const out = await D.deployPlan('g', [], { dataset: 'pulse_metrics', destination: 'pulse_lake' }).find((s) => s.id === 'pack').run();
  return /merge_safe: 403/.test(out) && /\/m\/g\/packs\/cribl-pulse\/export/.test(out); })());

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all ok');
