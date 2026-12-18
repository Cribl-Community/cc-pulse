#!/usr/bin/env node
// Spec 083 D8/D10/R1–R3 (F6): SLOT binning, rollup bucket and dataset per refresh period, and a rollup that is fresh
// enough for rollup_ok and the deploy verdict on Every hour and Every 6 hours.
// Run: node scripts/test-kql-slots.mjs
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-kql-slots-'));
const esbuild = await import('esbuild');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const build = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
};
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/app-ui/cc-pulse', location: { href: 'http://org/', origin: 'http://org' },
  addEventListener() {}, removeEventListener() {}, getCriblUser: async () => ({ id: 'u1', username: 'alice' }) };
const S = await build('src/lib/settings.ts', 'settings');
const K = await build('src/lib/kql.ts', 'kql');
const C = await build('src/lib/cadence.ts', 'cadence');
const R = await build('src/lib/rollup.ts', 'rollup');
const M = await build('src/lib/model.ts', 'model');

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } else console.log(`ok ${msg}`); };
const SL = 'coalesce(hb_period_s, 60)';
const defs = (o) => K.savedSearches(S.normalizeSettings(o));
const searches = (o) => Object.fromEntries(defs(o).filter((d) => d.id !== 'pulse_seen').map((d) => [d.id, d.query.replaceAll(K.RETIRE_KQL + '\n', '')])); // spec 087: the retire block is the only change to main
const DS = S.normalizeSettings({}).dataset;

t('SLOT is exported', K.SLOT === SL);

/* R2: hourly / sixhourly / daily bin on SLOT, never on 60 */
for (const l of ['hourly', 'sixhourly', 'daily']) {
  for (const rollup of ['auto', 'off']) {
    const crons = C.cadenceOf(l).crons;
    const run = defs({ searchLoad: l, rollup }).filter((d) => crons[d.id] != null);
    t(`${l}-${rollup}: scheduled searches exist`, run.length > 0);
    const sixty = run.filter((d) => d.query.includes('bin(_time, 60)')).map((d) => d.id);
    t(`${l}-${rollup}: no scheduled search has bin(_time, 60) (${sixty.join(', ')})`, sixty.length === 0);
    const need = l === 'daily' ? ['pulse_roll_call'] : ['pulse_state', 'pulse_rollup'];
    t(`${l}-${rollup}: ${need.join(', ')} contain SLOT`, need.every((id) => run.find((d) => d.id === id)?.query.includes(SL)));
  }
}

/* R3: rollup bucket and dataset per period; no _5m on hourly / sixhourly */
for (const [l, span, sfx] of [['hourly', 900, '_15m'], ['sixhourly', 3600, '_1h']]) {
  const q = searches({ searchLoad: l, rollup: 'auto' });
  const ru = q.pulse_rollup;
  t(`${l}: pulse_rollup buckets with bin(_time, ${span})`, ru.includes(`bin(_time, ${span})`));
  t(`${l}: pulse_rollup ends export to lake ${DS}${sfx}`, ru.trimEnd().endsWith(`| export to lake ${DS}${sfx}`));
  t(`${l}: pulse_rollup writes no in_gap_* (one slot per bucket)`, !/in_gap_/.test(ru));
  t(`${l}: pulse_rollup counts slots in active_min`, ru.includes('active_min=count()') && ru.includes(`minute = bin(_time, ${SL})`));
  t(`${l}: pulse_state reads dataset="${DS}${sfx}"`, q.pulse_state.includes(`dataset="${DS}${sfx}"`));
  t(`${l}: pulse_state tail cut on ${span}`, q.pulse_state.includes(`, ${span})`) && q.pulse_state.includes(`bucket = bin(_time, ${span})`));
  for (const rollup of ['auto', 'off']) {
    const cls = (alert, waitS) => ({ alert, waitS, quietM: 0, remindH: 0 });
    const all = searches({ searchLoad: l, rollup, notify: { classes: { 1: cls(true, 0), 2: cls(true, 0), 3: cls(true, 432000), 4: cls(true, 0) } } });
    t(`${l}-${rollup}: long-silence reads ${DS}${sfx}`, String(all.pulse_alert_long_silence).startsWith(`dataset="${DS}${sfx}"`));
    const five = Object.entries(all).filter(([, x]) => x.includes(`${DS}_5m`)).map(([id]) => id);
    t(`${l}-${rollup}: no search names ${DS}_5m (${five.join(', ')})`, five.length === 0);
  }
}
{
  const rc = searches({ searchLoad: 'daily', rollup: 'auto' }).pulse_roll_call;
  t('daily: pulse_roll_call names no rollup dataset', rc.length > 0 && !/_(5m|15m|1h)\b/.test(rc));
  t('daily: pulse_roll_call keeps the last-hour volume as events_hour', rc.includes('events_hour'));
  const e = M.toEntity({ worker_group: 'g', input: 'i', asset: 'a', events_hour: 120 }, S.normalizeSettings({}).learning);
  t('toEntity reads events_hour when events_1h is absent', e.events_1h === 120);
}

/* D6: Every 15 minutes with a coarser group bins on SLOT, still on the 5-minute rollup */
{
  const q = searches({ searchLoad: 'fast', rollup: 'auto', accuracy: { prod: 900 } });
  t('fast + coarser group: pulse_state contains SLOT', q.pulse_state.includes(SL));
  t('fast + coarser group: pulse_rollup contains SLOT', q.pulse_rollup.includes(SL));
  t('fast + coarser group: pulse_rollup still exports _5m', q.pulse_rollup.trimEnd().endsWith(`export to lake ${DS}_5m`));
  const same = searches({ searchLoad: 'fast', rollup: 'auto', accuracy: { prod: 60 } });
  const base = searches({ searchLoad: 'fast', rollup: 'auto' });
  t('fast + an accuracy equal to the period: unchanged', JSON.stringify(same) === JSON.stringify(base));
}

/* R1: Every 5 / 15 minutes byte-identical to main */
{
  // The ratchet fixture is a per-spec snapshot of main, kept out of the public tree: skip there.
  const FROZEN = join(root, 'specs/083-accuracy-per-refresh-period/fixtures/searches-main.json');
  if (!existsSync(FROZEN)) console.log('skip R1 ratchet (spec 083 fixture, not in the public tree)');
  const fx = existsSync(FROZEN) ? JSON.parse(readFileSync(FROZEN, 'utf8')) : { searches: {}, combos: {} };
  for (const [name, want] of Object.entries(fx.searches)) {
    const got = searches(fx.combos[name]);
    const ids = [...new Set([...Object.keys(want), ...Object.keys(got)])];
    // Spec 084 D16: the ledgers read _seen (scripts/test-ledger-seen.mjs).
    const diff = ids.filter((id) => !/^pulse_ledger_(asset|source)$/.test(id) && got[id] !== want[id]?.replace(/ left the [\d.]+ h window; Pulse/g, ' forgotten after 30 days; Pulse'));
    t(`R1 ${name}: byte-identical to main (${diff.join(', ')})`, diff.length === 0);
  }
}

/* Freshness: the newest bucket a run writes stays within the lag limit (rollup_ok and the deploy verdict). */
{
  // The upper bound in the query: `bucket < bin(now(), span)` (every closed bucket).
  const newestWritten = (runS, span) => Math.floor(runS / span) * span - span;
  const H = 3600, day0 = 1797400800; // a whole hour (UTC)
  for (const [l, span] of [['hourly', 900], ['sixhourly', 3600]]) {
    const q = searches({ searchLoad: l, rollup: 'auto' });
    const lim = R.rollupMaxLagS(l);
    t(`${l}: pulse_rollup writes every closed bucket (bucket < bin(now(), ${span}))`, q.pulse_rollup.includes(`bucket < bin(now(), ${span})`));
    t(`${l}: rollup_ok uses rollupMaxLagS (${lim})`, q.pulse_state.includes(`now() - newest_bucket <= ${lim}`));
    // The rollup runs at :03 every hour; pulse_state at :05 (Every 6 hours at 0,6,12,18).
    const atState = day0 + 12 * H + 300 - newestWritten(day0 + 12 * H + 180, span);
    t(`${l}: newest bucket at pulse_state time (${atState} s) <= ${lim}`, atState <= lim);
    // Worst case for the deploy check: just before the next rollup run.
    const worst = day0 + 13 * H + 179 - newestWritten(day0 + 12 * H + 180, span);
    t(`${l}: newest bucket just before the next rollup run (${worst} s) <= ${lim}`, worst <= lim);
  }
  t('sixhourly: lag limit is hourly + 1 h', R.rollupMaxLagS('sixhourly') === C.cadenceOf('sixhourly').rollup.maxLagS + 3600);
  t('standard / hourly / daily lag limits unchanged', R.rollupMaxLagS('standard') === 1500 && R.rollupMaxLagS('hourly') === 4800 && R.rollupMaxLagS('daily') === 1500);
  const saved = { query: searches({ searchLoad: 'sixhourly', rollup: 'auto' }).pulse_rollup.replace(/^/, `dataset="${DS}" `), schedule: { enabled: true } };
  const now = day0 + 13 * H + 120;
  const v = R.rollupVerdict({ saved, dataset: DS, newestBucket: day0 + 11 * H, oldestBucket: day0 - 86400, nowS: now, lookbackS: 86400, maxLagS: R.rollupMaxLagS('sixhourly'), load: 'sixhourly' });
  t(`sixhourly: verdict at 13:02 with the 11:00 bucket is use (${JSON.stringify(v)})`, v.use === true);
}

/* History readers follow the period's rollup. */
{
  const s = S.normalizeSettings({ searchLoad: 'hourly', rollup: 'auto' });
  const now = 1797400800;
  const w = { earliestS: now - 86400, latestS: now, nowS: now };
  const a = K.activityParts(s, 1800, undefined, w);
  t('hourly activityParts reads _15m', a.mode !== 'raw' && a.rollup.includes(`dataset="${DS}_15m"`));
  t('hourly activityParts: a 600 s span (not whole buckets) reads raw', K.activityParts(s, 600, undefined, w).mode === 'raw');
  const f = K.fleetParts(s, 900, w);
  t('hourly fleetParts reads _15m', f.mode !== 'raw' && f.rollup.includes(`dataset="${DS}_15m"`));
  const g = K.gapsParts(s, undefined, w);
  t('hourly gapsParts reads _15m, steps by 900, gap at 2 × period', g.mode !== 'raw' && g.rollup.includes(`dataset="${DS}_15m"`) && g.rollup.includes('split("0,900", ",")') && g.rollup.includes('fm - pl > 1800'));
  t('hourly gapsParts tail bins on SLOT', !g.raw || (g.raw.includes(SL) && !g.raw.includes('bin(_time, 60)')));
  const e = K.gapsCutEdges(s);
  t('hourly gapsCutEdges reads _15m and bins on SLOT', e.rollup.includes(`dataset="${DS}_15m"`) && e.raw.includes(`bin(_time, ${SL})`));
  const six = S.normalizeSettings({ searchLoad: 'sixhourly', rollup: 'auto' });
  t('sixhourly gapsParts reads _1h', K.gapsParts(six, undefined, w).rollup?.includes(`dataset="${DS}_1h"`));
  const std = S.normalizeSettings({ searchLoad: 'standard', rollup: 'auto' });
  const sg = K.gapsParts(std, undefined, w);
  t('standard gapsParts unchanged (_5m, 0,300, > 120)', sg.rollup.includes(`dataset="${DS}_5m"`) && sg.rollup.includes('split("0,300", ",")') && sg.rollup.includes('fm - pl > 120'));
  t('standard gapsQuery still bins on 60', K.gapsQuery(std).includes('bin(_time, 60)'));
}

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all passed');
