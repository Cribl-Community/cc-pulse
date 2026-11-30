// Tests src/lib/releases.ts and appVersion.ts, and the Vite defines.
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rel-'));
const bundle = (name, out = name, extra = []) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, `src/lib/${name}.ts`), '--bundle', '--format=esm', `--outfile=${join(tmp, out + '.mjs')}`, ...extra], { stdio: 'pipe' });
  return import(join(tmp, out + '.mjs'));
};
const { RELEASES, changesBetween, compareVersions } = await bundle('releases');

assert.equal(RELEASES[0].version, pkg.version, 'RELEASES[0] is the package.json version');
assert.ok(RELEASES.some((r) => r.version === '0.2.12'));
for (let i = 1; i < RELEASES.length; i++) assert.ok(compareVersions(RELEASES[i - 1].version, RELEASES[i].version) > 0, 'newest first');

const r12 = RELEASES.find((r) => r.version === '0.2.12');
assert.deepEqual(changesBetween('0.2.11', '0.2.12'), r12.changes);
assert.deepEqual(changesBetween('0.2.12', '0.2.12'), []);
assert.deepEqual(changesBetween(pkg.version, pkg.version), []);
assert.deepEqual(changesBetween('0.2.12', '0.2.11'), []);
assert.ok(compareVersions('0.2.10', '0.2.9') > 0);
assert.ok(compareVersions('0.2.9', '0.2.10') < 0);
assert.equal(compareVersions('1.0', '1.0.0'), 0);

// R9: a saved-search query change ships with a 'deploy-search' release line that says why. This branch adds the
// alertFeed ledger guard (spec 043 §6, T0.5) to the two alert searches; without its release line the upgrade banner
// is null and the Review rows have no why (spec 043 Problem 2).
const K = await bundle('kql', 'kql', ['--platform=neutral', '--main-fields=module,main', '--log-level=error']);
const learning = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
const ks = { dataset: 'pulse_metrics', destination: 'pulse_lake', rollup: 'off', notify: { targets: [], email: '' }, learning };
const guard = /where computed_at >= now\(\) - 300 \| extend one = 1/; // spec 056: the latest run is a joined summarize, no eventstats
for (const id of ['pulse_alert_missing', 'pulse_alert_source_down']) {
  const q = K.savedSearches(ks).find((d) => d.id === id)?.query ?? '';
  assert.match(q, guard, `${id}: reads only a ledger run from the last 300 s`);
  const lines = changesBetween('0.2.11', pkg.version).filter((c) => c.id === id);
  assert.ok(lines.some((c) => c.where === 'search' && c.action === 'deploy-search' && /last 5 minutes/.test(c.what)),
    `${id}: a release up to ${pkg.version} records the guard as a deploy-search change with its why`);
}
assert.ok(!/those of 0\.2\.11/.test(r12.summary), '0.2.12 summary no longer claims the Search contents are those of 0.2.11');
assert.ok(r12.readsOld, '0.2.12 still reads what the 0.2.11 searches produce (same columns)');

// appVersion: fallback without defines, package.json values with them.
const fb = await bundle('appVersion');
assert.equal(typeof fb.APP_ID, 'string');
assert.equal(typeof fb.APP_VERSION, 'string');
const dfn = await bundle('appVersion', 'av2', [`--define:__APP_ID__=${JSON.stringify(pkg.name)}`, `--define:__APP_VERSION__=${JSON.stringify(pkg.version)}`]);
assert.equal(dfn.APP_ID, pkg.name);
assert.equal(dfn.APP_VERSION, pkg.version);

// The Vite config defines both from package.json.
const vc = readFileSync(join(root, 'vite.config.ts'), 'utf8');
assert.match(vc, /__APP_ID__:\s*JSON\.stringify\(appPkg\.name\)/);
assert.match(vc, /__APP_VERSION__:\s*JSON\.stringify\(appPkg\.version\)/);

console.log('test-releases: ok');
