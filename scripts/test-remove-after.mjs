// F7: after removal cleared deployments/*, Setup is first-run and Health has no missing-route row.
// Run: node scripts/test-remove-after.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-remove-after-'));
let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };
globalThis.window = { CRIBL_BASE_PATH: '', CRIBL_API_URL: 'http://x/api/v1' };
window.parent = window;

try {
  const entry = join(tmp, 'entry.ts');
  const mod = (n, p) => `export * as ${n} from ${JSON.stringify(join(root, p))};`;
  writeFileSync(entry, [mod('S', 'src/lib/setup.ts'), mod('H', 'src/lib/health.ts'), mod('HD', 'src/lib/healthData.ts')].join('\n'));
  const out = join(tmp, 'bundle.mjs');
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--format=esm', '--platform=neutral', '--define:import.meta.env.DEV=false',
    `--outfile=${out}`, '--log-level=error'], { stdio: 'pipe' });
  const { S, H, HD } = await import(out);

  // A KV with no deployments/* keys, but the kept ones still there.
  const kv = new Map([['settings/app', { a: 1 }], ['backups/index', []], ['backups/b1', {}], ['runs/last', {}]]);
  const keys = (prefix) => [...kv.keys()].filter((k) => k.startsWith(prefix));
  // Same reading as state.tsx reloadSetup.
  const recs = keys('deployments/').filter((k) => k !== 'deployments/search').map((k) => kv.get(k)).filter(Boolean);
  const st = S.setupState({ demo: false, deployments: recs, fleetCount: 0, loading: false });
  ok(st === 'not-deployed', `no deployments/* keys (settings/app, backups/*, runs/* kept) -> first-run (${st})`);

  const routesNoObserver = { data: [{ id: 'default', final: true }] };
  const run = (deployments) => {
    const groups = HD.watchedHealthGroups(['g1'], deployments);
    return H.healthChecks({ nowMs: Date.now(), groups, routes: { g1: routesNoObserver }, packs: { data: { g1: null } }, dests: { g1: { data: null } } });
  };
  const gone = run(recs);
  ok(!gone.some((c) => /Route pulse_observer is missing/.test(c.detail)), 'no deployments/g1: no "Route pulse_observer is missing" row');
  const still = run([{ group: 'g1', at: '2026-01-01T00:00:00Z' }]);
  ok(still.some((c) => c.id === 'stream.route.g1' && /Route pulse_observer is missing on g1/.test(c.detail)), 'deployments/g1 present, no pulse_observer: still reported');
} catch (e) { console.log('✘ ' + (e && e.stack || e)); fail++; }
finally { rmSync(tmp, { recursive: true, force: true }); }
process.exit(fail ? 1 : 0);
