#!/usr/bin/env node
// Spec 083 D9/AC2/AC3 (F7): the two-empty-slot missing rule and the gap ledger at 2 x period, asserted on the KQL text.
// Run: node scripts/test-kql-missing-slots.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-kql-miss-'));
const esbuild = await import('esbuild');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const build = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
};
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/app-ui/cc-pulse', location: { href: 'http://org/', origin: 'http://org' },
  addEventListener() {}, removeEventListener() {}, getCriblUser: async () => ({ id: 'u1', username: 'alice' }) };
const S = await build('src/lib/settings.ts', 'settings');
const K = await build('src/lib/kql.ts', 'kql');
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } else console.log(`ok ${msg}`); };
const SL = 'coalesce(slot_s, 60)';
const q = (o) => Object.fromEntries(K.savedSearches(S.normalizeSettings(o)).map((d) => [d.id, d.query]));

for (const l of ['hourly', 'sixhourly']) {
  for (const rollup of ['auto', 'off']) {
    const st = q({ searchLoad: l, rollup }).pulse_state;
    t(`${l}-${rollup}: 2-slot missing threshold`, st.includes(`2 * ${SL}`));
    t(`${l}-${rollup}: 1.5 x period full-slot test`, st.includes(`expected_gap_s <= 1.5 * ${SL}`));
    t(`${l}-${rollup}: slot_s comes from SLOT`, st.includes('slot_s=max(coalesce(hb_period_s, 60))') || st.includes('slot_s=max(slot_s)'));
  }
  const g = K.gapsQuery(S.normalizeSettings({ searchLoad: l, rollup: 'off' }));
  t(`${l}: raw gap ledger uses 2 x slot, not 120`, g.includes('2 * sl') && !g.includes('120'));
}
const rl = q({ searchLoad: 'hourly', rollup: 'auto' }).pulse_rollup;
t('hourly rollup writes slot_s', rl.includes('slot_s=max(sl)'));
for (const l of ['fast', 'standard']) {
  const st = q({ searchLoad: l, rollup: 'auto' }).pulse_state;
  t(`${l}: no slot rule`, !st.includes('slot_s') && !st.includes('1.5 *'));
  t(`${l}: gap ledger still 60/120`, K.gapsQuery(S.normalizeSettings({ searchLoad: l })).includes('"0,60,120"'));
}
if (fail) { console.log(`${fail} failed`); process.exit(1); }
