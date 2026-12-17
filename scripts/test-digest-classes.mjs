#!/usr/bin/env node
// Spec 079 D7: the digest and the roll call filter by class; source_down reminds on the largest remindH.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-digest-classes-'));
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
const t = (name, f) => { f(); console.log('ok', name); };
const cls = (alert, waitS, quietM, remindH) => ({ alert, waitS, quietM, remindH });
const get = (o, classes, id) => K.savedSearches(S.normalizeSettings({ ...o, ...(classes ? { notify: { classes } } : {}) })).find((d) => d.id === id)?.query;
const four = (c) => ({ 1: c, 2: c, 3: c, 4: c });
const OFF2 = { 1: cls(true, 0, 0, 0), 2: cls(false, 0, 0, 0), 3: cls(true, 0, 0, 0), 4: cls(true, 0, 0, 0) };
const EX = { 1: cls(true, 0, 30, 0), 2: cls(false, 0, 0, 0), 3: cls(true, 432000, 0, 0), 4: cls(true, 0, 0, 0) };

t('default: digest and roll call carry no class filter', () => {
  const d = get({ searchLoad: 'standard' }, null, 'pulse_source_digest');
  assert.ok(d.includes('missing = countif(state == "missing")'));
  const r = get({ searchLoad: 'daily' }, null, 'pulse_roll_call');
  assert.ok(r.includes('is_miss = iff(state == "not_seen", 1, 0)'));
  assert.ok(!/432000/.test(r));
});
t('equal alerted classes equal the default text', () => {
  for (const load of ['standard', 'daily']) {
    for (const id of ['pulse_source_digest', 'pulse_roll_call', 'pulse_alert_source_down']) {
      assert.equal(get({ searchLoad: load }, four(cls(true, 0, 0, 0)), id), get({ searchLoad: load }, null, id));
    }
  }
});
t('P2 off: the digest leaves "2" out of missing, missing_s and crit_min', () => {
  const d = get({ searchLoad: 'standard' }, OFF2, 'pulse_source_digest');
  assert.ok(d.includes('in ("1", "3", "4")'));
  assert.ok(/missing = countif\(state == "missing" and/.test(d));
  assert.ok(/missing_asset = iff\(state == "missing" and/.test(d) && /crit_n = iff\(state == "missing" and/.test(d));
  assert.ok(d.includes('where missing > 0 or signals > 0'));
});
t('P2 off, P3 5 d wait: the roll call lists P3 only once silent >= 432000 s; snapshot keeps all rows', () => {
  const r = get({ searchLoad: 'daily' }, EX, 'pulse_roll_call');
  assert.ok(r.includes('in ("1", "4")'));
  assert.ok(/== "3" and silent_min \* 60 >= 432000/.test(r));
  // Spec 084 D11: the roll call's missing state is "not_seen"; the class filter (D7) stays on it.
  assert.ok(/is_miss = iff\(state == "not_seen" and/.test(r));
  assert.ok(/missing_asset = iff\(state == "not_seen" and/.test(r));
  assert.ok(!/where [^\n]*in \("1", "4"\)/.test(r), 'no row filter');
});
t('source_down uses the largest remindH', () => {
  const c = { 1: cls(true, 0, 0, 2), 2: cls(false, 0, 0, 12), 3: cls(true, 0, 0, 0), 4: cls(true, 0, 0, 6) };
  const q = get({ searchLoad: 'standard' }, c, 'pulse_ledger_source');
  assert.ok(q.includes(`now() - pt >= ${12 * 3600}`), 'max remindH 12');
});
