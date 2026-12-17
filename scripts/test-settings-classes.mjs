#!/usr/bin/env node
// Spec 079 D1/§4: notify.classes migration, the save path, and settingsDiff class rows.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-set-classes-'));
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
const D = await build('src/lib/settingsDiff.ts', 'diff');
let n = 0;
const t = (name, f) => { f(); n++; console.log('ok', name); };

t('no classes: four copies of the legacy values', () => {
  const c = S.normalizeSettings({ learning: { GRACE_S: 300 }, notify: { quietM: 30, remindH: 4 } }).notify.classes;
  for (const k of ['1', '2', '3', '4']) assert.deepEqual(c[k], { alert: true, waitS: 300, quietM: 30, remindH: 4 });
  assert.deepEqual(Object.keys(c), ['1', '2', '3', '4']);
});
t('custom classes kept, missing fields from legacy', () => {
  const c = S.normalizeSettings({ learning: { GRACE_S: 300 }, notify: { quietM: 30, remindH: 4, classes: { 1: { alert: false, waitS: 60 }, 3: { remindH: 8 } } } }).notify.classes;
  assert.deepEqual(c['1'], { alert: false, waitS: 60, quietM: 30, remindH: 4 });
  assert.deepEqual(c['3'], { alert: true, waitS: 300, quietM: 30, remindH: 8 });
  assert.deepEqual(c['2'], { alert: true, waitS: 300, quietM: 30, remindH: 4 });
});
// The KV round trip: what saveSettings PUTs, read back the way loadSettings reads it.
const kvRoundTrip = (s) => JSON.parse(JSON.stringify(S.serializeSettings(s)));
const legacyRec = { searchLoad: 'hourly', learning: { GRACE_S: 300 }, notify: { targets: ['system_notifications'], quietM: 30, remindH: 4 } };
t('save path keeps the stored legacy keys for a rollback (R6)', () => {
  const out = kvRoundTrip(S.normalizeSettings(legacyRec));
  assert.equal(out.learning.GRACE_S, 300);
  assert.equal(out.notify.quietM, 30);
  assert.equal(out.notify.remindH, 4);
  assert.equal(out.notify.classes['2'].waitS, 300);
});
t('a class edit and save, then reload and save again, keep the legacy keys (R6)', () => {
  const s0 = S.normalizeSettings(legacyRec);
  const edited = { ...s0, notify: { ...s0.notify, classes: { ...s0.notify.classes, 3: { ...s0.notify.classes['3'], waitS: 432000 } } } };
  const rec1 = kvRoundTrip(edited);
  assert.deepEqual([rec1.learning.GRACE_S, rec1.notify.quietM, rec1.notify.remindH], [300, 30, 4]);
  const rec2 = kvRoundTrip(S.normalizeSettings(rec1));
  assert.deepEqual([rec2.learning.GRACE_S, rec2.notify.quietM, rec2.notify.remindH], [300, 30, 4]);
  assert.equal(S.normalizeSettings(rec2).notify.classes['3'].waitS, 432000);
  assert.equal(S.normalizeSettings(rec2).notify.classes['1'].waitS, 300);
});
t('a record without the legacy keys does not gain them on save (R6)', () => {
  const out = kvRoundTrip(S.normalizeSettings({ notify: { targets: ['system_notifications'] } }));
  assert.ok(!('GRACE_S' in out.learning));
  assert.ok(!('quietM' in out.notify) && !('remindH' in out.notify));
});
t('deploy record of the in-memory settings vs the saved and reloaded record: no pending change (R6)', () => {
  const s0 = S.normalizeSettings(legacyRec);
  const edited = { ...s0, notify: { ...s0.notify, classes: { ...s0.notify.classes, 3: { ...s0.notify.classes['3'], waitS: 432000 } } } };
  const deployed = { settings: JSON.parse(JSON.stringify(edited)) }; // the manifest records the in-memory settings
  const reloaded = S.normalizeSettings(kvRoundTrip(edited));
  const rows = D.pendingChanges(deployed, reloaded);
  assert.deepEqual(rows, [], `pending: ${JSON.stringify(rows)}`);
  assert.ok(!rows.some((r) => r.label === 'learning.GRACE_S'));
});
t('diff: one Notify row per changed class field', () => {
  const a = S.normalizeSettings({});
  const b = S.normalizeSettings({ notify: { classes: { 3: { waitS: 432000 } } } });
  const rows = D.pendingChanges(a, b).filter((r) => r.area === 'Notify');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].label, 'P3 · wait before alerting');
  assert.equal(D.pendingPhrase(rows[0]), 'P3 · wait before alerting · 0 → 5 d');
  const c = S.normalizeSettings({ notify: { classes: { 1: { alert: false, quietM: 10, remindH: 2 } } } });
  assert.equal(D.pendingChanges(a, c).filter((r) => r.area === 'Notify').length, 3);
});
t('diff: old record against its migration has no Notify row', () => {
  const old = { learning: { GRACE_S: 300 }, notify: { targets: ['system_notifications'], quietM: 30, remindH: 4 } };
  assert.equal(D.pendingChanges(old, S.normalizeSettings(old)).filter((r) => r.area === 'Notify').length, 0);
});
console.log(`${n} passed`);
