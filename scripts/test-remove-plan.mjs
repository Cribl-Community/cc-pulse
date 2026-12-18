// Spec 085 F4: removePlan on scripts/fixtures/085/org-scan.json.
// Run: node scripts/test-remove-plan.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-plan-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const out = join(tmp, 'remove.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/remove.ts')], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], outfile: out, logLevel: 'silent',
  define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/app-ui/cc-pulse', location: { href: 'http://org/', origin: 'http://org' },
  addEventListener() {}, removeEventListener() {} };
const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/085/org-scan.json'), 'utf8'));
const calls = [];
let status404 = null;
/** What the fake org answers to a GET (a deep copy, so a test can change the org after the scan). */
let served = JSON.parse(JSON.stringify(fx.reads));
globalThis.fetch = async (url, init = {}) => {
  const path = String(url).replace('http://org/api/v1', '');
  const method = init.method ?? 'GET';
  let body; try { body = init.body ? JSON.parse(init.body) : undefined; } catch { body = init.body; }
  calls.push({ method, path, body });
  if (status404 && path === status404) return new Response('{}', { status: 404 });
  if (path === '/kvstore/keys') return new Response(JSON.stringify(fx.kvKeys[body.prefix] ?? []), { status: 200 });
  if (method === 'GET' && served[path] !== undefined) return new Response(JSON.stringify(served[path]), { status: 200 });
  return new Response('{}', { status: 200 });
};
const R = await import(out);
let fail = 0;
const t = (name, cond) => { console.log(`${cond ? 'ok' : 'FAIL'} ${name}`); if (!cond) fail++; };

const reads = { get: async (p) => { const v = fx.reads[p.split('?')[0]]; if (v === undefined) throw new Error(`404 ${p}`); return v; }, deployed: async () => fx.deployed };
const scan = await R.scanRemoval(reads, fx.settings);
const plan = R.removePlan(scan, { search: true, stream: true });
const ids = plan.map((s) => s.id);
t('step ids and order', isDeepStrictEqual(ids, ['search/backup', 'search/notifications', 'search/saved', 'search/lookups', 'search/kv',
  'g1/route', 'g1/commit', 'g1/deploy', 'g1/pack', 'g1/dest', 'g1/commit2', 'g1/deploy2', 'g1/kv',
  'g2/route', 'g2/commit', 'g2/deploy', 'g2/commit2', 'g2/deploy2', 'g2/kv',
  'g3/pack', 'g3/commit2', 'g3/deploy2', 'g3/kv']));
t('backup is a gate step', plan[0].gate === true);
t('removing steps volatile', plan.filter((s) => /\/(notifications|saved|lookups|route|pack|dest)$/.test(s.id)).every((s) => s.volatile === true));
const lanes = (p) => [...new Set(R.removePlan(scan, p).map((s) => s.id.split('/')[0]))];
t('search only', isDeepStrictEqual(lanes({ search: true, stream: false }), ['search']));
t('stream only', isDeepStrictEqual(lanes({ search: false, stream: true }), ['g1', 'g2', 'g3']));
const step = (id) => plan.find((s) => s.id === id);
const dels = () => calls.filter((c) => c.method === 'DELETE').map((c) => c.path);

calls.length = 0;
await step('g1/route').run();
const t1 = fx.reads['/m/g1/routes/default'].items[0];
const patch = calls.find((c) => c.method === 'PATCH');
if (!patch) console.log(JSON.stringify(calls));
t('route PATCH = table minus pulse_observer, order kept', patch?.path === '/m/g1/routes/default' && isDeepStrictEqual(patch.body, { ...t1, routes: t1.routes.filter((r) => r.id !== 'pulse_observer') }));
t('route step re-reads the table (GET before PATCH)', calls.findIndex((c) => c.method === 'GET' && c.path === '/m/g1/routes/default') >= 0
  && calls.findIndex((c) => c.method === 'GET' && c.path === '/m/g1/routes/default') < calls.findIndex((c) => c.method === 'PATCH'));

// R1: the org changes after the scan (a user adds a route and reorders the rest). A later run or Retry of g1/route
// must PATCH the table as it is now, minus pulse_observer, not the scan-time copy (which would revert the change).
{
  const now = JSON.parse(JSON.stringify(fx.reads['/m/g1/routes/default']));
  const tb = now.items[0];
  tb.routes = [...tb.routes].reverse();
  tb.routes.splice(1, 0, { id: 'added_later', name: 'added_later', filter: 'true', pipeline: 'passthru', output: 'default', final: false });
  served['/m/g1/routes/default'] = now;
  calls.length = 0;
  await step('g1/route').run();
  const p2 = calls.find((c) => c.method === 'PATCH');
  const want = { ...tb, routes: tb.routes.filter((r) => r.id !== 'pulse_observer') };
  t('Retry after the org changed: PATCH = the current table minus pulse_observer (added route kept, new order kept)',
    isDeepStrictEqual(p2?.body, want) && p2.body.routes.some((r) => r.id === 'added_later'));
  // The route is already gone (e.g. the first PATCH landed, then the step was retried): no PATCH at all.
  served['/m/g1/routes/default'] = { ...now, items: [want] };
  calls.length = 0;
  const msg = await step('g1/route').run();
  t('Retry when pulse_observer is already gone: no PATCH', !calls.some((c) => c.method === 'PATCH') && /already gone/.test(String(msg)));
  served = JSON.parse(JSON.stringify(fx.reads));
}
calls.length = 0; await step('g1/pack').run();
t('g1 pack delete', isDeepStrictEqual(dels(), ['/m/g1/packs/cribl-pulse']));
calls.length = 0; await step('g1/dest').run();
t('g1 dest delete', isDeepStrictEqual(dels(), ['/m/g1/system/outputs/pulse_lake']));
t('g2 pack and pulse_lake kept, no step', !ids.includes('g2/pack') && !ids.includes('g2/dest') && scan.groups.find((g) => g.group === 'g2').kept.length === 2);
calls.length = 0; await step('search/kv').run();
t('search kv', isDeepStrictEqual(dels(), ['/kvstore/deployments/search']));
calls.length = 0; await step('g1/kv').run();
t('g1 kv keys', isDeepStrictEqual(dels().sort(), ['deployments/g1', 'keys/g1', 'keychanges/g1', 'keycounts/g1', 'known/sources/g1', ...fx.kvKeys['known/senders/g1/']].map((k) => `/kvstore/${k}`).sort()));
calls.length = 0; status404 = `/m/default_search/notifications/${scan.search.notifications[0]}`;
let err; try { await step('search/notifications').run(); } catch (e) { err = e; }
t('404 on a DELETE counts as done', !err && dels().length === scan.search.notifications.length);
const all = [];
for (const s of plan) { if (s.id === 'search/backup') continue; calls.length = 0; try { await s.run(); } catch { /* commit needs a real org */ } all.push(...dels()); }
t('never settings/app, backups, runs, inventory, overrides, maintenance', all.length > 0 && !all.some((p) => /^\/kvstore\/(settings|backups|runs|inventory|overrides|maintenance)/.test(p)));

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all ok');
