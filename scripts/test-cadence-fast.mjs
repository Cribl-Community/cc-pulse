// Spec 046 F1: the `fast` load (every 15 minutes) in src/lib/cadence.ts; R1 (2026-11-27): offered order, fast
// recommended, standard experimental, Economy at a chosen minute and zone.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deepStrictEqual } from 'node:assert';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-cadence-fast-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/cadence.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'c.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const C = await import(join(tmp, 'c.mjs'));

let fail = 0;
const t = (msg, fn) => { let r; try { r = fn(); } catch (e) { r = `threw ${e.message}`; } if (r !== true) { fail++; console.log(`FAIL ${msg}`, r === false ? '' : r); } };
const eq = (a, b) => { deepStrictEqual(a, b); return true; };

t('fast cadence', () => eq(C.cadenceOf('fast'), {
  load: 'fast', everyS: 900,
  crons: { pulse_rollup: '3-59/15 * * * *', pulse_state: '*/15 * * * *', pulse_ledger_asset: '4-59/15 * * * *', pulse_ledger_source: '4-59/15 * * * *',
    pulse_alert_missing: '8-59/15 * * * *', pulse_alert_source_down: '8-59/15 * * * *', pulse_source_digest: '7 * * * *', pulse_roll_call: null, pulse_seen: '20 6 * * *' },
  tz: 'UTC', runEvery: 960, snapshotJob: 'pulse_state', snapshotMaxAgeS: 1500, snapshotEarliest: '-1h',
  rollup: { earliest: '-40m', maxLagS: 2100, tailS: 2400 }, historyOnTick: true, runsPerDay: 601,
}));
t('fast tz stays UTC with roll call tz', () => C.cadenceOf('fast', { hour: 3, tz: 'Europe/Paris' }).tz === 'UTC');

t('standard frozen', () => eq(C.cadenceOf('standard'), {
  load: 'standard', everyS: 300,
  crons: { pulse_rollup: '3-59/5 * * * *', pulse_state: '*/5 * * * *', pulse_ledger_asset: '2-59/5 * * * *', pulse_ledger_source: '2-59/5 * * * *',
    pulse_alert_missing: '4-59/5 * * * *', pulse_alert_source_down: '4-59/5 * * * *', pulse_source_digest: '7 * * * *', pulse_roll_call: null, pulse_seen: '20 6 * * *' },
  tz: 'UTC', runEvery: 360, snapshotJob: 'pulse_state', snapshotMaxAgeS: 900, snapshotEarliest: '-1h',
  rollup: { earliest: '-20m', maxLagS: 1500, tailS: 1800 }, historyOnTick: true, runsPerDay: 1753,
}));
t('hourly frozen', () => eq(C.cadenceOf('hourly'), {
  load: 'hourly', everyS: 3600,
  crons: { pulse_rollup: '3 * * * *', pulse_state: '5 * * * *', pulse_ledger_asset: '15 * * * *', pulse_ledger_source: '15 * * * *',
    pulse_alert_missing: '25 * * * *', pulse_alert_source_down: '25 * * * *', pulse_source_digest: '15 6 * * *', pulse_roll_call: null, pulse_seen: '20 6 * * *' },
  tz: 'UTC', runEvery: 3660, snapshotJob: 'pulse_state', snapshotMaxAgeS: 4200, snapshotEarliest: '-2h',
  rollup: { earliest: '-130m', maxLagS: 4800, tailS: 5100 }, historyOnTick: true, runsPerDay: 146,
}));
t('daily frozen', () => eq(C.cadenceOf('daily'), {
  load: 'daily', everyS: 86400,
  crons: { pulse_rollup: null, pulse_state: null, pulse_ledger_asset: null, pulse_ledger_source: null, pulse_alert_missing: null,
    pulse_alert_source_down: null, pulse_source_digest: null, pulse_roll_call: '0 6 * * *', pulse_seen: '20 9 * * *' },
  tz: 'UTC', runEvery: 86460, snapshotJob: 'pulse_roll_call', snapshotMaxAgeS: 90000, snapshotEarliest: '-26h',
  rollup: null, historyOnTick: false, runsPerDay: 2,
}));

t('daily at a chosen minute and zone', () => {
  const d = C.cadenceOf('daily', { hour: 7, minute: 30, tz: 'America/New_York' });
  return eq([d.crons.pulse_roll_call, d.tz, d.crons.pulse_state, d.runsPerDay], ['30 7 * * *', 'America/New_York', null, 2]);
});
t('daily without minute keeps :00', () => C.cadenceOf('daily', { hour: 7, tz: 'Europe/Paris' }).crons.pulse_roll_call === '0 7 * * *');
t('hourly digest ignores minute', () => C.cadenceOf('hourly', { hour: 7, minute: 30, tz: 'UTC' }).crons.pulse_source_digest === '15 7 * * *');

t('exports', () => eq([C.LOADS, C.OFFERED_LOADS, C.RECOMMENDED_LOAD, C.EXPERIMENTAL_LOADS],
  [['standard', 'fast', 'hourly', 'sixhourly', 'daily'], ['fast', 'hourly', 'sixhourly', 'daily', 'standard'], 'fast', ['standard']]));
// Spec 081 D1: the refresh period labels.
t('labels', () => eq(C.LOAD_LABEL, { standard: 'Every 5 minutes (experimental)', fast: 'Every 15 minutes', hourly: 'Every hour', sixhourly: 'Every 6 hours', daily: 'Once a day' }));
t('searchesVsRecommended', () => eq(['standard', 'fast'].map((l) => C.searchesVsRecommended(l)), [3, 1]));
t('alertDelayMaxS', () => C.alertDelayMaxS('standard') === 780 && C.alertDelayMaxS('fast') === 1740 && C.alertDelayMaxS('hourly') === 7200 && C.alertDelayMaxS('daily') === 93960);
t('normalizeLoad', () => C.normalizeLoad('fast') === 'fast' && ['standard', undefined, '', 'bogus'].every((v) => C.normalizeLoad(v) === 'standard'));
t('installedLoad fast', () => C.installedLoad([{ id: 'pulse_state', enabled: true, exists: true, cron: '*/15 * * * *' }]) === 'fast');
t('installedLoad daily at :30', () => C.installedLoad([{ id: 'pulse_roll_call', enabled: true, exists: true, cron: '30 7 * * *' }]) === 'daily');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('cadence-fast ok');
