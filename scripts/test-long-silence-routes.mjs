#!/usr/bin/env node
// Spec 079 §3 / D5: the long_silence route kind, its templates and the event filter on derived searches.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-long-routes-'));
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
const R = await build('src/lib/routes.ts', 'routes');
const D = await build('src/lib/deploy.ts', 'deploy');
const t = (name, f) => { f(); console.log('ok', name); };
const cls = (alert, waitS, quietM, remindH) => ({ alert, waitS, quietM, remindH });
const EX = { 1: cls(true, 0, 30, 0), 2: cls(false, 0, 0, 0), 3: cls(true, 432000, 0, 6), 4: cls(true, 0, 0, 0) };
const settings = (load) => S.normalizeSettings({ searchLoad: load, notify: { classes: EX } });
const parent = { id: 'pulse_alert_long_silence', cron: '40 * * * *' };
const events = (q) => { const m = String(q).match(/event in \(([^)]*)\)/); return m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]).sort() : null; };
const want = ['back', 'opened', 'reminder'];

t('searchKind, columns and templates', () => {
  assert.equal(R.searchKind('pulse_alert_long_silence'), 'long_silence');
  assert.equal(R.searchKind(R.defaultSearchId('long_silence')), 'long_silence');
  const c = R.ALERT_COLUMNS.long_silence;
  assert.ok([...c.strings, ...c.numbers].includes('silent_d'));
  for (const f of [R.textMessage, R.slackMessage]) assert.match(f('long_silence'), /silent_d/);
  assert.match(R.alertEvent(0, 'long_silence'), /"kind":"long_silence"/);
  // Review R4: the derived searches number slots and carry the run's count and the others (was '': one slot, no more_s).
  const sum = R.runSummary('long_silence');
  for (const c of ['n_alerts = count()', 'extend slot = row_number(0)', 'extend others_s = ', 'extend more_s = ', `where slot < ${R.ALERT_SLOTS}`]) assert.ok(sum.includes(c), c);
  assert.match(sum, /sort by __pad asc, alerted_at asc, ev_rank asc, criticality asc, incident_id asc/);
  assert.equal((sum.match(/\| sort /g) ?? []).length, 1, 'one sort (056)');
  assert.ok(!/eventstats/.test(sum), 'no eventstats (056)');
  assert.ok(!/project-away n_alerts/.test(R.runSummary('long_silence', true)), 'the parent rows carry no summary to drop');
});
t('default derived search with no final route', () => {
  for (const load of ['standard', 'fast', 'hourly', 'sixhourly']) {
    const q = D.derivedBuilders(settings(load)).defaultSearch(parent);
    assert.ok(q, load);
    assert.equal(q.id, 'pulse_route_default_long_silence');
    assert.deepEqual(events(q.query), want);
    assert.ok(!/slot ==/.test(q.query));
  }
});
t('route searches and conditions keep opened, reminder, back', () => {
  const route = { id: 'r1', name: 'x', final: true, when: { kinds: ['long_silence'], events: ['opened', 'reminder', 'resolved', 'expired'] }, targets: ['system_notifications'] };
  for (const load of ['standard', 'hourly']) {
    const b = D.derivedBuilders(S.normalizeSettings({ searchLoad: load, notify: { classes: EX, routes: [route] } }));
    assert.deepEqual(events(b.routeSearch(parent, route).query), want);
    assert.deepEqual(events(b.defaultSearch(parent).query), want);
  }
  assert.deepEqual(events(R.routeCondition({}, 'long_silence')), want);
});
t('one target per notification (035), ALERT_SLOTS slots per target (R4), with the event filter', () => {
  const ns = R.notificationsFor({ id: parent.id, desc: 'd' }, [], { targets: ['system_notifications', 'slack1'], email: '' }, { targetTypes: { slack1: 'slack' } });
  assert.equal(ns.length, 2 * R.ALERT_SLOTS);
  for (const n of ns) assert.equal(n.targets.length, 1);
  for (const n of ns) assert.deepEqual(events(n.conf.customValue), want);
});
t('no DELETE in deploy.ts', () => {
  assert.ok(!/method:\s*'DELETE'/.test(readFileSync(join(root, 'src/lib/deploy.ts'), 'utf8')));
});
