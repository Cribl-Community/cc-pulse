#!/usr/bin/env node
// Spec 079 §3 / D5: longSilence() and its saved search pulse_alert_long_silence.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-long-silence-'));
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
const EX = { 1: cls(true, 0, 30, 0), 2: cls(false, 0, 0, 0), 3: cls(true, 432000, 0, 6), 4: cls(true, 0, 0, 0) };
const defs = (searchLoad, classes) => K.savedSearches(S.normalizeSettings({ searchLoad, ...(classes ? { notify: { classes } } : {}) }));
const find = (d) => d.find((x) => x.id === 'pulse_alert_long_silence');

t('hourly, example: hourly cron over 7 days, notifies', () => {
  const d = find(defs('hourly', EX));
  assert.ok(d);
  assert.match(d.cron, /^\d+ \* \* \* \*$/);
  assert.equal(d.earliest, '-7d');
  assert.equal(d.notify, true);
  assert.notEqual(d.enabled, false);
});
t('present on every period but Once a day', () => {
  for (const l of ['standard', 'fast', 'hourly', 'sixhourly']) assert.ok(find(defs(l, EX)), l);
  assert.ok(!find(defs('daily', EX)));
});
t('default settings: no long-silence search', () => {
  for (const l of ['standard', 'fast', 'hourly', 'sixhourly', 'daily']) assert.ok(!find(defs(l)), l);
});
const q = find(defs('hourly', EX)).query;
t('query reads the rollup, the three lookups and its own previous run', () => {
  // Spec 083 D10: on Every hour the rollup is <ds>_15m (standard / fast keep _5m).
  assert.match(q, /dataset="[^"]+_15m"/);
  assert.match(find(defs('standard', EX)).query, /dataset="[^"]+_5m"/);
  assert.match(find(defs('sixhourly', EX)).query, /dataset="[^"]+_1h"/);
  for (const f of ['pulse_assets.csv', 'pulse_overrides.csv', 'pulse_maintenance.csv']) assert.match(q, new RegExp(`lookup ${f.replace('.', '\\.')}`));
  assert.match(q, /\$vt_results/);
  assert.ok(q.includes('jobName == "pulse_alert_long_silence"'));
  assert.ok(q.includes('432000'));
  assert.ok(!/eventstats/.test(q) && !/\|\s*sort\b/.test(q), '056: no eventstats or sort');
});
t('seeding: opened only when n_led > 0', () => {
  const ev = q.split('\n').find((l) => l.startsWith('| extend event = '));
  assert.equal([...ev.matchAll(/"opened"/g)].length, 1);
  assert.match(q, /iff\(n_led > 0, "opened", "open"\)/);
  for (const e of ['"open"', '"reminder"', '"back"']) assert.ok(q.includes(e));
});
t('criticality is a string; silent_d and pulse:long: are output', () => {
  assert.match(q, /criticality = iff\(tostring\(criticality\)/);
  assert.ok(!/max\(criticality\)/.test(q));
  assert.ok(q.includes('silent_d') && q.includes('"pulse:long:"'));
  assert.match(q, /\| project [^\n]*\bsilent_d\b[^\n]*\bincident_id\b/);
});
t('only the long classes get a wait', () => {
  const wl = q.split('\n').find((l) => l.startsWith('| extend w = '));
  assert.ok(wl.includes('criticality == "3", 432000'));
  assert.ok(!wl.includes('criticality == "2"') && !wl.includes('criticality == "1"'));
});
