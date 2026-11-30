// Spec 043 §7/§9: Backups Drawer texts, replacePackPlan (merge export saved before the pack PATCH), restore of a pack slot.
// Run: node scripts/test-backups-ui.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-bku-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const B = await (async () => {
  const out = join(tmp, 'backup.mjs');
  await esbuild.build({ entryPoints: [join(root, 'src/lib/backup.ts')], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
})();

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };
const read = (p) => readFileSync(join(root, p), 'utf8');

// Texts.
const e = { slot: 0, at: '2026-11-24T10:42:00Z', app: '1.2.0', load: 'standard', counts: { saved: 7, notifications: 12, lookups: 3 } };
t('holds text', B.holdsText(e) === '7 saved searches · 12 notifications · 3 lookups');
const q = B.restoreQuestion(e);
t('restore question names the counts', q.startsWith('Restore 7 saved searches, 12 notifications and 3 lookups from Nov 2') && /This overwrites what is in Cribl Search now\.$/.test(q));

// Replace: the merge export is saved in a slot before the pack PATCH.
const kv = new Map(); const calls = []; const bodies = []; let noCommit = false;
globalThis.window = { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '' };
globalThis.fetch = async (url, init = {}) => {
  const path = String(url).replace(/^.*\/api\/v1/, '');
  const method = (init.method ?? 'GET').toUpperCase();
  const raw = typeof init.body === 'string' ? init.body : undefined;
  calls.push(`${method} ${path}`);
  if (raw && !path.startsWith('/kvstore/')) { try { bodies.push({ path, json: JSON.parse(raw) }); } catch { /* not JSON */ } }
  const json = (v) => new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json' } });
  if (path === '/version/commit') return noCommit ? new Response(JSON.stringify({ message: 'nothing to commit' }), { status: 400, headers: { 'content-type': 'application/json' } })
    : json({ items: [{ commit: 'c0ffee1234' }] });
  if (path.startsWith('/kvstore/')) {
    const k = path.slice(9);
    if (method === 'PUT') { kv.set(k, raw); return new Response('', { status: 200 }); }
    return kv.has(k) ? new Response(kv.get(k), { status: 200 }) : new Response('nf', { status: 404 });
  }
  if (path.includes('export?mode=merge')) return new Response(new Uint8Array([1, 2, 3, 250]), { status: 200 });
  if (path.includes('?filename=')) return json({ source: 'file:x' });
  if (/\/m\/g1\/packs$/.test(path) && method === 'GET') return json({ items: [{ id: 'cribl-pulse', version: '1.2.0' }] });
  return json({ items: [] });
};
globalThis.fetch0 = globalThis.fetch;
const plan = B.replacePackPlan('g1');
t('replace plan: backup first, pack needs it', plan[0].id === 'backup_pack' && plan[1].needs.includes('backup_pack'));
await plan[0].run();
const slot = JSON.parse(kv.get('backups/slot-0'));
t('slot holds pack { group, version, crbl } as base64', slot.pack.group === 'g1' && slot.pack.version === '1.2.0' && slot.pack.crbl === Buffer.from([1, 2, 3, 250]).toString('base64'));
const idx = JSON.parse(kv.get('backups/index'));
t('index entry carries the pack', idx[0].pack?.group === 'g1' && B.holdsText(idx[0]).includes('pack 1.2.0 of g1'));

// Restore re-imports the pack.
calls.length = 0;
const rp = B.restorePlan(0, { pack: true });
t('restore plan: backup first', rp[0].id === 'backup');
t('restore plan has restore_pack only for a pack slot', rp.some((s) => s.id === 'restore_pack') && !B.restorePlan(0).some((s) => s.id === 'restore_pack'));
const msg = await rp.find((s) => s.id === 'restore_pack').run();
t('restore re-imports the pack (PUT upload, PATCH)', /re-imported pack 1\.2\.0 on g1/.test(msg) && calls.some((c) => /^PATCH .*\/m\/g1\/packs\/cribl-pulse$/.test(c)));
t('no DELETE', !calls.some((c) => c.startsWith('DELETE')));

// R6: a replace and a pack restore PATCH the group's config, then commit and deploy it (as the group lane does),
// so the pack reaches the workers and no later unrelated commit carries it unannounced.
const ids = (p) => p.map((s) => s.id);
const byId = (p, id) => p.find((s) => s.id === id);
const commitCalls = () => calls.filter((c) => c === 'POST /version/commit' || /^PATCH \/master\/groups\/[^/]+\/deploy$/.test(c));
t('replace plan: pack, then commit (needs pack), then deploy (needs commit)',
  ids(plan).join(',') === 'backup_pack,pack,commit,deploy' && byId(plan, 'commit').needs.includes('pack') && byId(plan, 'deploy').needs.includes('commit'));
t('replace plan: the commit names the group', /group g1: Pulse: replace the edits of cribl-pulse on g1/.test(byId(plan, 'commit').detail));
calls.length = 0; bodies.length = 0;
for (const s of plan.slice(1)) await s.run();
const packAt = calls.findIndex((c) => /^PATCH .*\/m\/g1\/packs\/cribl-pulse$/.test(c));
const commitAt = calls.indexOf('POST /version/commit');
const deployAt = calls.indexOf('PATCH /master/groups/g1/deploy');
t('replace: pack PATCH, then commit of g1, then deploy of that commit', packAt >= 0 && commitAt > packAt && deployAt > commitAt
  && bodies.some((b) => b.path === '/version/commit' && b.json.group === 'g1') && bodies.some((b) => b.path === '/master/groups/g1/deploy' && b.json.version === 'c0ffee1234'));
const rp2 = B.restorePlan(0, { pack: { group: 'g1' } });
t('restore plan of a pack slot: restore_pack, then commit (needs restore_pack), then deploy',
  ids(rp2).slice(-3).join(',') === 'restore_pack,commit,deploy' && byId(rp2, 'commit').needs.includes('restore_pack') && byId(rp2, 'commit').needs.includes('backup')
  && byId(rp2, 'deploy').needs.includes('commit') && /group g1:/.test(byId(rp2, 'commit').detail));
t('restore plan without a pack: no commit, no deploy (Search only)', !B.restorePlan(0).some((s) => s.id === 'commit' || s.id === 'deploy'));
calls.length = 0; bodies.length = 0;
for (const s of rp2.slice(-3)) await s.run();
t('restore: re-import PATCH, then commit of the slot\'s group, then deploy', commitCalls().join(',') === 'POST /version/commit,PATCH /master/groups/g1/deploy'
  && calls.findIndex((c) => /^PATCH .*\/m\/g1\/packs\/cribl-pulse$/.test(c)) < calls.indexOf('POST /version/commit')
  && bodies.some((b) => b.path === '/version/commit' && b.json.group === 'g1' && /slot-0/.test(b.json.message)));
// Nothing to commit (Stream answers "nothing to commit"): the deploy step does not deploy.
noCommit = true; calls.length = 0;
const rp3 = B.restorePlan(0, { pack: true });
for (const s of rp3.slice(-2)) await s.run();
t('restore: nothing new to commit, no deploy call', calls.includes('POST /version/commit') && !calls.some((c) => /\/deploy$/.test(c)));
noCommit = false;

// Source checks.
t('Setup: Backups… and Replace edits menu items, pack kept (edited)', /Backups…/.test(read('src/components/SetupAlerts.tsx')) && /Replace edits and upgrade the pack…/.test(read('src/pages/Setup.tsx')) && /pack kept \(edited\)/.test(read('src/pages/Setup.tsx')));
t('Drawer columns', ['When', 'Pulse version', 'Load', 'Holds'].every((c) => read('src/components/BackupsDrawer.tsx').includes(`label: '${c}'`)));
t('Replace says edits are lost', /are lost/.test(read('src/components/ReplaceEdits.tsx')));
process.exit(fail ? 1 : 0);
