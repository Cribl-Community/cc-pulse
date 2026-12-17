// Spec 046 F2: savedSearches()/alertsPlan on the 'fast' load (every 15 minutes). Run: node scripts/test-alerts-plan-fast.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-apf-'));
const bundle = (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, out));
};
const K = await bundle('src/lib/kql.ts', 'k.mjs');
const C = await bundle('src/lib/cadence.ts', 'c.mjs');
const D = await bundle('src/lib/deploy.ts', 'd.mjs');

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const learning = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
const mk = (load, rollup = 'auto') => ({ dataset: 'pulse_metrics', destination: 'pulse_lake', rollup, notify: { targets: ['a'], email: '' }, learning,
  searchLoad: load, rollCall: { hour: 7, tz: 'Europe/Paris', allClear: false } });

const fast = mk('fast');
const defs = K.savedSearches(fast);
const by = (id, list = defs) => list.find((d) => d.id === id);
const WANT = {
  pulse_state: '*/15 * * * *', pulse_ledger_asset: '4-59/15 * * * *', pulse_ledger_source: '4-59/15 * * * *',
  pulse_alert_missing: '8-59/15 * * * *', pulse_alert_source_down: '8-59/15 * * * *', pulse_rollup: '3-59/15 * * * *', pulse_source_digest: '7 * * * *',
};

// Crons
t('fast: seven searches plus pulse_seen', defs.length === 8 && defs.filter((d) => d.id !== 'pulse_seen').length === 7 && !!by('pulse_seen'));
for (const [id, cron] of Object.entries(WANT)) t(`fast: ${id} cron ${cron}`, by(id)?.cron === cron && by(id)?.enabled === undefined);
t('fast: no pulse_roll_call search', !defs.some((d) => d.id === 'pulse_roll_call'));
t("fast: cadenceOf('fast').tz is UTC (crons are UTC)", C.cadenceOf('fast').tz === 'UTC');
t('fast: everyS is 900', C.cadenceOf('fast').everyS === 900);

// alertsPlan writes those definitions
globalThis.window = { CRIBL_API_URL: 'http://x/api/v1' };
const calls = [];
globalThis.fetch = async (url, init = {}) => {
  calls.push({ u: String(url), method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined });
  return { ok: true, status: 200, text: async () => JSON.stringify({ items: [] }) };
};
const plan = D.alertsPlan(fast, true, undefined, []);
for (const st of plan) if (!['commit', 'deploy'].includes(st.id)) { try { await st.run(); } catch { /* lookups etc. */ } }
const written = calls.filter((c) => /\/search\/saved/.test(c.u) && ['POST', 'PATCH', 'PUT'].includes(c.method) && c.body?.id);
for (const [id, cron] of Object.entries(WANT)) {
  const w = written.find((c) => c.body.id === id);
  t(`alertsPlan fast: writes ${id} with ${cron}`, !!w && w.body.schedule?.cronSchedule === cron);
}
t('alertsPlan fast: never writes pulse_roll_call', !written.some((c) => c.body.id === 'pulse_roll_call'));
t('alertsPlan fast: writes schedules in UTC', written.every((c) => !c.body.schedule?.tz || c.body.schedule.tz === 'UTC'));

// Tail windows from everyS 900
t('fast: pulse_state query uses tail 2400 s (900+1500)', by('pulse_state').query.includes('bin(now() - 2400, 300)'));
t('fast: pulse_state query has no standard 1800 s tail', !by('pulse_state').query.includes('now() - 1800'));
t('fast: pulse_rollup earliest is -40m (2*900+600 s)', by('pulse_rollup').earliest === `-${(2 * 900 + 600) / 60}m`);
t('fast: pulse_rollup query reaches back 2400 s (2*900+600)', by('pulse_rollup').query.includes('bin(now() - 2400, 300)'));

// Digest guard: everyS, not a fixed 300
const dig = by('pulse_source_digest').query;
t('fast: digest has no computed_at >= now() - 300', !dig.includes('computed_at >= now() - 300'));
t('fast: digest guard is computed_at >= now() - 900 (everyS)', dig.includes('where computed_at >= now() - 900'));
const std = K.savedSearches(mk('standard'));
t('standard: digest guard still computed_at >= now() - 300', by('pulse_source_digest', std).query.includes('where computed_at >= now() - 300'));
const hourly = K.savedSearches(mk('hourly'));
t('hourly: digest guard is computed_at >= now() - 1800 (freshS)', by('pulse_source_digest', hourly).query.includes('where computed_at >= now() - 1800'));
t('digestFreshS: standard 300, fast 900, hourly 1800', K.digestFreshS(mk('standard')) === 300 && K.digestFreshS(fast) === 900 && K.digestFreshS(mk('hourly')) === 1800);

// Alert searches read the ledger within freshS
t('fast: alert_missing uses computed_at >= now() - 900 ledger guard', by('pulse_alert_missing').query.includes('computed_at >= now() - 900') && !by('pulse_alert_missing').query.includes('computed_at >= now() - 300'));
t('fast: alert_source_down uses computed_at >= now() - 900 ledger guard', by('pulse_alert_source_down').query.includes('computed_at >= now() - 900') && !by('pulse_alert_source_down').query.includes('computed_at >= now() - 300'));

// Standard unchanged
t('standard: pulse_state tail 1800 s (300+1500)', by('pulse_state', std).query.includes('bin(now() - 1800, 300)'));
t('standard: pulse_rollup earliest -20m', by('pulse_rollup', std).earliest === '-20m');
t('standard: pulse_state cron */5', by('pulse_state', std).cron === '*/5 * * * *');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all passed');
