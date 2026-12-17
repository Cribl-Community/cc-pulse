#!/usr/bin/env node
// Review R5 (major, routes.ts:54): for long_silence, routeCondition and defaultCondition always kept
// `event in ("opened", "reminder", "back")` and ignored the event list they were given. So a native pager_duty target
// (notificationsFor limits it to firingEvents; the plain preset sends no event_action, spec 030 §3) also got `back`,
// and each recovery opened a new PagerDuty incident. A route's own when.events and Send recovery notifications off
// were ignored too. This checks the notification conditions and the derived searches their notifications read.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-long-events-'));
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
const ID = 'pulse_alert_long_silence';
const parent = { id: ID, cron: '40 * * * *' };
const TYPES = { pd1: 'pager_duty', slack1: 'slack' };
const LOADS = ['standard', 'fast', 'hourly', 'sixhourly'];
const ALL = ['back', 'opened', 'reminder'];
const FIRING = ['opened', 'reminder'];
/** Every filtering `event in (…)` list in a query or condition (each sorted, in order of appearance). A condition
 *  starts with it; in a query it follows `where` or `and` (the ev_rank `iff(event in …)` sort key does not filter). */
const evLists = (q) => [...String(q ?? '').matchAll(/(?:^|where |and )event in \(([^)]*)\)/g)].map((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]).sort());
/** The event list of a condition / query with no final-route negation: every filter in it is the same list. */
const evs = (q) => {
  const l = evLists(q);
  assert.ok(l.length >= 1, `an event filter in ${q}`);
  for (const x of l) assert.deepEqual(x, l[0], `one event list in ${q}`);
  return l[0];
};
const settings = (load, routes = [], extra = {}) => S.normalizeSettings({ searchLoad: load, notify: { classes: EX, routes, ...extra } });

/** Each notification with the derived search it reads (routeSearches / defaultSearches, as alertsPlan writes them). */
function readBy(load, ns, routes, r, extra) {
  const b = D.derivedBuilders(settings(load, routes, extra));
  const v = r ? b.routeSearches(parent, r, ns) : b.defaultSearches(parent, ns);
  const byId = new Map(v.searches.map((s) => [s.id, s]));
  return v.notes.map((n) => ({ n, s: byId.get(n.conf.savedQueryId) }));
}

t('longEvents maps the event list: back only with a recovery', () => {
  assert.deepEqual(R.longEvents(['opened', 'reminder', 'resolved', 'expired']), ['opened', 'reminder', 'back']);
  assert.deepEqual(R.longEvents(['opened', 'reminder']), ['opened', 'reminder']);
  assert.deepEqual(R.longEvents(R.firingEvents(['opened', 'reminder', 'resolved', 'expired'])), ['opened', 'reminder']);
  assert.deepEqual(R.longEvents(['resolved']), ['back']);
  assert.equal(R.LONG_EVENTS_CLAUSE, 'event in ("opened", "reminder", "back")');
  assert.deepEqual(evs(R.routeCondition({}, 'long_silence')), ALL, 'all four events: opened, reminder, back (AC7)');
  assert.deepEqual(evs(R.routeCondition({ events: ['opened', 'reminder'] }, 'long_silence')), FIRING);
  assert.deepEqual(evs(R.routeCondition({}, 'long_silence', ['opened', 'reminder'])), FIRING);
  assert.deepEqual(evs(R.defaultCondition([], 'long_silence', undefined, ['opened', 'reminder'])), FIRING);
  assert.deepEqual(evs(R.defaultCondition([], 'long_silence', ['opened', 'reminder'])), FIRING);
  assert.deepEqual(evs(R.defaultCondition([], 'long_silence')), ALL);
  for (const c of [R.routeCondition({ events: ['opened'] }, 'long_silence'), R.defaultCondition([], 'long_silence', ['reminder'])]) assert.ok(!c.includes('"open"'), c);
});

t('a native pager_duty default target gets no back; the other default target keeps it', () => {
  for (const load of LOADS) {
    const ns = R.notificationsFor({ id: ID, desc: 'd' }, [], { targets: ['pd1', 'system_notifications'], email: '' }, { targetTypes: TYPES });
    const pd = ns.filter((n) => n.targets[0] === 'pd1');
    const other = ns.filter((n) => n.targets[0] === 'system_notifications');
    assert.equal(pd.length, R.ALERT_SLOTS);
    assert.equal(other.length, R.ALERT_SLOTS);
    for (const n of pd) assert.deepEqual(evs(n.conf.customValue), FIRING, `${load} ${n.id}`);
    for (const n of other) assert.deepEqual(evs(n.conf.customValue), ALL, `${load} ${n.id}`);
    const read = readBy(load, ns, []);
    for (const { n, s } of read) {
      assert.ok(s, `${load} ${n.id}: reads a derived search`);
      assert.deepEqual(evs(s.query), n.targets[0] === 'pd1' ? FIRING : ALL, `${load} ${n.id} → ${s.id}`);
    }
    // The PagerDuty copy reads its own search, so the system_notifications searches still send back.
    const pdIds = new Set(read.filter((x) => x.n.targets[0] === 'pd1').map((x) => x.s.id));
    const otherIds = new Set(read.filter((x) => x.n.targets[0] !== 'pd1').map((x) => x.s.id));
    for (const id of pdIds) assert.ok(!otherIds.has(id), `${load}: ${id} is not shared`);
  }
});

t('a native pager_duty route target gets no back', () => {
  const route = { id: 'r1', name: 'P3 long silence', final: true, when: { kinds: ['long_silence'] }, targets: ['pd1', 'slack1'] };
  for (const load of LOADS) {
    const ns = R.notificationsFor({ id: ID, desc: 'd' }, [route], { targets: ['system_notifications'], email: '' }, { targetTypes: TYPES })
      .filter((n) => R.isRouteNotification(n.id, ID, route.id));
    assert.equal(ns.length, 2 * R.ALERT_SLOTS);
    for (const { n, s } of readBy(load, ns, [route], route)) {
      const want = n.targets[0] === 'pd1' ? FIRING : ALL;
      assert.ok(s, `${load} ${n.id}: reads a derived search`);
      assert.deepEqual(evs(s.query), want, `${load} ${n.id} → ${s.id}`);
    }
    for (const n of ns) assert.deepEqual(evs(n.conf.customValue), n.targets[0] === 'pd1' ? FIRING : ALL, `${load} ${n.id} condition`);
  }
});

t("a route's own when.events without recoveries: no back", () => {
  const route = { id: 'r1', name: 'no recoveries', final: true, when: { kinds: ['long_silence'], events: ['opened', 'reminder'] }, targets: ['slack1'] };
  for (const load of LOADS) {
    const b = D.derivedBuilders(settings(load, [route]));
    assert.deepEqual(evs(b.routeSearch(parent, route).query), FIRING, `${load}: route search`);
    const ns = R.notificationsFor({ id: ID, desc: 'd' }, [route], { targets: ['system_notifications'], email: '' }, { targetTypes: TYPES })
      .filter((n) => R.isRouteNotification(n.id, ID, route.id));
    assert.ok(ns.length);
    for (const n of ns) assert.deepEqual(evs(n.conf.customValue), FIRING, n.id);
    for (const { s } of readBy(load, ns, [route], route)) assert.deepEqual(evs(s.query), FIRING, `${load} ${s.id}`);
  }
});

t('Send recovery notifications off: no back on the default or on a route without its own events', () => {
  const route = { id: 'r1', name: 'P3', final: false, when: { kinds: ['long_silence'] }, targets: ['slack1'] };
  for (const load of LOADS) {
    const b = D.derivedBuilders(settings(load, [route], { recovery: false }));
    assert.deepEqual(evs(b.defaultSearch(parent).query), FIRING, `${load}: default search`);
    assert.deepEqual(evs(b.routeSearch(parent, route).query), FIRING, `${load}: route search`);
    const ns = R.notificationsFor({ id: ID, desc: 'd' }, [route], { targets: ['system_notifications'], email: '', events: ['opened', 'reminder'] }, { targetTypes: TYPES });
    assert.ok(ns.length);
    for (const n of ns) assert.deepEqual(evs(n.conf.customValue), FIRING, n.id);
    const dn = ns.filter((n) => !R.isRouteNotification(n.id, ID, route.id));
    for (const { s } of readBy(load, dn, [route], undefined, { recovery: false })) assert.deepEqual(evs(s.query), FIRING, `${load} ${s.id}`);
  }
});

t('recoveries on, no PagerDuty: route and default searches keep opened, reminder, back (AC7)', () => {
  const route = { id: 'r1', name: 'x', final: true, when: { kinds: ['long_silence'] }, targets: ['system_notifications'] };
  for (const load of LOADS) {
    const b = D.derivedBuilders(settings(load, [route]));
    assert.deepEqual(evs(b.routeSearch(parent, route).query), ALL);
    const d = evLists(b.defaultSearch(parent).query);
    assert.ok(d.length >= 1 && d.every((l) => JSON.stringify(l) === JSON.stringify(ALL)), JSON.stringify(d));
    assert.deepEqual(evs(D.derivedBuilders(settings(load)).defaultSearch(parent).query), ALL);
  }
});
