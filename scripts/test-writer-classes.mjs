#!/usr/bin/env node
// Spec 079 §2 / D2, D4, D6: the asset writer's per-class terms (the user's example and the size ratchet).
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-writer-classes-'));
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
let n = 0;
const t = (name, f) => { f(); n++; console.log('ok', name); };
const cls = (alert, waitS, quietM, remindH) => ({ alert, waitS, quietM, remindH });
const writer = (o, classes) => {
  const s = S.normalizeSettings({ ...o, notify: { classes } });
  return K.savedSearches(s).find((d) => d.id === 'pulse_ledger_asset').query;
};
const EXAMPLE = { 1: cls(true, 0, 30, 0), 2: cls(false, 0, 0, 0), 3: cls(true, 432000, 0, 0), 4: cls(true, 0, 0, 0) };
const WORST = { 1: cls(true, 300, 30, 4), 2: cls(false, 600, 60, 8), 3: cls(true, 900, 15, 2), 4: cls(true, 1200, 45, 6) };
const EQUAL = { 1: cls(true, 300, 30, 4), 2: cls(true, 300, 30, 4), 3: cls(true, 300, 30, 4), 4: cls(true, 300, 30, 4) };
const RAMPS = ['standard', 'daily', 'fast', 'hourly', 'sixhourly'].flatMap((searchLoad) => ['auto', 'off'].map((rollup) => ({ searchLoad, rollup })));

t('example: elig keeps "1" and "4", leaves out "2" and "3"', () => {
  const w = writer({ searchLoad: 'standard' }, EXAMPLE);
  const m = w.match(/criticality in \(([^)]*)\)/g).find((x) => /"1"/.test(x) && !/"2","3"/.test(x));
  assert.ok(m, 'criticality in (...) present');
  assert.ok(/"1"/.test(m) && /"4"/.test(m) && !/"2"/.test(m) && !/"3"/.test(m), m);
  assert.ok(w.indexOf('extend criticality') < w.indexOf('elig ='), 'criticality extend is above elig');
});
t('example: quiet test is a case() with the P1 value 1800', () => {
  const w = writer({ searchLoad: 'standard' }, EXAMPLE);
  assert.ok(/extend qc = case\(criticality == "1", 1800, /.test(w) && /now\(\) - plo < qc/.test(w));
  assert.ok(/last_opened_at > now\(\) - 1800/.test(w));
});
t('once a day: no quiet period (reminder stays as today, per the legacy fixture)', () => {
  const w = writer({ searchLoad: 'daily' }, WORST);
  assert.ok(!/plo|"held"/.test(w));
  const none = writer({ searchLoad: 'daily' }, { 1: cls(true, 0, 30, 0), 2: cls(true, 0, 30, 0), 3: cls(true, 0, 30, 0), 4: cls(true, 0, 30, 0) });
  assert.ok(!/plo|"held"|now\(\) - pt/.test(none));
});
t('sizes: four different classes < 5200, equal <= 4800 (spec 084 D16), on every period and rollup', () => {
  for (const o of RAMPS) {
    assert.ok(writer(o, WORST).length < 5200, `${o.searchLoad}-${o.rollup} worst ${writer(o, WORST).length}`);
    assert.ok(writer(o, EQUAL).length <= 4800, `${o.searchLoad}-${o.rollup} equal ${writer(o, EQUAL).length}`);
  }
});
t('reminder uses a per-class case with a never-value for off classes', () => {
  const w = writer({ searchLoad: 'standard' }, WORST);
  assert.ok(/now\(\) - pt >= case\(criticality == "1", 14400, /.test(w));
});
console.log(`${n} passed`);
