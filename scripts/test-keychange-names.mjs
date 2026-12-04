// Spec 074 F2: countSummary, oldNames, oldNameOverrides, keyCountQuery. Run: node scripts/test-keychange-names.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-keynames-'));
const esbuild = await import('esbuild');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/app-ui/cc-pulse', location: { href: 'http://org/', origin: 'http://org' },
  addEventListener() {}, removeEventListener() {} };
const load = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
};
try {
  const C = await load('src/lib/keyChange.ts', 'kc');
  const K = await load('src/lib/kql.ts', 'kql');
  const S = await load('src/lib/settings.ts', 'settings');
  const F = await load('src/lib/timefmt.ts', 'timefmt');
  const I = await load('src/lib/identity.ts', 'identity');
  const T = (h, m, s = 0) => Date.UTC(2026, 11, 4, h, m, s) / 1000;
  const fc = (t) => F.formatClock(t, 'utc');
  const change = { input: 'http:in_http_hostmiss:cribl', spec: 'host', prev: 'field:lab', atS: T(10, 8) };

  // countSummary on the full T0 rows: 15 host names plus hostmiss, which stopped at the change and is not counted.
  const hosts = Array.from({ length: 15 }, (_, i) => ({ asset: `h${String(i).padStart(2, '0')}`, key_src: 'host', last_seen: T(10, 21, 30) }));
  const t0 = [...hosts, { asset: 'hostmiss', key_src: 'field:lab', last_seen: change.atS + 12 }];
  assert.equal(C.countSummary(t0, 1, change, 'utc'), `15 senders since ${fc(change.atS)}, found by ${I.describeRule('host')} (15). Pulse shows 1 until its next count.`);
  // Several rules: listed by descending count.
  const mixed = [{ asset: 'a', key_src: 'host', last_seen: T(10, 20) }, { asset: 'b', key_src: 'ip', last_seen: T(10, 20) }, { asset: 'c', key_src: 'ip', last_seen: T(10, 20) }];
  assert.equal(C.countSummary(mixed, 5, change, 'utc'), `3 senders since ${fc(change.atS)}, found by ${I.describeRule('ip')} (2), ${I.describeRule('host')} (1). Pulse shows 5 until its next count.`);

  // oldNames on T0: only hostmiss, ticked (field:lab is not in chainOf('host')); last_seen from Count now.
  const snap = [{ asset: 'hostmiss', key_src: 'field:lab', last_seen: change.atS - 30 }];
  assert.deepEqual(C.oldNames(snap, change, T(10, 22), t0), [{ asset: 'hostmiss', key_src: 'field:lab', last_seen: change.atS + 12, ticked: true }]);
  assert.deepEqual(C.oldNames([], change, T(10, 22), t0), [{ asset: 'hostmiss', key_src: 'field:lab', last_seen: change.atS + 12, ticked: true }]);
  // A name found by a new-chain rule that stopped is old but not ticked; sorted by asset.
  const slow = [...snap, { asset: 'slow-1', key_src: 'host', last_seen: change.atS - 600 }, { asset: 'aaa', key_src: 'field:lab', last_seen: change.atS + 180 }];
  const r = C.oldNames(slow, change, T(10, 22), t0);
  assert.deepEqual(r.map((x) => [x.asset, x.ticked]), [['aaa', true], ['hostmiss', true], ['slow-1', false]]);
  // Nothing is old before atS + SETTLE_S; at exactly atS + SETTLE_S it is.
  assert.deepEqual(C.oldNames(slow, change, change.atS + 179, t0), []);
  assert.equal(C.oldNames(slow, change, change.atS + 180, t0).length, 3);
  // Without Count now rows.
  assert.equal(C.oldNames(snap, change, T(10, 22)).length, 1);
  // A Count now row seen after the settle window makes the name not old.
  assert.deepEqual(C.oldNames(snap, change, T(10, 22), [{ asset: 'hostmiss', key_src: 'host', last_seen: T(10, 21) }]), []);

  // oldNameOverrides
  const ov = C.oldNameOverrides([{ asset: 'hostmiss', key_src: 'field:lab', last_seen: change.atS + 12, ticked: true }], change, 86400);
  assert.deepEqual(ov, [{ input: change.input, asset: 'hostmiss', action: 'mute', max_gap_s: 0,
    until: new Date((change.atS + 12 + 86400 + 3600) * 1000).toISOString(), note: 'Old name: sender key for http:in_http_hostmiss changed to host.' }]);

  // keyCountQuery
  const kq = K.keyCountQuery(S.normalizeSettings({}), '04-2025', 'http:in_http_hostmiss:cribl', 1796378820);
  assert.match(kq, /dataset="pulse_metrics" _metric=="pulse\.heartbeat"/);
  assert.match(kq, /worker_group==\"04-2025\"/);
  assert.match(kq, /input==\"http:in_http_hostmiss:cribl\"/);
  assert.match(kq, /_time >= 1796378820\b/);
  assert.match(kq, /\| summarize last_seen=max\(_time\), events=sum\(_value\), key_src=max\(asset_src\) by asset/);
  // Not a saved search.
  assert.ok(!K.savedSearches(S.normalizeSettings({})).some((d) => d.query.includes('by asset\n')));
  console.log('keychange-names: all tests passed');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
