// Spec 076 F1: splitAtChange, oldNamesLine, afterCountText, pendingChangeText. Run: node scripts/test-keychange-split.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-keysplit-'));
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
  const F = await load('src/lib/timefmt.ts', 'timefmt');
  const I = await load('src/lib/identity.ts', 'identity');
  const T = (d, h, m) => Date.UTC(2026, 11, d, h, m) / 1000;
  const fc = (t) => F.formatClock(t, 'utc');
  const change = { input: 'http:in:cribl', spec: 'field:sourcetype', prev: 'host', atS: T(9, 21, 43) };
  const rows = [];
  for (let i = 0; i < 16; i++) rows.push({ asset: `h${String(i).padStart(2, '0')}`, key_src: 'host', last_seen: change.atS - 100 - i });
  for (let i = 0; i < 15; i++) rows.push({ asset: `ip${i}`, key_src: 'ip', last_seen: change.atS + C.SETTLE_S - i });
  rows.push({ asset: 'new1', key_src: 'field:sourcetype', last_seen: T(10, 9, 40) });
  const s = C.splitAtChange(rows, change, 86400);
  assert.equal(s.n, 1);
  assert.equal(s.how, I.describeRule('field:sourcetype'));
  assert.equal(s.oldN, 31);
  assert.equal(s.untilS, change.atS + C.SETTLE_S + 86400);

  assert.equal(C.splitAtChange(rows.filter((r) => r.asset === 'new1'), change, 86400), undefined);
  const dup = C.splitAtChange([...rows, rows[0]], change, 86400);
  assert.equal(dup.oldN, 31);
  const both = C.splitAtChange([...rows, { asset: 'h00', key_src: 'field:sourcetype', last_seen: T(10, 9, 41) }], change, 86400);
  assert.equal(both.oldN, 30);
  assert.equal(both.n, 2);

  assert.match(C.oldNamesLine(s, change, 'utc'), /^\+31 old names from before 09:43 PM, in the count until 2026-12-10 21:46\.$/);
  assert.match(C.oldNamesLine({ ...s, oldN: 1 }, change, 'utc'), /^\+1 old name from before /);
  assert.equal(C.afterCountText(s, change, 'utc'), `1 sender since ${fc(change.atS)}, found by ${s.how}. The table counts only these.`);
  assert.equal(C.afterCountText({ ...s, n: 2, how: '' }, change, 'utc'), `2 senders since ${fc(change.atS)}. The table counts only these.`);

  const st = (phase) => ({ phase, etaS: T(10, 7, 1), text: '' });
  assert.equal(C.pendingChangeText(change, st('counted'), 'utc'), '');
  assert.equal(C.pendingChangeText(change, st('waiting'), 'utc'),
    `You changed this key at ${fc(change.atS)} to field:sourcetype. Pulse counts it about ${fc(T(10, 7, 1))}. Applying another key now restarts the wait.`);
  assert.equal(C.pendingChangeText(change, st('late'), 'utc'),
    `You changed this key at ${fc(change.atS)} to field:sourcetype. It is not counted yet: use Count now to see what it finds. Applying another key now restarts the wait.`);
  // Review R2: a missing sender carried forward by the daily roll call (its original last_seen, older than the
  // lookback) is not an old name. It stays in the sender count, and the split ends by itself once no old name is left.
  {
    const DAY = 86400;
    const missing = { asset: 'missing1', key_src: 'host', last_seen: T(6, 12, 0) };
    const oldA = { asset: 'oldA', key_src: 'host', last_seen: change.atS - 60 };
    const newA = { asset: 'newA', key_src: 'field:sourcetype', last_seen: T(10, 9, 40) };
    const three = [missing, oldA, newA];
    const now1 = T(10, 10, 0);
    const s1 = C.splitAtChange(three, change, DAY, now1);
    assert.ok(s1, 'a split while an old name is in the lookback');
    assert.equal(s1.oldN, 1, 'the carried missing sender is not an old name');
    assert.equal(s1.untilS, oldA.last_seen + DAY, 'untilS comes from the old name still in the lookback');
    assert.ok(s1.untilS > now1, '"in the count until" is not a past date');
    assert.equal(s1.n, 2, 'the carried missing sender stays in the sender count');
    assert.deepEqual(s1.names, ['missing1', 'newA']);
    assert.deepEqual(s1.rows.map((r) => r.asset), ['missing1', 'newA']);
    assert.equal(C.oldNamesLine(s1, change, 'utc'),
      `+1 old name from before ${fc(change.atS)}, in the count until ${F.formatTs(oldA.last_seen + DAY, 'utc').slice(0, 16)}.`);
    // Once the last old name has left the lookback the split ends by itself, though missing1 is still carried.
    assert.equal(C.splitAtChange(three, change, DAY, oldA.last_seen + DAY), undefined, 'no split once every old name left the lookback');
    assert.equal(C.splitAtChange(three, change, DAY, T(12, 0, 0)), undefined, 'no split days later');
    assert.equal(C.splitAtChange([missing, newA], change, DAY, now1), undefined, 'a carried missing sender alone makes no split');
    // Without nowS the contract is unchanged: every name at or before the settle is old.
    const s0 = C.splitAtChange(three, change, DAY);
    assert.equal(s0.oldN, 2);
    assert.equal(s0.n, 1);
    // An asset seen before and after the change is live once, not carried as well.
    const again = C.splitAtChange([...three, { asset: 'missing1', key_src: 'field:sourcetype', last_seen: T(10, 9, 41) }], change, DAY, now1);
    assert.equal(again.oldN, 1);
    assert.equal(again.n, 2);
    assert.deepEqual(again.names, ['missing1', 'newA']);
    // The table and the notice pass the clock.
    const idp = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8');
    assert.match(idp, /splitAtChange\([^;]*lookbackKc, nowKc\)/, 'Identity passes nowKc to splitAtChange');
    const kn = readFileSync(join(root, 'src/components/KeyChangeNotice.tsx'), 'utf8');
    assert.match(kn, /splitAtChange\(snapshot, change, lookbackForSplit, nowS\)/, 'KeyChangeNotice passes nowS to splitAtChange');
  }
  console.log('ok test-keychange-split');
} finally { rmSync(tmp, { recursive: true, force: true }); }
