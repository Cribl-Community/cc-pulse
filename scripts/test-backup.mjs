// Spec 043 D3 / §7: backup step, 5 rotating slots, restorePlan. Run: node scripts/test-backup.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-bk-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const load = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
};
const B = await load('src/lib/backup.ts', 'backup');
const D = await load('src/lib/deploy.ts', 'deploy');

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const CSV = { 'pulse_overrides.csv': 'input,asset\na,b\n', 'pulse_assets.csv': 'asset,owner\nx,y\n' };
const stub = () => {
  const kv = new Map(); const calls = [];
  globalThis.window = { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '' };
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace(/^.*\/api\/v1/, '');
    const method = (init.method ?? 'GET').toUpperCase();
    const raw = typeof init.body === 'string' ? init.body : undefined;
    calls.push({ path, method, raw });
    const json = (v) => new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json' } });
    if (path.startsWith('/kvstore/')) {
      const k = path.slice(9);
      if (method === 'PUT') { kv.set(k, raw); return new Response('', { status: 200 }); }
      return kv.has(k) ? new Response(kv.get(k), { status: 200 }) : new Response('nf', { status: 404 });
    }
    if (path.endsWith('/search/saved') && method === 'GET') return json({ items: [{ id: 'pulse_a', query: 'q' }, { id: 'mine', query: 'z' }] });
    if (path.endsWith('/notifications') && method === 'GET') return json({ items: [{ id: 'pulse_n', disabled: true, targets: [] }] });
    if (path.endsWith('/system/lookups') && method === 'GET') return json({ items: Object.keys(CSV).map((id) => ({ id })) });
    const m = /\/system\/lookups\/([^/]+)\/content\?raw=1$/.exec(path);
    if (m) return new Response(CSV[m[1]], { status: 200, headers: { 'content-type': 'text/csv' } });
    if (path.includes('?filename=')) return json({ filename: 'f.tmp' });
    return json({ items: [] });
  };
  return { kv, calls };
};

// Plan shape.
const s = { dataset: 'pulse_metrics', destination: 'pulse_lake', rollup: 'off', notify: { targets: ['system_notifications'], email: 'a@b.c' },
  learning: { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 },
  rollCall: { hour: 7, tz: 'UTC', allClear: false } };
for (const ld of ['standard', 'daily']) {
  stub();
  const plan = D.alertsPlan({ ...s, searchLoad: ld }, true, undefined, []);
  t(`${ld}: backup is first`, plan[0].id === 'backup');
  t(`${ld}: every other step needs backup`, plan.slice(1).every((x) => x.needs?.includes('backup')));
  t(`${ld}: exactly one backup`, plan.filter((x) => x.id === 'backup').length === 1);
}

// Rotation.
const env = stub();
const step = B.backupStep('standard', 'test');
const sets = [];
for (let i = 0; i < 7; i++) {
  await step.run();
  const idx = JSON.parse(env.kv.get('backups/index'));
  sets.push(idx.length);
  if (i < 5) t(`run ${i} wrote slot-${i}`, env.kv.has(`backups/slot-${i}`) && idx.some((e) => e.slot === i));
  await new Promise((r) => setTimeout(r, 3));
}
t('index grows to 5 then stays', sets.join() === '1,2,3,4,5,5,5');
const puts = env.calls.filter((c) => c.method === 'PUT' && /slot-/.test(c.path)).map((c) => c.path.slice(-1));
t('slots fill 0..4 then the oldest is overwritten (0, 1)', puts.join() === '0,1,2,3,4,0,1');
t('no DELETE', env.calls.every((c) => c.method !== 'DELETE'));
t('one GET saved, one GET notifications per run', env.calls.filter((c) => c.method === 'GET' && c.path.endsWith('/search/saved')).length === 7
  && env.calls.filter((c) => c.method === 'GET' && c.path.endsWith('/notifications')).length === 7);
t('index is written after the slot', env.calls.filter((c) => c.method === 'PUT').slice(0, 2).map((c) => c.path.split('/').pop()).join() === 'slot-0,index');

const slot0 = JSON.parse(env.kv.get('backups/slot-0'));
t('slot holds raw CSV', slot0.lookups.find((l) => l.id === 'pulse_overrides.csv')?.csv === CSV['pulse_overrides.csv']);
t('slot shape', slot0.saved.length === 1 && slot0.notifications.length === 1 && slot0.reason === 'test' && slot0.load === 'standard' && !!slot0.at && !!slot0.app);
const idx = JSON.parse(env.kv.get('backups/index'));
t('index counts', idx.every((e) => e.counts.saved === 1 && e.counts.notifications === 1 && e.counts.lookups === 2 && e.load === 'standard'));
t('content?raw=1 was fetched per lookup', env.calls.filter((c) => /content\?raw=1$/.test(c.path)).length === 14);

// restorePlan
const env2 = stub();
await B.backupStep('standard', 'seed').run();
env2.calls.length = 0;
const rp = B.restorePlan(0);
t('restore starts with backup', rp[0].id === 'backup' && rp.slice(1).every((x) => x.needs?.includes('backup')));
for (const st of rp) await st.run();
t('restore writes only Search paths, no DELETE', env2.calls.filter((c) => c.method !== 'GET' && !c.path.startsWith('/kvstore/')).every((c) => c.path.startsWith('/m/default_search/') && c.method !== 'DELETE'));
t('restore never touches Stream', env2.calls.every((c) => !/\/products\/stream|\/packs|\/routes|\/master\//.test(c.path)));
const firstWrite = env2.calls.findIndex((c) => c.method !== 'GET' && !c.path.startsWith('/kvstore/'));
const firstBackupPut = env2.calls.findIndex((c) => c.method === 'PUT' && c.path.startsWith('/kvstore/backups/slot-'));
t('backup precedes the first restore write', firstBackupPut >= 0 && firstBackupPut < firstWrite);
t('lookup CSV restored as uploaded', env2.calls.some((c) => c.method === 'PUT' && c.path.includes('?filename=pulse_overrides.csv') && c.raw === CSV['pulse_overrides.csv']));
t('saved search written back', env2.calls.some((c) => /\/search\/saved(\/pulse_a)?$/.test(c.path) && c.method !== 'GET' && JSON.parse(c.raw).id === 'pulse_a'));

// Review R3: with all 5 slots full, restoring the oldest slot must not let the backup step overwrite it first.
t('chooseSlot never picks the kept slot', B.chooseSlot([0, 1, 2, 3, 4].map((i) => ({ slot: i, at: `2026-01-0${i + 1}T00:00:00Z`, n: i + 1 })), 0) === 1
  && B.chooseSlot([0, 1, 2, 3, 4].map((i) => ({ slot: i, at: `2026-01-0${i + 1}T00:00:00Z`, n: i + 1 }))) === 0
  && B.chooseSlot([{ slot: 1, at: '2026-01-01T00:00:00Z' }], 0) === 2);
const fullIndex = (slot0) => [0, 1, 2, 3, 4].map((i) => ({ slot: i, at: `2026-01-0${i + 1}T10:00:00Z`, n: i + 1, app: '0.1.0', load: 'standard',
  counts: i === 0 ? slot0.counts : { saved: 1, notifications: 1, lookups: 2 }, ...(i === 0 && slot0.pack ? { pack: slot0.pack } : {}) }));
{
  const env3 = stub();
  const old = { at: '2026-01-01T10:00:00Z', app: '0.1.0', load: 'standard', reason: 'old', saved: [{ id: 'pulse_old', query: 'old query' }],
    notifications: [{ id: 'pulse_old_n', disabled: true, targets: [] }], lookups: [{ id: 'pulse_overrides.csv', csv: 'input,asset\nOLD,OLD\n' }] };
  const oldRaw = JSON.stringify(old);
  env3.kv.set('backups/slot-0', oldRaw);
  for (let i = 1; i < 5; i++) env3.kv.set(`backups/slot-${i}`, JSON.stringify({ ...old, reason: `r${i}`, saved: [{ id: `pulse_s${i}` }] }));
  env3.kv.set('backups/index', JSON.stringify(fullIndex({ counts: { saved: 1, notifications: 1, lookups: 1 } })));
  const plan = B.restorePlan(0);
  const results = [];
  for (const st of plan) results.push(await st.run());
  t('full slots: restoring the oldest slot leaves slot-0 as it was', env3.kv.get('backups/slot-0') === oldRaw);
  const slotPuts = env3.calls.filter((c) => c.method === 'PUT' && /\/kvstore\/backups\/slot-/.test(c.path)).map((c) => c.path.split('/').pop());
  t(`full slots: the restore's backup goes to the next oldest slot (${slotPuts.join()})`, slotPuts.join() === 'slot-1');
  t('full slots: slot-1 now holds the current state', JSON.parse(env3.kv.get('backups/slot-1')).saved[0]?.id === 'pulse_a');
  const idx3 = JSON.parse(env3.kv.get('backups/index'));
  t('full slots: index keeps slot-0 entry and has 5 entries', idx3.length === 5 && idx3.find((e) => e.slot === 0)?.at === '2026-01-01T10:00:00Z');
  t('full slots: the old saved search is written back, not the current one',
    env3.calls.some((c) => c.method !== 'GET' && /\/search\/saved(\/pulse_old)?$/.test(c.path) && JSON.parse(c.raw).query === 'old query')
    && !env3.calls.some((c) => c.method !== 'GET' && /\/search\/saved\/pulse_a$/.test(c.path)));
  t('full slots: the old lookup CSV is uploaded', env3.calls.some((c) => c.method === 'PUT' && c.path.includes('?filename=pulse_overrides.csv') && c.raw === old.lookups[0].csv));
  t('full slots: the slot is read before the backup writes', env3.calls.findIndex((c) => c.method === 'GET' && c.path === '/kvstore/backups/slot-0')
    < env3.calls.findIndex((c) => c.method === 'PUT' && /\/kvstore\/backups\/slot-/.test(c.path)));
  t('full slots: restore reports what it wrote back', results.includes('restored 1 saved search(es)'));
}
{
  // A pack-only slot (replacePackPlan) as the oldest of 5 full slots.
  const env4 = stub();
  const crbl = Buffer.from('fake-crbl-bytes').toString('base64');
  const packSlot = { at: '2026-01-01T10:00:00Z', app: '0.1.0', load: 'standard', reason: 'before replacing the edits on g1', saved: [], notifications: [], lookups: [],
    pack: { group: 'g1', version: '1.2.3', crbl } };
  const raw = JSON.stringify(packSlot);
  env4.kv.set('backups/slot-0', raw);
  env4.kv.set('backups/index', JSON.stringify(fullIndex({ counts: { saved: 0, notifications: 0, lookups: 0 }, pack: { group: 'g1', version: '1.2.3' } })));
  const plan = B.restorePlan(0, { pack: true });
  const out = [];
  for (const st of plan) out.push(await st.run());
  t('pack slot: slot-0 is not overwritten by the backup', env4.kv.get('backups/slot-0') === raw);
  t('pack slot: the pack is re-imported from the slot', out.includes('re-imported pack 1.2.3 on g1') && env4.calls.some((c) => c.method === 'PUT' && c.path.startsWith('/m/g1/packs?filename=')));
}
{
  // An empty slot: the backup step fails before saving anything, so nothing is written.
  const env5 = stub();
  const plan = B.restorePlan(3);
  let err = '';
  try { await plan[0].run(); } catch (e) { err = String(e?.message ?? e); }
  t('empty slot: the backup step fails and writes no KV slot', /slot-3 is empty/.test(err) && !env5.calls.some((c) => c.method === 'PUT'));
}

process.exit(fail ? 1 : 0);
