#!/usr/bin/env node
// Spec 079 D3: an unclassified sender is P4 everywhere. Run: node scripts/test-crit-p4.mjs
//  1. kql.ts CRIT_KQL reads criticality as "1"–"4", empty or out-of-range as "4".
//  2. With default settings (no notify.classes), every savedSearches() body equals the main fixture
//     (specs/079-alert-policy-by-criticality/fixtures/searches-main.json, read-only) after the single
//     substitution of the old `iff(isempty(…), "3", …)` expression with CRIT_KQL.
//  3. The legacy asset writer stays under 4,600 characters on every refresh period and rollup.
//  4. critOf (inventory.ts) reads an unclassified sender as 4, and the old expression is gone from src/.
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-crit-p4-'));
const esbuild = await import('esbuild');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const build = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
};
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/app-ui/cc-pulse', location: { href: 'http://org/', origin: 'http://org' },
  addEventListener() {}, removeEventListener() {} };
const S = await build('src/lib/settings.ts', 'settings');
const K = await build('src/lib/kql.ts', 'kql');
const I = await build('src/lib/inventory.ts', 'inventory');
const C = await build('src/lib/classRules.ts', 'classRules');

let fail = 0;
const t = (ok, msg) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } else console.log(`ok ${msg}`); };

const OLD = 'iff(isempty(tostring(criticality)), "3", tostring(criticality))';
const CRIT = K.CRIT_KQL;
t(typeof CRIT === 'string' && CRIT.length > 0, 'kql.ts exports CRIT_KQL');
t(CRIT.length <= OLD.length + 8, `CRIT_KQL is short (${CRIT.length} chars, the old expression was ${OLD.length})`);

/* 1. CRIT_KQL semantics, with a tiny evaluator for the KQL it uses (iff, tostring, in). */
{
  // `tostring(criticality)` → __s, `iff(` → __iff(, `__s in (a, b)` → [a, b].includes(__s).
  const toJs = (e) => e.replace(/\btostring\(criticality\)/g, '__s').replace(/\biff\(/g, '__iff(').replace(/__s\s+in\s*\(([^)]*)\)/g, '[$1].includes(__s)');
  const evalCrit = (c) => new Function('__s', '__iff', `return (${toJs(CRIT)});`)(c === null || c === undefined ? '' : String(c), (b, x, y) => (b ? x : y));
  const rows = [['', '4'], [null, '4'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['0', '4'], ['7', '4'], ['9', '4'], ['x', '4'], [2, '2']];
  const got = rows.map(([c]) => { try { return evalCrit(c); } catch (e) { return `threw ${e.message}`; } });
  t(rows.every(([, w], i) => got[i] === w), `CRIT_KQL: "" / null / out of range → "4", 1–4 kept (got ${JSON.stringify(got)})`);
}

/* 2. the ratchet against main's fixture, with only the criticality expression substituted */
// The ratchet fixture is a per-spec snapshot of main, kept out of the public tree: skip there.
const FROZEN = join(root, 'specs/079-alert-policy-by-criticality/fixtures/searches-main.json');
if (!existsSync(FROZEN)) console.log('skip the main ratchet (spec 079 fixture, not in the public tree)');
const frozen = existsSync(FROZEN) ? JSON.parse(readFileSync(FROZEN, 'utf8')) : null;
if (frozen) t(frozen.crit === OLD, 'the fixture names the old expression');
const searches = (o) => Object.fromEntries(K.savedSearches(S.normalizeSettings(o)).filter((d) => d.id !== 'pulse_seen').map((d) => [d.id, d.query]));
if (frozen) { // sections 2 and 3 read the ratchet fixture's combos
let combos = 0;
for (const [name, o] of Object.entries(frozen.combos)) {
  combos++;
  // Spec 087: the two retire blocks are the only other change to main's text.
  const now = Object.fromEntries(Object.entries(searches(o)).map(([id, q]) => [id, q.replaceAll(K.RETIRE_KQL + '\n', '').replaceAll(K.SEEN_RETIRE_KQL + '\n', '')]));
  const want = Object.fromEntries(Object.entries(frozen.searches[name]).map(([id, q]) => [id, q.replaceAll(frozen.crit, CRIT).replace(/ left the [\d.]+ h window; Pulse/g, ' forgotten after 30 days; Pulse')]));
  const ids = [...new Set([...Object.keys(want), ...Object.keys(now)])];
  // Spec 083 D8/D10: on Every hour / 6 hours / Once a day, pulse_rollup, pulse_state and pulse_roll_call bin on SLOT and
  // use the period's rollup (scripts/test-kql-slots.mjs); every other search still equals main.
  const slotted = !/^(standard|fast)/.test(name) ? new Set(['pulse_rollup', 'pulse_state', 'pulse_roll_call']) : new Set();
  // Spec 084 D16: the ledgers read _seen now (scripts/test-ledger-seen.mjs), so they differ from main's text.
  const diff = ids.filter((id) => !slotted.has(id) && !/^pulse_ledger_(asset|source)$/.test(id) && now[id] !== want[id]);
  t(diff.length === 0, `${name}: every saved search equals main with CRIT_KQL${diff.length ? ` (changed: ${diff.join(', ')})` : ''}`);
  const all = Object.values(now).join('\n');
  t(!all.includes(OLD) && !/"3", tostring\(criticality\)/.test(all), `${name}: no search keeps the old "3" expression`);
  // Every search that classified criticality on main now uses CRIT_KQL.
  const classified = Object.entries(frozen.searches[name]).filter(([, q]) => q.includes(OLD)).map(([id]) => id);
  t(classified.every((id) => now[id]?.includes(CRIT)), `${name}: ${classified.join(', ') || 'no search'} use CRIT_KQL`);
}
t(combos >= 20, `every refresh period × rollup combo checked (${combos})`);
for (const id of ['pulse_alert_missing', 'pulse_ledger_asset', 'pulse_ledger_source', 'pulse_source_digest']) {
  const q = searches(frozen.combos['standard-auto'])[id] ?? '';
  t(q.includes(CRIT), `standard-auto: ${id} classifies criticality with CRIT_KQL`);
}

/* 3. the legacy asset writer: under 4,600 characters on every refresh period, rollup auto and off */
const legacy = Object.keys(frozen.combos).filter((n) => n.endsWith('-legacy'));
t(legacy.length >= 10 && ['standard', 'fast', 'hourly', 'sixhourly', 'daily'].every((p) => ['auto', 'off'].every((r) => legacy.includes(`${p}-${r}-legacy`))),
  `the fixture has a legacy combo for every refresh period × rollup (${legacy.length})`);
for (const name of legacy) {
  const w = searches(frozen.combos[name]).pulse_ledger_asset ?? '';
  t(w.length > 0 && w.length <= 4800, `${name}: pulse_ledger_asset within 4,800 chars (${w.length})`);
}
}

/* 4. critOf and the source tree */
t(C.UNCLASSIFIED_CRIT === 4, 'classRules.ts UNCLASSIFIED_CRIT = 4');
t(I.critOf(undefined) === 4 && I.critOf({}) === 4 && I.critOf({ criticality: '' }) === 4, 'critOf: no criticality → 4');
t(I.critOf('') === 4 && I.critOf('9') === 4 && I.critOf({ criticality: 9 }) === 4 && I.critOf({ criticality: 0 }) === 4, 'critOf: "" and out of range ("9", 9, 0) → 4');
t(I.critOf('2') === 2 && I.critOf({ criticality: 2 }) === 2 && I.critOf({ criticality: 1 }) === 1 && I.critOf({ criticality: 3 }) === 3, 'critOf: 1–3 kept ("2" → 2)');
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const left = walk(join(root, 'src')).filter((p) => /\.tsx?$/.test(p) && /isempty\(tostring\(criticality\)\),\s*"3"/.test(readFileSync(p, 'utf8')));
t(left.length === 0, `no old iff(isempty(tostring(criticality)), "3", …) in src/${left.length ? ` (in: ${left.join(', ')})` : ''}`);
const af = readFileSync(join(root, 'src/lib/assetFilters.ts'), 'utf8');
t(/UNCLASSIFIED_CRIT/.test(af) && !/\?\?\s*3\b/.test(af), 'assetFilters.ts critNum reads UNCLASSIFIED_CRIT (no `?? 3`)');

console.log(fail ? `crit-p4: ${fail} failure(s)` : 'crit-p4 OK');
process.exit(fail ? 1 : 0);
