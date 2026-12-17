// Spec 081 F1: the `sixhourly` refresh period (Every 6 hours) in src/lib/cadence.ts, the D1 labels and the
// shortest-first order, and its saved searches (hourly's apart from the D4 crons).
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deepStrictEqual } from 'node:assert';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-cadence-sixhourly-'));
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
const C = await build('src/lib/cadence.ts', 'cadence');
const S = await build('src/lib/settings.ts', 'settings');
const K = await build('src/lib/kql.ts', 'kql');
const defsOf = (o) => K.savedSearches(S.normalizeSettings(o));

let fail = 0;
const t = (msg, fn) => { let r; try { r = fn(); } catch (e) { r = `threw ${e.message}`; } if (r !== true) { fail++; console.log(`FAIL ${msg}`, r === false ? '' : r); } };
const eq = (a, b) => { deepStrictEqual(a, b); return true; };

const rc = { hour: 7, minute: 0, tz: 'Europe/Paris' };
const c6 = C.cadenceOf('sixhourly', rc);
const c1 = C.cadenceOf('hourly', rc);

/* AC1: the cadence */
t('LOADS has sixhourly', () => eq([...C.LOADS], ['standard', 'fast', 'hourly', 'sixhourly', 'daily']));
t('sixhourly crons (D4)', () => eq(c6.crons, {
  pulse_rollup: '3 * * * *', pulse_state: '5 0,6,12,18 * * *', pulse_ledger_asset: '15 0,6,12,18 * * *', pulse_ledger_source: '15 0,6,12,18 * * *',
  pulse_alert_missing: '25 0,6,12,18 * * *', pulse_alert_source_down: '25 0,6,12,18 * * *', pulse_source_digest: '15 7 * * *', pulse_roll_call: null,
  pulse_seen: '20 7 * * *',
}));
t('sixhourly digest follows the roll-call hour', () => C.cadenceOf('sixhourly', { hour: 21, tz: 'UTC' }).crons.pulse_source_digest === '15 21 * * *');
t('sixhourly tz is the roll-call zone', () => c6.tz === 'Europe/Paris');
t('sixhourly numbers', () => eq([c6.everyS, c6.runsPerDay, c6.snapshotEarliest, c6.snapshotMaxAgeS, c6.historyOnTick, c6.snapshotJob],
  [21600, 46, '-7h', 22200, true, 'pulse_state']));
t('sixhourly rollup deep-equal to hourly (D5)', () => eq(c6.rollup, c1.rollup));
t('sixhourly chainStepS 600, freshS 1800', () => C.chainStepS('sixhourly') === 600 && C.freshS('sixhourly') === 1800);
t('sixhourly routeWindowS = one period + freshS', () => C.routeWindowS('sixhourly') === 21600 + 1800);
t('sixhourly routeKeepLastN 2', () => C.routeKeepLastN('sixhourly') === 2);
t('routeWindowS unchanged for the other loads', () => eq(['standard', 'fast', 'hourly', 'daily'].map(C.routeWindowS), [300, 1800, 5400, 300]));
t('routeKeepLastN unchanged for the other loads', () => eq(['standard', 'fast', 'hourly', 'daily'].map(C.routeKeepLastN), [2, 4, 3, 2]));
t('LOAD_CEILING.sixhourly', () => eq(C.LOAD_CEILING.sixhourly, { fits: 10000 }));
t('normalizeLoad keeps sixhourly', () => C.normalizeLoad('sixhourly') === 'sixhourly' && C.normalizeLoad('bogus') === 'standard');
t('alertDelayMaxS sixhourly', () => C.alertDelayMaxS('sixhourly') === 21600 + 1800 + 7200);

/* installedLoad */
const st = { id: 'pulse_state', enabled: true, cron: '5 0,6,12,18 * * *', exists: true };
const rcOn = { id: 'pulse_roll_call', enabled: true, cron: '0 7 * * *', exists: true };
t('installedLoad sixhourly', () => C.installedLoad([st]) === 'sixhourly');
t('installedLoad mixed with a roll call', () => C.installedLoad([st, rcOn]) === 'mixed');
t('installedLoad hourly still hourly', () => C.installedLoad([{ ...st, cron: '5 * * * *' }]) === 'hourly');

/* AC3: labels and order */
t('OFFERED_LOADS shortest first', () => eq([...C.OFFERED_LOADS], ['fast', 'hourly', 'sixhourly', 'daily', 'standard']));
t('LOAD_LABEL = D1', () => eq(C.LOAD_LABEL, { standard: 'Every 5 minutes (experimental)', fast: 'Every 15 minutes', hourly: 'Every hour', sixhourly: 'Every 6 hours', daily: 'Once a day' }));
t('no label says economy', () => Object.values(C.LOAD_LABEL).every((v) => !/economy/i.test(v)));
t('tile lines D1', () => C.LOAD_TILE_LINE.fast === 'Alerts within about 30 minutes' && C.LOAD_TILE_LINE.hourly === 'Alerts within about 2 hours'
  && C.LOAD_TILE_LINE.sixhourly === 'Alerts within about 8½ hours' && C.LOAD_TILE_LINE.daily === 'A daily brief of missing senders, no incident alerts');

/* AC5: alertsText */
t("alertsText sixhourly 'about 8½ hours'", () => C.alertsText('sixhourly') === 'about 8½ hours');
t('alertsText minutes below 2 hours', () => eq(['standard', 'fast', 'hourly'].map(C.alertsText), ['about 10 minutes', 'about 30 minutes', 'about 2 hours']));

/* AC4: saved searches */
// The ratchet fixture is a per-spec snapshot of main, kept out of the public tree: skip there.
const FROZEN = join(root, 'specs/081-refresh-period-from-discovery/fixtures/searches-main.json');
if (!existsSync(FROZEN)) console.log('skip AC4 ratchet (spec 081 fixture, not in the public tree)');
const frozen = existsSync(FROZEN) ? JSON.parse(readFileSync(FROZEN, 'utf8')) : { combos: {} };
// Spec 079 D3: kql.ts CRIT_KQL replaces the old "unclassified is P3" expression; nothing else changes.
const OLD_CRIT = 'iff(isempty(tostring(criticality)), "3", tostring(criticality))';
const d3 = (qs) => Object.fromEntries(Object.entries(qs).map(([id, q]) => [id, q.replaceAll(OLD_CRIT, K.CRIT_KQL).replace(/ left the [\d.]+ h window; Pulse/g, ' forgotten after 30 days; Pulse')]));
// Spec 083 D8/D10: on Every hour and Once a day the searches that read heartbeats or the rollup (pulse_rollup,
// pulse_state, pulse_roll_call) bin on SLOT and use the period's rollup; scripts/test-kql-slots.mjs covers them.
const SLOTTED = new Set(['pulse_rollup', 'pulse_state', 'pulse_roll_call']);
// Spec 084 D16: the ledgers read _seen now (test-ledger-seen.mjs), so they no longer equal the main fixture.
const LEDGERS = new Set(['pulse_ledger_asset', 'pulse_ledger_source']);
const unslotted = (qs) => Object.fromEntries(Object.entries(qs).filter(([id]) => !SLOTTED.has(id) && !LEDGERS.has(id)));
for (const [name, o] of Object.entries(frozen.combos)) {
  t(`${name}: byte-identical to the fixture (CRIT_KQL substituted, 083's slotted searches aside)`, () => eq(unslotted(Object.fromEntries(defsOf(o).filter((d) => d.id !== 'pulse_seen').map((d) => [d.id, d.query]))), unslotted(d3(frozen.searches[name]))));
}
for (const rollup of ['auto', 'off']) {
  const h = defsOf({ searchLoad: 'hourly', rollup });
  const s6 = defsOf({ searchLoad: 'sixhourly', rollup });
  t(`sixhourly-${rollup}: same ids as hourly`, () => eq(s6.map((d) => d.id), h.map((d) => d.id)));
  // D4 digest window: the sixhourly digest reads pulse_state runs from the last 23400 s, not 1800 s.
  const win = (d) => (d.id === 'pulse_source_digest' ? { ...d, query: d.query.replaceAll('now() - 23400', 'now() - 1800') } : d);
  const noCron = (d) => { const { cron, ...rest } = win(d); return rest; };
  // Spec 083 D10: pulse_rollup and pulse_state differ by bucket (3600 vs 900) and dataset (_1h vs _15m).
  const same = (l) => l.filter((d) => d.id !== 'pulse_rollup' && d.id !== 'pulse_state').map(noCron);
  t(`sixhourly-${rollup}: equal to hourly apart from cron, the digest window and 083's rollup bucket`, () => eq(same(s6), same(h)));
  t(`sixhourly-${rollup}: the digest window is one period plus freshS`, () => s6.find((d) => d.id === 'pulse_source_digest').query.includes('computed_at >= now() - 23400'));
  const want = C.cadenceOf('sixhourly', S.normalizeSettings({ searchLoad: 'sixhourly' }).rollCall).crons;
  t(`sixhourly-${rollup}: crons from cadenceOf`, () => s6.every((d) => d.cron === want[d.id]));
  t(`sixhourly-${rollup}: only the D4 crons differ from hourly`, () => eq(s6.filter((d, i) => d.cron !== h[i].cron).map((d) => d.id),
    ['pulse_state', 'pulse_ledger_asset', 'pulse_ledger_source', 'pulse_alert_missing', 'pulse_alert_source_down']));
}

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('test-cadence-sixhourly: all passed');
