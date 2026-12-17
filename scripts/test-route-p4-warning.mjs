#!/usr/bin/env node
// Spec 079 D3: routes with maxCriticality below 4 no longer receive the unclassified senders (now P4). The plan step and
// the Routing preview name each such route with the count of unclassified senders from the snapshot.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-p4-warn-'));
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
const F = await build('src/lib/fleetPlan.ts', 'fleetPlan');
let fails = 0;
const t = (name, f) => { try { f(); console.log('ok', name); } catch (e) { fails++; console.log('FAIL', name, e.message); } };

const WANT = 'Route "P1–P3 to Slack" no longer receives the 41 unclassified senders (now P4).';
const P3 = { id: 'r1', name: 'P1–P3 to Slack', when: { maxCriticality: 3 }, targets: ['system_notifications'], final: false };
const P4 = { id: 'r2', name: 'P1–P4 everywhere', when: { maxCriticality: 4 }, targets: ['system_notifications'], final: false };
const ANYR = { id: 'r3', name: 'Any', when: {}, targets: ['system_notifications'], final: false };
const P1 = { id: 'r4', name: 'P1 page', when: { maxCriticality: 1, kinds: ['missing'] }, targets: ['system_notifications'], final: true };
const mk = (routes, load = 'standard') => S.normalizeSettings({ searchLoad: load, notify: { targets: ['system_notifications'], routes } });

t('p4RouteWarning: lists only routes with maxCriticality below 4, with the count', () => {
  const w = R.p4RouteWarning([P3, P4, ANYR, P1], 41);
  assert.deepEqual(w.routes.map((r) => r.id), ['r1', 'r4']);
  assert.equal(w.unclassified, 41);
  assert.deepEqual(R.p4RouteWarning([P4, ANYR], 41).routes, []);
  assert.deepEqual(R.p4RouteWarning([], 41).routes, []);
});

t('p4RouteWarningTexts: the spec sentence, one per route; nothing at 0', () => {
  assert.deepEqual(R.p4RouteWarningTexts([P3], 41), [WANT]);
  assert.deepEqual(R.p4RouteWarningTexts([P3, P4, ANYR, P1], 41), [WANT, 'Route "P1 page" no longer receives the 41 unclassified senders (now P4).']);
  assert.deepEqual(R.p4RouteWarningTexts([P3], 0), []);
  assert.deepEqual(R.p4RouteWarningTexts([P4, ANYR], 41), []);
  assert.deepEqual(R.p4RouteWarningTexts([P3], 1), ['Route "P1–P3 to Slack" no longer receives the 1 unclassified sender (now P4).']);
});

t('unclassifiedCount: distinct assets with no criticality 1–4 (outside 1–4 reads as P4, Q7)', () => {
  const fleet = [{ asset: 'a' }, { asset: 'a' }, { asset: 'b' }, { asset: 'c' }, { asset: 'd' }, { asset: 'e' }, { asset: 'f' }];
  const inv = { b: { criticality: 2 }, c: { criticality: '3' }, d: { criticality: 7 }, e: { criticality: '' }, f: {} };
  assert.equal(R.unclassifiedCount(fleet, inv), 4); // a (twice, once), d, e, f
  assert.equal(R.unclassifiedCount([], inv), 0);
});

const routeStep = (plan, id) => plan.find((s) => s.id === id);
const text = (plan) => plan.map((s) => `${s.detail ?? ''}\n${(s.lines ?? []).join('\n')}`).join('\n');

t('alertsPlan: the route step names the route and the count', () => {
  const plan = D.alertsPlan(mk([P3]), true, undefined, [], {}, { unclassified: 41 });
  const st = routeStep(plan, 'pulse_alert_missing_route_r1');
  assert.ok(st, 'route step exists');
  assert.ok(st.detail.includes(WANT), st.detail);
  assert.ok(plan.filter((s) => (s.detail ?? '').includes(WANT)).every((s) => /_route_r1$/.test(s.id)), 'only route r1 steps carry it');
});

t('alertsPlan: no warning at count 0, for maxCriticality 4, or without a criticality filter', () => {
  for (const [routes, n] of [[[P3], 0], [[P3], undefined], [[P4], 41], [[ANYR], 41], [[P4, ANYR], 41]]) {
    const plan = D.alertsPlan(mk(routes), true, undefined, [], {}, n === undefined ? {} : { unclassified: n });
    assert.ok(!/no longer receives/.test(text(plan)), JSON.stringify({ routes: routes.map((r) => r.id), n }));
  }
});

t('alertsPlan: keep option and the warning together', () => {
  const plan = D.alertsPlan(mk([P3]), true, undefined, [], {}, { keep: ['pulse_state'], unclassified: 41 });
  assert.ok(!plan.some((s) => s.id === 'pulse_state'));
  assert.ok(routeStep(plan, 'pulse_alert_missing_route_r1').detail.includes(WANT));
});

t('Setup plan (fleetPlan + planWithP4RouteWarnings): the search/ route step names it, once', () => {
  const s = mk([P3]);
  const fp = F.fleetPlan([], s, { alerts: true, enabled: true, link: {} });
  const plan = D.planWithP4RouteWarnings(fp, s.notify.routes, 41);
  const st = plan.steps.find((x) => x.id === 'search/pulse_alert_missing_route_r1');
  assert.ok(st && st.detail.includes(WANT), st?.detail);
  assert.equal(st.detail.split(WANT).length - 1, 1);
  const lane = plan.lanes.find((l) => l.id === 'search');
  assert.ok(lane.steps.find((x) => x.id === st.id).detail.includes(WANT), 'lane step carries it too');
  const again = D.planWithP4RouteWarnings(plan, s.notify.routes, 41).steps.find((x) => x.id === st.id);
  assert.equal(again.detail.split(WANT).length - 1, 1, 'applied twice: still once');
  assert.equal(D.planWithP4RouteWarnings(fp, s.notify.routes, 0), fp);
  const p4 = mk([P4]);
  assert.ok(!/no longer receives/.test(text(D.planWithP4RouteWarnings(F.fleetPlan([], p4, { alerts: true, enabled: true, link: {} }), p4.notify.routes, 41).steps)));
});

t('pages: Setup and AskBar pass the snapshot count; the Routing section and route drawer render the texts', () => {
  const setup = readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8');
  assert.match(setup, /unclassifiedCount\(fleet \?\? \[\], inventory \?\? \{\}\)/);
  assert.match(setup, /planWithP4RouteWarnings\(built, settings\.notify\?\.routes \?\? \[\], unclassified\)/);
  const ask = readFileSync(join(root, 'src/components/AskBar.tsx'), 'utf8');
  assert.match(ask, /\{ unclassified: unclassifiedCount\(fleet, inventory\) \}/);
  const alerts = readFileSync(join(root, 'src/pages/Alerts.tsx'), 'utf8');
  assert.match(alerts, /p4RouteWarningTexts\(routes, unclassified\)/);
  assert.match(alerts, /p4RouteWarningTexts\(\[\{ \.\.\.f,/);
  assert.equal((alerts.match(/p4Warn\.map\(\(t\) => <Alert/g) ?? []).length, 2);
});

if (fails) { console.log(`${fails} failed`); process.exit(1); }
console.log('All route P4 warning checks pass');
