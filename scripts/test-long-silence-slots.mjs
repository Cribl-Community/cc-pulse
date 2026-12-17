#!/usr/bin/env node
// Review R4 (major, routes.ts:481): long_silence had one slot and no run summary, so when several senders crossed their
// wait (or came back) in the same hourly run only the first was sent and the message did not say there were more. A
// site outage puts many senders of one class past the same wait at once. This checks the slots (029 / 035 / 036 shape:
// one target per body, resultSet[0] only, one derived search per slot) and steps the derived slot searches over
// hourly runs to count how often each row goes out.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-long-slots-'));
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
const K = await build('src/lib/kql.ts', 'kql');

const t = (name, f) => { f(); console.log('ok', name); };
const cls = (alert, waitS, quietM, remindH) => ({ alert, waitS, quietM, remindH });
const EX = { 1: cls(true, 0, 30, 0), 2: cls(false, 0, 0, 0), 3: cls(true, 432000, 0, 6), 4: cls(true, 0, 0, 0) };
const LOADS = ['standard', 'fast', 'hourly', 'sixhourly'];
const CATCH_UP = ['fast', 'hourly', 'sixhourly'];
const route = { id: 'r1', name: 'P3 long silence', final: true, when: { kinds: ['long_silence'] }, targets: ['pd1'] };
const settings = (load, routes = []) => S.normalizeSettings({ searchLoad: load, notify: { classes: EX, routes } });
const ID = 'pulse_alert_long_silence';
const parentOf = (load) => {
  const p = K.savedSearches(settings(load)).find((x) => x.id === ID);
  assert.ok(p, `${load}: ${ID} installed`);
  return { id: p.id, cron: p.cron };
};
const TYPES = { pd1: 'pager_duty', slack1: 'slack' };
const defaultNotes = () => R.notificationsFor({ id: ID, desc: 'd' }, [], { targets: ['slack1', 'system_notifications'], email: '' }, { targetTypes: TYPES });

t('notificationsFor: ALERT_SLOTS bodies per target, one target each, resultSet[0] only', () => {
  const ns = defaultNotes();
  assert.equal(ns.length, 2 * R.ALERT_SLOTS, 'two targets × five slots (was one per target)');
  for (const n of ns) {
    assert.equal(n.targets.length, 1);
    const msg = String(n.conf.message);
    assert.ok(!/resultSet\[[1-9]\]/.test(msg), `${n.id}: reads resultSet[0] only (036)`);
    assert.match(msg, /\{\{resultSet\[0\]\.more_s\}\}/, `${n.id}: carries the (+N more: …) suffix`);
  }
  assert.deepEqual(ns.map((n) => R.slotOf(n)).sort(), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.match(R.textMessage('long_silence'), /Alerts this run: \{\{resultSet\[0\]\.n_alerts\}\}\./);
  const ev = R.alertEvent(0, 'long_silence');
  assert.ok(ev.includes('"n_alerts":{{resultSet[0].n_alerts}}') && ev.includes('"others":"{{resultSet[0].others_s}}"'), ev);
});

t('templates read only the contract columns, and render under 1,000 characters at the caps', () => {
  const c = R.ALERT_COLUMNS.long_silence;
  const contract = [...c.strings, ...c.numbers];
  const ORIGIN = { origin: 'https://org.cribl.cloud', base: '/app-ui/cc-pulse' };
  const tpls = [R.alertEvent(0, 'long_silence'), R.slackMessage('long_silence'), R.textMessage('long_silence'), R.slackMessage('long_silence', ORIGIN), R.textMessage('long_silence', ORIGIN)];
  const long = {};
  for (const s of c.strings) long[s] = 'x'.repeat(R.ALERT_CAPS.long_silence[s] ?? 9);
  for (const s of c.numbers) long[s] = '9999';
  const url = 'https://main-abcdefgh-ijklmnop.cribl.cloud/search/jobs/1763460000000.12345?group=default_search&tab=results';
  for (const x of tpls) {
    for (const m of x.matchAll(/\{\{resultSet\[0\]\.(\w+)\}\}/g)) assert.ok(contract.includes(m[1]), `column ${m[1]} in ALERT_COLUMNS.long_silence`);
    const out = x.replace(/\{\{([^}]+)\}\}/g, (_, e) => (e === 'searchResultsUrl' ? url : e === 'timestamp' ? '2026-12-15T10:00:00Z' : long[/\.(\w+)$/.exec(e)[1]]));
    assert.ok(out.length <= 1000, `${out.length} chars`);
  }
  assert.ok(JSON.parse(tpls[0].replace(/\{\{([^}]+)\}\}/g, (_, e) => (/\.(\w+)$/.exec(e) ? long[/\.(\w+)$/.exec(e)[1]] : 'x'))).others.length === 160);
});

/** Every slot search the plan writes for the long-silence parent: the default's (no route) and a final route's. */
function slotSearches(load) {
  const parent = parentOf(load);
  const b0 = D.derivedBuilders(settings(load));
  const d = b0.defaultSearches(parent, defaultNotes());
  const b1 = D.derivedBuilders(settings(load, [route]));
  const ns = R.notificationsFor({ id: ID, desc: 'd' }, [route], { targets: ['system_notifications'], email: '' }, { targetTypes: TYPES });
  const r = b1.routeSearches(parent, route, ns.filter((n) => R.isRouteNotification(n.id, ID, route.id)));
  return { parent, default: d, route: r };
}

t('one derived search per slot: slot == i, the run summary, the template head', () => {
  for (const load of LOADS) {
    const { default: d, route: r } = slotSearches(load);
    for (const v of [d, r]) {
      assert.equal(v.searches.length, R.ALERT_SLOTS, `${load}: ${v.searches.map((s) => s.id)}`);
      v.searches.forEach((s, i) => {
        assert.equal(s.id.endsWith(i === 0 ? 'long_silence' : `_s${i}`), true, s.id);
        assert.match(s.query, new RegExp(`\\n\\| where slot == ${i}\\n`), s.id);
        // Review R5: the route's only target is a native pager_duty (firing events only), so its searches send no back.
        const evClause = v === r ? 'event in ("opened", "reminder")' : 'event in ("opened", "reminder", "back")';
        for (const c of ['n_alerts = count()', 'extend slot = row_number(0)', 'extend more_s = ', evClause]) assert.ok(s.query.includes(c), `${s.id}: ${c}`);
        assert.equal((s.query.match(/\| sort /g) ?? []).length, 1, `${s.id}: one sort (056)`);
        assert.ok(!/eventstats/.test(s.query), `${s.id}: no eventstats (056)`);
        const head = /\n\| project ([^\n]*)$/.exec(s.query);
        assert.ok(head && ['more_s', 'n_alerts', 'asset_s', 'silent_d'].every((c) => head[1].split(', ').includes(c)), `${s.id}: head ${head?.[1]}`);
        assert.ok(head[1].split(', ').length <= R.RESULTSET_COLUMNS, `${s.id}: ≤ ${R.RESULTSET_COLUMNS} columns (057)`);
      });
      for (const n of v.notes) {
        assert.equal(n.conf.triggerType, 'resultsCount');
        assert.ok(v.searches.some((s) => s.id === n.conf.savedQueryId), n.id);
      }
      // Each slot's notes point at that slot's search.
      for (const n of v.notes) assert.ok(String(n.conf.savedQueryId).endsWith(R.slotOf(n) === 0 ? 'long_silence' : `_s${R.slotOf(n)}`), n.id);
    }
    if (load === 'standard') for (const s of [...d.searches, ...r.searches]) assert.ok(!/leftanti/.test(s.query), `standard ${s.id}: no catch-up (D1)`);
  }
});

/* An offline model of the slot searches, read from their query text: the parent rows inside the window that pass the
 * event filter, minus (catch-up) the rows the searches named in the leftanti joins returned in their kept runs, sorted
 * as the query sorts, numbered, and `slot == i`. Returns how often each parent row was sent. */
function simulate(load, searches, parentRuns, { hours = 24, delay = () => 0 } = {}) {
  const win = (s) => Number(/^-(\d+)m$/.exec(s.earliest)[1]) * 60;
  const keep = (s) => s.keepLastN ?? 2;
  const info = searches.map((s) => {
    const own = s.query.includes(`join kind=leftanti (dataset="$vt_results" | where jobName == "${s.id}" | project incident_id, event, alerted_at)`);
    const sib = /jobName in \(([^)]*)\) and routed_at < now\(\) - (\d+) \| project incident_id, event, alerted_at\)/.exec(s.query);
    const sibs = sib ? [...sib[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
    const gap = sib ? Number(sib[2]) : 0;
    if (sib) assert.ok(/\n\| extend routed_at = now\(\)\n/.test(s.query) && /\n\| project [^\n]*\brouted_at\b[^\n]*$/.test(s.query), `${s.id} writes routed_at`);
    const slot = Number(/\n\| where slot == (\d+)\n/.exec(s.query)[1]);
    assert.match(s.query, /sort by __pad asc, alerted_at asc, ev_rank asc, criticality asc, incident_id asc/);
    return { s, own, sibs, gap, slot, W: win(s), keep: keep(s) };
  });
  const runs = []; // { id, at, rows }
  const sent = new Map();
  const key = (r) => `${r.incident_id}|${r.event}|${r.alerted_at}`;
  const events = [];
  for (let h = 0; h < hours; h++) {
    const at = h * 3600 + 13 * 60 + delay('p', h);
    events.push({ kind: 'parent', at, rows: (parentRuns[h] ?? []).map((r) => ({ ...r, alerted_at: at })) });
    info.forEach((x, i) => events.push({ kind: 'route', at: h * 3600 + 15 * 60 + delay(x.s.id, h, i), x }));
  }
  events.sort((a, b) => a.at - b.at || (a.kind === 'parent' ? -1 : 1));
  const parentRows = [];
  for (const e of events) {
    if (e.kind === 'parent') { parentRows.push(...e.rows); for (const r of e.rows) sent.set(key(r), 0); continue; }
    const { x } = e;
    let rows = parentRows.filter((r) => r.alerted_at <= e.at && r.alerted_at >= e.at - x.W && ['opened', 'reminder', 'back'].includes(r.event));
    const done = new Set();
    for (const id of [...(x.own ? [x.s.id] : []), ...x.sibs]) {
      const k = searches.find((s) => s.id === id)?.keepLastN ?? 2;
      const older = id === x.s.id ? Infinity : e.at - x.gap; // a sibling's runs count from routed_at < now() - gap only
      const mine = runs.filter((o) => o.id === id && o.at >= e.at - x.W).slice(-k).filter((o) => o.at < older);
      for (const o of mine) for (const r of o.rows) done.add(key(r));
    }
    rows = rows.filter((r) => !done.has(key(r)));
    const rank = (r) => (['opened', 'reminder'].includes(r.event) ? 0 : 1);
    rows.sort((a, b) => a.alerted_at - b.alerted_at || rank(a) - rank(b) || a.criticality.localeCompare(b.criticality) || a.incident_id.localeCompare(b.incident_id));
    const out = rows.slice(0, R.ALERT_SLOTS).filter((_, i) => i === x.slot);
    for (const r of out) sent.set(key(r), sent.get(key(r)) + 1);
    runs.push({ id: x.s.id, at: e.at, rows: out });
  }
  return sent;
}
const opened = (n, h = 0, ev = 'opened') => Array.from({ length: n }, (_, i) => ({ incident_id: `pulse:long:wg:in:site-${h}-${String(i).padStart(2, '0')}:1`, event: ev, criticality: '3' }));

t('a site outage: every sender that crosses its wait in the same run is sent, once', () => {
  for (const load of LOADS) {
    const { default: d, route: r } = slotSearches(load);
    for (const v of [d, r]) {
      // Three senders cross the wait together at hour 2, and come back together at hour 9.
      const runs = { 2: opened(3, 2), 9: opened(3, 2, 'back') };
      const sent = simulate(load, v.searches, runs);
      assert.deepEqual([...sent.values()], [1, 1, 1, 1, 1, 1], `${load} ${v.searches[0].id}: ${JSON.stringify([...sent])}`);
    }
  }
});

t('more than ALERT_SLOTS in one run: the first five go out at once, the rest the next hour on the catch-up loads', () => {
  for (const load of CATCH_UP) {
    const { default: d } = slotSearches(load);
    const sent = simulate(load, d.searches, { 3: opened(7, 3) });
    assert.ok([...sent.values()].every((n) => n === 1), `${load}: ${JSON.stringify([...sent])}`);
  }
  // Standard has no catch-up (D1): the five slots go out and the sixth and seventh are named in the first one's more_s.
  const sent = simulate('standard', slotSearches('standard').default.searches, { 3: opened(7, 3) });
  assert.deepEqual([...sent.values()], [1, 1, 1, 1, 1, 0, 0]);
});

t('late, out-of-order slot runs never send a row twice and lose none on the catch-up loads', () => {
  const lag = [[0, 0, 0, 0, 0], [0, 200, 0, 250, 0], [250, 0, 120, 0, 60], [0, 60, 120, 180, 240], [240, 180, 120, 60, 0]];
  for (const load of CATCH_UP) {
    const { default: d } = slotSearches(load);
    for (const l of lag) {
      const runs = { 1: opened(4, 1), 2: opened(2, 2), 5: opened(6, 5), 6: opened(4, 1, 'back') };
      const sent = simulate(load, d.searches, runs, { delay: (who, h, i) => (who === 'p' ? 0 : l[(i + h) % l.length]) });
      const v = [...sent.values()];
      assert.ok(v.every((n) => n <= 1), `${load} lag ${l}: a row sent twice ${JSON.stringify([...sent])}`);
      assert.ok(v.every((n) => n === 1), `${load} lag ${l}: a row never sent ${JSON.stringify([...sent])}`);
    }
  }
});

t('without the sibling leftanti a row would go out twice (the model catches it)', () => {
  const { default: d } = slotSearches('hourly');
  const stripped = d.searches.map((s) => ({ ...s, query: s.query.replace(/\n\| join kind=leftanti \(dataset="\$vt_results" \| where jobName in \([^)]*\) [^\n]*/g, '') }));
  assert.ok(stripped.every((s) => !/jobName in/.test(s.query)));
  const sent = simulate('hourly', stripped, { 3: opened(3, 3) });
  assert.ok([...sent.values()].some((n) => n > 1), JSON.stringify([...sent]));
});

t('counting this cycle\'s sibling runs would lose a row when the slots start one after another (the model catches it)', () => {
  const { default: d } = slotSearches('hourly');
  const eager = d.searches.map((s) => ({ ...s, query: s.query.replaceAll(/routed_at < now\(\) - \d+/g, 'routed_at < now() - 0') }));
  const oneByOne = (who, h, i) => (who === 'p' ? 0 : i * 30);
  const sent = simulate('hourly', eager, { 3: opened(7, 3) }, { delay: oneByOne });
  assert.ok([...sent.values()].some((n) => n === 0), JSON.stringify([...sent]));
  // The real queries, started one after another the same way, send all seven once.
  assert.ok([...simulate('hourly', d.searches, { 3: opened(7, 3) }, { delay: oneByOne }).values()].every((n) => n === 1));
});
