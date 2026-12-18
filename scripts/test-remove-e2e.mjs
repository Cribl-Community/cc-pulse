// Spec 085 F8: end-to-end removal against an in-memory fake Cribl org + KV, through the real PlanRunner (runAll).
// Run: node scripts/test-remove-e2e.mjs
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-e2e-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const out = join(tmp, 'e2e.mjs');
const entry = join(tmp, 'entry.ts');
writeFileSync(entry, `export * from ${JSON.stringify(join(root, 'src/lib/remove.ts'))};
export * from ${JSON.stringify(join(root, 'src/lib/plan.ts'))};`);
await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], outfile: out, logLevel: 'silent',
  define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/app-ui/cc-pulse', location: { href: 'http://org/', origin: 'http://org' },
  addEventListener() {}, removeEventListener() {} };

const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/085/org-scan.json'), 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));
const R = fx.reads;

// ---- the fake org ----
const org = {
  routes: {}, packs: {}, outputs: {},
  saved: clone(R['/m/default_search/search/saved'].items),
  notifications: clone(R['/m/default_search/notifications'].items),
  lookups: clone(R['/m/default_search/system/lookups'].items),
  datasets: clone(R['/products/lake/lakes/default/datasets']),
  targets: clone(R['/notification-targets']),
};
for (const g of ['g1', 'g2', 'g3', 'g4']) {
  org.routes[g] = clone(R[`/m/${g}/routes/default`]);
  org.packs[g] = clone(R[`/m/${g}/packs`].items);
  org.outputs[g] = clone(R[`/m/${g}/system/outputs`].items);
}
const routesBefore = clone(org.routes);
const kv = { 'settings/app': fx.settings, 'runs/last': { a: 1 }, inventory: { i: 1 }, overrides: { o: 1 }, maintenance: { m: 1 },
  'backups/index': { slots: [] }, 'backups/slot-0': { x: 1 }, 'keys/g1': { k: 1 }, 'deployments/g1': { group: 'g1' }, 'deployments/g2': { group: 'g2' } };
for (const keys of Object.values(fx.kvKeys)) for (const k of keys) kv[k] = { s: 1 };
const protectedKeys = ['settings/app', 'runs/last', 'inventory', 'overrides', 'maintenance'];
const protectedBefore = clone(Object.fromEntries(protectedKeys.map((k) => [k, kv[k]])));
const datasetsBefore = clone(org.datasets), targetsBefore = clone(org.targets);

const deletes = [];
const J = (b, status = 200) => new Response(JSON.stringify(b), { status });
const drop = (list, id) => { const i = list.findIndex((x) => x.id === id); if (i < 0) return J({ error: 'not found' }, 404); list.splice(i, 1); return J({}); };
globalThis.fetch = async (url, init = {}) => {
  const path = String(url).replace('http://org/api/v1', '');
  const [p] = path.split('?');
  const method = init.method ?? 'GET';
  let body; try { body = init.body ? JSON.parse(init.body) : undefined; } catch { body = init.body; }
  if (method === 'DELETE' && !p.startsWith('/kvstore/')) deletes.push(p);
  if (p === '/kvstore/keys') return J(Object.keys(kv).filter((k) => k.startsWith(body.prefix)));
  if (p.startsWith('/kvstore/')) {
    const k = p.slice(9);
    if (method === 'PUT') { kv[k] = body; return J({}); }
    if (method === 'DELETE') { delete kv[k]; return J({}); }
    return k in kv ? J(kv[k]) : J({ error: 'nf' }, 404);
  }
  if (p === '/version/commit') return J({ items: [{ commit: 'abcdef012345' }] });
  if (/^\/master\/groups\/[^/]+\/deploy$/.test(p)) return J({});
  const S = '/m/default_search';
  let m;
  if (p === `${S}/search/saved`) return J({ items: org.saved });
  if (p === `${S}/notifications`) return J({ items: org.notifications });
  if (p === `${S}/system/lookups`) return J({ items: org.lookups });
  if (/\/content$/.test(p)) return new Response('a,b\n', { status: 200 });
  if ((m = p.match(/^\/m\/default_search\/search\/saved\/(.+)$/)) && method === 'DELETE') return drop(org.saved, m[1]);
  if ((m = p.match(/^\/m\/default_search\/notifications\/(.+)$/)) && method === 'DELETE') return drop(org.notifications, m[1]);
  if ((m = p.match(/^\/m\/default_search\/system\/lookups\/(.+)$/)) && method === 'DELETE') return drop(org.lookups, m[1]);
  if (p === '/products/lake/lakes/default/datasets') return J(org.datasets);
  if (p === '/notification-targets') return J(org.targets);
  if (p === '/master/groups') return J(R['/master/groups']);
  if ((m = p.match(/^\/m\/([^/]+)\/routes\/default$/))) {
    if (method === 'PATCH') { org.routes[m[1]].items[0] = body; return J({ items: [body] }); }
    return J(org.routes[m[1]]);
  }
  if ((m = p.match(/^\/m\/([^/]+)\/packs$/))) return J({ items: org.packs[m[1]] });
  if ((m = p.match(/^\/m\/([^/]+)\/packs\/(.+)$/)) && method === 'DELETE') return drop(org.packs[m[1]], m[2]);
  if ((m = p.match(/^\/m\/([^/]+)\/system\/outputs$/))) return J({ items: org.outputs[m[1]] });
  if ((m = p.match(/^\/m\/([^/]+)\/system\/outputs\/(.+)$/)) && method === 'DELETE') return drop(org.outputs[m[1]], m[2]);
  return J({});
};

const M = await import(out);
let fail = 0;
const t = (name, cond) => { console.log(`${cond ? 'ok' : 'FAIL'} ${name}`); if (!cond) fail++; };

const reads = { get: async (p) => { const v = fx.reads[p.split('?')[0]]; if (v === undefined) throw new Error(`404 ${p}`); return v; }, deployed: async () => fx.deployed };
const scan = await M.scanRemoval(reads, fx.settings);
const plan = M.removePlan(scan, { search: true, stream: true });
const res = await M.runAll(plan, {}, () => {});
t('the run has no failed step', res.failed.length === 0);

// AC1: routes
const rowsOf = (g) => org.routes[g].items[0].routes;
t('no group has a pulse_observer route', Object.keys(org.routes).every((g) => !rowsOf(g).some((r) => r.id === 'pulse_observer')));
t('non-Pulse rows unchanged and in order', Object.keys(org.routes).every((g) =>
  JSON.stringify(rowsOf(g)) === JSON.stringify(routesBefore[g].items[0].routes.filter((r) => r.id !== 'pulse_observer'))));

// AC2: Search objects
t('no Pulse saved search / notification / lookup remains',
  org.saved.every((s) => !fx.expect.saved.includes(s.id)) && org.notifications.every((n) => !fx.expect.notifications.includes(n.id)) &&
  org.lookups.every((l) => !fx.expect.lookups.includes(l.id)));
t('Left in place ids remain', ['pulse_my_report', 'pulse_other.csv'].every((id) =>
  [...org.saved, ...org.lookups].some((x) => x.id === id)) && scan.search.leftInPlace.includes('pulse_my_report'));
t('the non-Pulse saved search remains', org.saved.some((s) => s.id === 'firewall_daily'));

// AC3: KV
t('no deployments/* key remains', !Object.keys(kv).some((k) => k.startsWith('deployments/')));
t('no keys/g1 or known/senders/g1 key remains', !Object.keys(kv).some((k) => k.startsWith('keys/g1') || k.startsWith('known/senders/g1/')));
t('settings/app, runs, inventory, overrides, maintenance are untouched', protectedKeys.every((k) => JSON.stringify(kv[k]) === JSON.stringify(protectedBefore[k])));
t('backups/* keys still exist', 'backups/index' in kv && 'backups/slot-0' in kv);

// AC4: Lake datasets and targets
t('Lake datasets and notification targets are untouched', JSON.stringify(org.datasets) === JSON.stringify(datasetsBefore) && JSON.stringify(org.targets) === JSON.stringify(targetsBefore));
t('no DELETE against datasets or targets', !deletes.some((d) => /datasets|notification-targets/.test(d)));

// AC5: kept things
t('the kept pack remains (g2 cribl-pulse)', org.packs.g2.some((p) => p.id === 'cribl-pulse'));
t('the s3 pulse_lake destination remains', org.outputs.g2.some((o) => o.id === 'pulse_lake' && o.type === 's3'));
t('g1 pack and destination are removed, other pack stays', !org.packs.g1.some((p) => p.id === 'cribl-pulse') && org.packs.g1.some((p) => p.id === 'cc-paloalto') && !org.outputs.g1.some((o) => o.id === 'pulse_lake'));
process.exit(fail ? 1 : 0);
