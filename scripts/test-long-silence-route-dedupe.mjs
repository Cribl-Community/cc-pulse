#!/usr/bin/env node
// Spec 079 D5 / review R3: pulse_alert_long_silence runs hourly (`13 * * * *`) on every load, so its route and default
// searches must send each opened / reminder / back row once. With the load's routeWindowS (5,400 s on Every hour,
// 23,400 s on Every 6 hours) and no leftanti, every row went out again on the next hourly run (about six times on
// Every 6 hours). This steps the derived searches' window, keepLastN and catch-up over a day of hourly runs with late
// dispatches, and counts how often each parent row is sent.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-long-dedupe-'));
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
const C = await build('src/lib/cadence.ts', 'cadence');
const K = await build('src/lib/kql.ts', 'kql');

const t = (name, f) => { f(); console.log('ok', name); };
const cls = (alert, waitS, quietM, remindH) => ({ alert, waitS, quietM, remindH });
const EX = { 1: cls(true, 0, 30, 0), 2: cls(false, 0, 0, 0), 3: cls(true, 432000, 0, 6), 4: cls(true, 0, 0, 0) };
const route = { id: 'r1', name: 'P3 long silence', final: true, when: { kinds: ['long_silence'] }, targets: ['pd1'] };
const LOADS = ['standard', 'fast', 'hourly', 'sixhourly'];
const settings = (load, routes = []) => S.normalizeSettings({ searchLoad: load, notify: { classes: EX, routes } });

/** The parent as savedSearches() installs it on this load. */
const parentOf = (load) => {
  const p = K.savedSearches(settings(load)).find((x) => x.id === 'pulse_alert_long_silence');
  assert.ok(p, `${load}: pulse_alert_long_silence installed`);
  return { id: p.id, cron: p.cron };
};
const windowS = (earliest) => {
  const m = /^-(\d+)m$/.exec(String(earliest));
  assert.ok(m, `earliest ${earliest}`);
  return Number(m[1]) * 60;
};

/** Every derived search the plan writes for pulse_alert_long_silence on this load: the route's and the default's,
 *  with and without notifications (routeSearches / defaultSearches read them through vtSearches). */
function derived(load) {
  const parent = parentOf(load);
  const out = [];
  const b0 = D.derivedBuilders(settings(load));
  out.push(b0.defaultSearch(parent));
  const nsDefault = R.notificationsFor({ id: parent.id, desc: 'd' }, [], { targets: ['pd1', 'system_notifications'], email: '' }, { targetTypes: { pd1: 'pager_duty' } });
  out.push(...b0.defaultSearches(parent, nsDefault).searches);
  const b1 = D.derivedBuilders(settings(load, [route]));
  out.push(b1.routeSearch(parent, route), b1.defaultSearch(parent));
  const ns = R.notificationsFor({ id: parent.id, desc: 'd' }, [route], { targets: ['system_notifications'], email: '' }, { targetTypes: { pd1: 'pager_duty' } });
  out.push(...b1.routeSearches(parent, route, ns.filter((n) => R.isRouteNotification(n.id, parent.id, route.id))).searches);
  return out.filter(Boolean).map((s) => ({ ...s, cron: s.cron ?? parent.cron }));
}

/** The minute a `M * * * *` cron fires on. */
const minuteOf = (cron) => {
  const m = /^(\d+) \* \* \* \*$/.exec(cron);
  assert.ok(m, `hourly cron ${cron}`);
  return Number(m[1]);
};

/** Steps 24 hourly parent runs and their route runs. Each start is late by up to freshS (the dispatch delay the
 *  catch-up is sized for). A parent run writes one row per run; a route run reads the parent runs inside its window,
 *  minus (catch-up) the rows its own runs inside the window and keepLastN returned. Returns sends per parent run. */
function simulate(load, s, parentCron, delays) {
  const W = windowS(s.earliest);
  const keep = s.keepLastN ?? 2;
  const catchUp = s.query.includes('join kind=leftanti') && s.query.includes(`jobName == "${s.id}"`);
  const F = C.freshS(load);
  const pm = minuteOf(parentCron), rm = minuteOf(s.cron);
  const H = 24;
  const parents = Array.from({ length: H }, (_, h) => h * 3600 + pm * 60 + delays[h % delays.length] * F);
  const routes = Array.from({ length: H }, (_, h) => h * 3600 + rm * 60 + delays[(h + 2) % delays.length] * F).sort((a, b) => a - b);
  const sent = new Map(parents.map((p) => [p, 0]));
  const own = []; // { at, rows }
  for (const r of routes) {
    let rows = parents.filter((p) => p <= r && p >= r - W);
    if (catchUp) {
      const prev = own.filter((o) => o.at >= r - W).slice(-keep);
      const done = new Set(prev.flatMap((o) => o.rows));
      rows = rows.filter((p) => !done.has(p));
    }
    for (const p of rows) sent.set(p, sent.get(p) + 1);
    own.push({ at: r, rows });
  }
  // The last parent runs may have no route run after them inside the day: judge the first 22.
  return parents.slice(0, H - 2).map((p) => sent.get(p));
}

const DELAYS = [[0], [1], [0, 1], [1, 0, 0], [0.5, 1, 0, 0.2]];

t('long-silence routing never sends a parent row twice, on every alerting load', () => {
  for (const load of LOADS) {
    const parent = parentOf(load);
    assert.equal(parent.cron, '13 * * * *', `${load}: the parent runs hourly`);
    for (const s of derived(load)) {
      for (const d of DELAYS) {
        const sends = simulate(load, s, parent.cron, d);
        const twice = sends.filter((n) => n > 1).length;
        assert.equal(twice, 0, `${load} ${s.id} (earliest ${s.earliest}, keepLastN ${s.keepLastN ?? 2}, delays ${d}): ${twice} parent runs sent more than once (max ${Math.max(...sends)})`);
      }
    }
  }
});

t('on the catch-up loads a late parent run is still sent once', () => {
  for (const load of ['fast', 'hourly', 'sixhourly']) {
    const parent = parentOf(load);
    for (const s of derived(load)) {
      for (const d of DELAYS) {
        const sends = simulate(load, s, parent.cron, d);
        assert.ok(sends.every((n) => n === 1), `${load} ${s.id} delays ${d}: sends ${JSON.stringify(sends)}`);
      }
    }
  }
});

t('the window follows the hourly parent, not the load period', () => {
  const want = { standard: ['-5m', 2], fast: ['-75m', 2], hourly: ['-90m', 3], sixhourly: ['-90m', 3] };
  for (const load of LOADS) {
    for (const s of derived(load)) {
      assert.equal(s.earliest, want[load][0], `${load} ${s.id} earliest`);
      assert.equal(s.keepLastN ?? 2, want[load][1], `${load} ${s.id} keepLastN`);
    }
  }
  assert.equal(C.longRouteWindowS('sixhourly'), 5400);
  assert.equal(C.longRouteKeepLastN('hourly'), 3);
});

t('catch-up queries keep the opened / reminder / back filter and the columns their leftanti reads', () => {
  for (const load of ['fast', 'hourly', 'sixhourly']) {
    const all = derived(load);
    assert.ok(all.length >= 5, `${load}: route, default and their notified copies (${all.length})`);
    assert.ok(all.some((s) => /\n\| project [^\n]*$/.test(s.query)), `${load}: a notified copy ends on its template head`);
    for (const s of all) {
      assert.match(s.query, new RegExp(`join kind=leftanti \\(dataset="\\$vt_results" \\| where jobName == "${s.id}" \\| project incident_id, event, alerted_at\\) on incident_id, event, alerted_at`), `${load} ${s.id}`);
      // Review R5: a search only native pager_duty notifications read keeps the firing events (no back).
      assert.match(s.query, /(where|and) event in \("opened", "reminder"(, "back")?\)/, `${load} ${s.id}`);
      const head = /\n\| project ([^\n]*)$/.exec(s.query);
      if (head) for (const c of ['incident_id', 'event', 'alerted_at']) assert.ok(head[1].split(', ').includes(c), `${load} ${s.id} head keeps ${c}`);
    }
  }
  for (const load of ['fast', 'hourly', 'sixhourly']) {
    const all = derived(load);
    assert.ok(all.some((s) => /where event in \("opened", "reminder", "back"\)/.test(s.query)), `${load}: the non-PagerDuty searches keep back`);
    assert.ok(all.some((s) => /where event in \("opened", "reminder"\)/.test(s.query)), `${load}: the native PagerDuty searches drop back (R5)`);
  }
  for (const s of derived('standard')) assert.ok(!/leftanti/.test(s.query), `standard ${s.id}: unchanged (D1)`);
});

t('the other kinds keep the load window (spec 051 / 081 unchanged)', () => {
  const b = D.derivedBuilders(settings('sixhourly', [{ ...route, when: {} }]));
  const rs = b.routeSearch({ id: 'pulse_alert_missing', cron: '25 */6 * * *' }, { ...route, when: {} });
  assert.equal(rs.earliest, `-${C.routeWindowS('sixhourly') / 60}m`);
  assert.equal(rs.keepLastN ?? 2, C.routeKeepLastN('sixhourly'));
});
