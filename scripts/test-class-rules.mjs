// Unit tests for src/lib/classRules.ts (spec 079 §1, F1): table tests for every export.
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-cr-'));
const out = join(tmp, 'classRules.mjs');
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/lib/classRules.ts'), '--bundle', '--format=esm', `--outfile=${out}`,
], { stdio: 'pipe' });
const C = await import(out);
const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/079/classes.json'), 'utf8'));

let n = 0;
const t = (name, f) => { f(); n++; void name; };
const cls = (alert, waitS, quietM, remindH) => ({ alert, waitS, quietM, remindH });
const four = (c) => ({ 1: { ...c }, 2: { ...c }, 3: { ...c }, 4: { ...c } });
const LEG = fx.normalize.legacy;

// The value a term gives a row of class k: a constant, or `case(col == "1", v1, col == "2", v2, col == "3", v3, v4)`.
const valueOf = (term, k) => {
  if (/^-?\d+(\.\d+)?$/.test(term)) return Number(term);
  const m = term.match(/^case\((\w+) == "1", (\d+), \1 == "2", (\d+), \1 == "3", (\d+), (\d+)\)$/);
  assert.ok(m, `not a class case(): ${term}`);
  return Number(m[Number(k) + 1]);
};

/* ── exports ── */
t('exports', () => {
  assert.equal(C.UNCLASSIFIED_CRIT, 4);
  for (const k of ['normalizeClasses', 'rulesFor', 'writerTerms', 'hasLongWait']) assert.equal(typeof C[k], 'function', k);
});

/* ── normalizeClasses: the fixture table ── */
for (const c of fx.normalize.cases) {
  t(c.name, () => assert.deepStrictEqual(C.normalizeClasses(c.in ?? undefined, LEG), c.out, c.name));
}

/* ── normalizeClasses: more rows ── */
t('undefined / non-objects → four legacy copies', () => {
  const want = four(cls(true, 300, 30, 4));
  for (const v of [undefined, null, 'x', 7, [], {}]) assert.deepStrictEqual(C.normalizeClasses(v, LEG), want, JSON.stringify(v));
});
t('legacy itself is normalized (rounded and clamped)', () => {
  assert.deepStrictEqual(C.normalizeClasses(undefined, { GRACE_S: 12.6, quietM: 9999, remindH: -1 }), four(cls(true, 13, 1440, 0)));
});
t('waitS never inside (23 h, 24 h): snapped to the nearer edge', () => {
  const rows = [[82800, 82800], [82801, 82800], [84600, 82800], [84601, 86400], [86399, 86400], [86400, 86400], [518400, 518400], [518401, 518400], [1e9, 518400], [-1, 0]];
  for (const [w, want] of rows) {
    const got = C.normalizeClasses({ 1: { waitS: w } }, LEG)['1'].waitS;
    assert.equal(got, want, `waitS ${w} → ${got}, want ${want}`);
    assert.ok(!(got > 82800 && got < 86400) && Number.isInteger(got));
  }
});
t('all fields whole numbers; bad field types fall back to legacy; alert only from a boolean', () => {
  const got = C.normalizeClasses({ 1: { alert: 'no', waitS: 'abc', quietM: 1.5, remindH: 0.4 }, 3: 'junk', 4: { alert: false, waitS: '600' } }, LEG);
  assert.deepStrictEqual(got['1'], cls(true, 300, 2, 0));
  assert.deepStrictEqual(got['3'], cls(true, 300, 30, 4));
  assert.deepStrictEqual(got['4'], cls(false, 600, 30, 4));
  for (const k of ['1', '2', '3', '4']) for (const f of ['waitS', 'quietM', 'remindH']) assert.ok(Number.isInteger(got[k][f]));
});

/* ── rulesFor ── */
t('rulesFor long (fixture)', () => {
  for (const [w, want] of fx.normalize.long.rows) assert.equal(C.rulesFor(four(cls(true, w, 0, 0)), '1', fx.lookbackS).long, want, `waitS ${w}`);
});
t('rulesFor long: 5 days true, 23 h false, default lookback 86400', () => {
  assert.equal(C.rulesFor(four(cls(true, 432000, 0, 0)), '1').long, true);
  assert.equal(C.rulesFor(four(cls(true, 82800, 0, 0)), '1').long, false);
  assert.equal(C.rulesFor(four(cls(true, 82800, 0, 0)), '1', 3600 * 12).long, true);
});
t('rulesFor class mapping (fixture + Q7)', () => {
  const by = { 1: cls(true, 100, 1, 1), 2: cls(true, 200, 2, 2), 3: cls(false, 300, 3, 3), 4: cls(true, 400, 4, 4) };
  for (const [c, k] of fx.normalize.long.crit) assert.equal(C.rulesFor(by, c).waitS, by[k].waitS, JSON.stringify(c));
  for (const c of ['', 'x', '0', '7', ' ', '-1', '2.5', null, undefined]) {
    assert.deepStrictEqual(C.rulesFor(by, c), { ...by[4], long: false }, JSON.stringify(c));
  }
  assert.deepStrictEqual(C.rulesFor(by, '3'), { ...by[3], long: false });
  assert.deepStrictEqual(C.rulesFor(by, 2), { ...by[2], long: false });
});

/* ── hasLongWait ── */
t('hasLongWait', () => {
  assert.equal(C.hasLongWait(four(cls(true, 300, 0, 0)), 86400), false);
  assert.equal(C.hasLongWait({ ...four(cls(true, 0, 0, 0)), 3: cls(true, 432000, 0, 0) }, 86400), true);
  assert.equal(C.hasLongWait({ ...four(cls(true, 0, 0, 0)), 3: cls(true, 82800, 0, 0) }, 86400), false);
  assert.equal(C.hasLongWait({ ...four(cls(true, 0, 0, 0)), 3: cls(true, 86400, 0, 0) }, 86400), true);
  // a long wait on a class that is not alerted needs no long-silence search
  assert.equal(C.hasLongWait({ ...four(cls(true, 0, 0, 0)), 3: cls(false, 432000, 0, 0) }, 86400), false);
});

/* ── writerTerms ── */
t('four equal classes: plain constants, in seconds (today\'s writer constants)', () => {
  const w = C.writerTerms(four(cls(true, 300, 30, 4)), 86400);
  assert.deepStrictEqual(w, { alertIn: ['1', '2', '3', '4'], waitCase: '300', quietCase: '1800', remindCase: '14400', maxQuietS: 1800 });
  for (const k of ['waitCase', 'quietCase', 'remindCase']) assert.ok(!w[k].includes('case('), k);
  const z = C.writerTerms(four(cls(true, 0, 0, 0)), 86400);
  assert.deepStrictEqual(z, { alertIn: ['1', '2', '3', '4'], waitCase: '0', quietCase: '0', remindCase: String(C.REMIND_NEVER_S), maxQuietS: 0 });
});
t('differing classes: case() on the criticality column, class 4 the default branch', () => {
  const w = C.writerTerms(fx.wait.classes, 86400);
  assert.equal(w.waitCase, 'case(criticality == "1", 0, criticality == "2", 900, criticality == "3", 3600, 300)');
  assert.deepStrictEqual(w.alertIn, ['1', '2', '3', '4']);
  const q = C.writerTerms({ 1: cls(true, 0, 30, 1), 2: cls(true, 0, 0, 2), 3: cls(true, 0, 5, 0), 4: cls(true, 0, 0, 4) }, 86400);
  assert.equal(q.quietCase, 'case(criticality == "1", 1800, criticality == "2", 0, criticality == "3", 300, 0)');
  assert.equal(q.remindCase, `case(criticality == "1", 3600, criticality == "2", 7200, criticality == "3", ${C.REMIND_NEVER_S}, 14400)`);
  assert.equal(q.maxQuietS, 1800);
  assert.equal(C.writerTerms(fx.wait.classes, 86400, 'c').waitCase, 'case(c == "1", 0, c == "2", 900, c == "3", 3600, 300)');
});
t('alertIn excludes alert:false and long classes', () => {
  const ex = { 1: cls(true, 0, 30, 0), 2: cls(false, 0, 0, 0), 3: cls(true, 432000, 0, 0), 4: cls(true, 300, 30, 4) };
  const w = C.writerTerms(ex, 86400);
  assert.deepStrictEqual(w.alertIn, ['1', '4']);
  assert.deepStrictEqual(C.writerTerms({ ...ex, 3: cls(true, 82800, 0, 0) }, 86400).alertIn, ['1', '3', '4']);
  assert.deepStrictEqual(C.writerTerms(four(cls(false, 0, 0, 0)), 86400).alertIn, []);
  // only alertIn classes count toward the quiet join's window
  assert.equal(C.writerTerms({ ...four(cls(true, 0, 10, 0)), 2: cls(false, 0, 600, 0) }, 86400).maxQuietS, 600);
  // the wait/quiet of a class that never opens is not read: the alerted classes agree, so the term collapses
  const off = C.writerTerms({ ...four(cls(true, 300, 30, 4)), 2: cls(false, 0, 0, 4) }, 86400);
  assert.equal(off.waitCase, '300');
  assert.equal(off.quietCase, '1800');
});
t('a class with remindH 0 (or alert off, or a long wait) never satisfies now() - pt >= v', () => {
  const ex = { 1: cls(true, 0, 0, 1), 2: cls(true, 0, 0, 0), 3: cls(true, 432000, 0, 2), 4: cls(false, 0, 0, 3) };
  const r = C.writerTerms(ex, 86400).remindCase;
  assert.ok(r.startsWith('case('));
  const now = 1800000000, maxAge = now - 0; // pt is an epoch-seconds notified_at ≥ 0: the oldest possible age is now()
  assert.equal(valueOf(r, '1'), 3600);
  assert.ok(now - (now - 3600) >= valueOf(r, '1'), 'P1 reminds after 1 h');
  for (const k of ['2', '3', '4']) {
    assert.ok(valueOf(r, k) > 0, `class ${k}: not 0 (0 would remind on every run)`);
    assert.ok(!(maxAge >= valueOf(r, k)), `class ${k}: now() - pt >= ${valueOf(r, k)} can never hold`);
  }
  // fixture scenario 6: P1 every hour, P4 (unclassified) never
  const s6 = fx.ledger.find((s) => s.name.startsWith('6'));
  const r6 = C.writerTerms(s6.classes, 86400).remindCase;
  assert.equal(valueOf(r6, '1'), 3600);
  assert.equal(C.rulesFor(s6.classes, '').remindH, 0);
  assert.ok(valueOf(r6, '4') > maxAge, 'unclassified (P4) never reminds');
});

console.log(`test-class-rules: ${n} tests pass`);
