// Spec 085 F6: the removal run (runAll over removePlan), kept rows, runs/last and the summary, on the org-scan fixture.
// Run: node scripts/test-remove-run.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-run-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const out = join(tmp, 'run.mjs');
const entry = join(tmp, 'entry.ts');
const { writeFileSync } = await import('node:fs');
writeFileSync(entry, `export * from ${JSON.stringify(join(root, 'src/lib/remove.ts'))};
export * from ${JSON.stringify(join(root, 'src/lib/removeRun.ts'))};
export * from ${JSON.stringify(join(root, 'src/lib/plan.ts'))};
export * from ${JSON.stringify(join(root, 'src/lib/runLog.ts'))};`);
await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], outfile: out, logLevel: 'silent',
  define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/app-ui/cc-pulse', location: { href: 'http://org/', origin: 'http://org' },
  addEventListener() {}, removeEventListener() {} };
const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/085/org-scan.json'), 'utf8'));
const calls = [];
const kv = {};
let failPath = null;
globalThis.fetch = async (url, init = {}) => {
  const path = String(url).replace('http://org/api/v1', '');
  const method = init.method ?? 'GET';
  let body; try { body = init.body ? JSON.parse(init.body) : undefined; } catch { body = init.body; }
  calls.push({ method, path, body });
  if (failPath && path.includes(failPath)) return new Response('{"error":"boom"}', { status: 500 });
  if (path === '/kvstore/keys') return new Response(JSON.stringify(fx.kvKeys[body.prefix] ?? []), { status: 200 });
  if (path.startsWith('/kvstore/') && method === 'PUT') { kv[path.slice(9)] = body; return new Response('{}', { status: 200 }); }
  if (path.startsWith('/kvstore/') && method === 'GET') return new Response(JSON.stringify(kv[path.slice(9)] ?? null), { status: kv[path.slice(9)] ? 200 : 404 });
  return new Response('{}', { status: 200 });
};
const R = await import(out);
let fail = 0;
const t = (name, cond) => { console.log(`${cond ? 'ok' : 'FAIL'} ${name}`); if (!cond) fail++; };

const reads = { get: async (p) => { const v = fx.reads[p.split('?')[0]]; if (v === undefined) throw new Error(`404 ${p}`); return v; }, deployed: async () => fx.deployed };
const scan = await R.scanRemoval(reads, fx.settings);
const full = { search: true, stream: true };
const kept = R.keptRows(scan, full);
t('kept rows are kept, not failed', kept.length > 0 && kept.every((k) => k.status === 'kept' && k.msg.startsWith('kept:')));
t('summary for the full run', R.removeSummary(scan, full) === `Removed from ${scan.groups.length} groups and Search · ${kept.length} kept`);
t('summary without Search', R.removeSummary(scan, { search: false, stream: true }) === `Removed from ${scan.groups.length} groups · ${kept.length} kept`);
t('summary without groups', R.removeSummary(scan, { search: true, stream: false }) === 'Removed from Search · 0 kept');
t('lanes: Search and one per group', R.removeLanes(scan, full).map((l) => l.id).join() === ['search', ...scan.groups.map((g) => g.group)].join());

const plan = R.removePlan(scan, full);
const saved = [];
const rec = R.runRecorder(async (log) => { saved.push(R.withKept(log, kept)); await R.saveRunLog(R.withKept(log, kept)); });
rec.begin({ app: 'x', trigger: 'Remove Pulse', lanes: R.removeLanes(scan, full) }, plan, {});
failPath = '/m/g1/packs/';
const res = await R.runAll(plan, {}, () => {});
failPath = null;
const st = res.state;
t('the failed g1 step stops only g1', st['g1/pack']?.s === 'failed' && st['g1/dest']?.s === 'skipped' && st['g1/kv']?.s === 'skipped');
t('other lanes finish', st['g2/kv']?.s === 'done' && st['g3/kv']?.s === 'done' && st['search/kv']?.s === 'done');
const retry = await R.retryLane(plan, st, 'g1', () => {}, undefined, 'g1/pack');
t('Retry completes the failed lane', retry.state['g1/kv']?.s === 'done');
const log = rec.end(retry.state);
t('the saved run has the kept rows and is last', saved.length === 2 && saved[1].steps.some((s) => s.status === 'kept') && saved[1].endedAt === log.endedAt);
await new Promise((r) => setTimeout(r, 100));
t('runs/last is written with the removal run', kv['runs/last']?.trigger === 'Remove Pulse' && kv['runs/last'].steps.some((s) => s.status === 'kept'));

const ui = readFileSync(join(root, 'src/components/RemovePulse.tsx'), 'utf8');
t('RemovePulse runs removePlan with RunView and refreshes', /<RunView\b/.test(ui) && /runAll\(/.test(ui) && /await refresh\(\)/.test(ui) && /saveRunLog/.test(ui));
process.exit(fail ? 1 : 0);
