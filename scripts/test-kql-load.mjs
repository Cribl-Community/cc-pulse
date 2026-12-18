// Spec 033 T3 (feature F3): kql.ts takes its crons and windows from cadence.ts.
//   node scripts/test-kql-load.mjs          checks
//   node scripts/test-kql-load.mjs --print  prints the Standard hashes (how STANDARD below was pinned, before F3)
// With searchLoad 'standard' every query text must be byte-identical to the output before F3: STANDARD holds the
// sha256 of each output, computed from the pre-F3 kql.ts; re-pinned 2026-11-26 for spike 048 (maxif/sumif → extend + max/sum).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-kql-load-'));
const bundle = async (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, out));
};
const K0 = await bundle('src/lib/kql.ts', 'k.mjs');
// pulse_seen (spec 084 D11b) is covered by test-seen-query.mjs; these pins are about the original seven searches.
const K = { ...K0, savedSearches: (s) => K0.savedSearches(s).filter((d) => d.id !== 'pulse_seen') };
const C = await bundle('src/lib/cadence.ts', 'c.mjs');
const R = await bundle('src/lib/rollup.ts', 'r.mjs');

const L = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
const base = { dataset: 'pulse_metrics_pq', destination: 'pulse_lake_pq', routeFilter: "!__inputId.startsWith('cribl:')", learning: L,
  notify: { targets: ['slack_noc'], email: 'ops@acme.io', routes: [], remindH: 0, recovery: true }, refresh: '5m', rollup: 'auto',
  searchLoad: 'standard', rollCall: { hour: 7, tz: 'Europe/Paris', allClear: false } };
const variants = {
  auto: base,
  off: { ...base, rollup: 'off' },
  remind: { ...base, notify: { ...base.notify, remindH: 4 }, learning: { ...L, GRACE_S: 120 } },
  legacy: (() => { const { rollup: _r, searchLoad: _l, rollCall: _c, ...rest } = base; return rest; })(), // a pre-026 caller
};
const NOW = 1_763_700_000;
const windows = {
  day: { earliestS: NOW - 86400, latestS: NOW, nowS: NOW },
  old: { earliestS: NOW - 86400, latestS: NOW - 7200, nowS: NOW },
  hour: { earliestS: NOW - 3600, latestS: NOW, nowS: NOW },
  short: { earliestS: NOW - 86400, latestS: NOW, nowS: NOW, rollupFromS: NOW - 3600 },
};

/** Every query text kql.ts builds, by name, for one settings object. */
function outputs(s) {
  const o = {};
  const ss = K.savedSearches(s);
  o.savedSearches = JSON.stringify(ss);
  for (const d of ss) o[`query:${d.id}`] = d.query;
  o.alertMissing = ss.find((d) => d.id === 'pulse_alert_missing').query;
  o.body = K.body(s);
  o.entityQuery = K.entityQuery(s);
  o.sourceQuery = K.sourceQuery(s);
  o.rollupQuery = K.rollupQuery(s);
  o.rollupBackfill = K.rollupQuery(s, 7 * 86400);
  o.ledgerAsset = K.ledgerQuery(s, 'asset');
  o.ledgerSource = K.ledgerQuery(s, 'source');
  o.activityQuery = K.activityQuery(s, 1800, 'g1');
  o.fleetQuery = K.fleetQuery(s);
  o.gapsQuery = K.gapsQuery(s, 'g1');
  o.gapsCutEdges = JSON.stringify(K.gapsCutEdges(s, 'g1'));
  for (const [wn, w] of Object.entries(windows)) {
    o[`activityParts:${wn}`] = JSON.stringify(K.activityParts(s, 1800, 'g1', w));
    o[`activityParts60:${wn}`] = JSON.stringify(K.activityParts(s, 60, undefined, w));
    o[`fleetParts:${wn}`] = JSON.stringify(K.fleetParts(s, 300, w));
    o[`gapsParts:${wn}`] = JSON.stringify(K.gapsParts(s, 'g1', w));
    o[`rollupApplies:${wn}`] = String(K.rollupApplies(s, 1800, w));
  }
  o.historyCutS = String(K.historyCutS(NOW, 1800));
  return o;
}
const sha = (x) => createHash('sha256').update(x).digest('hex').slice(0, 20);
// Spec 079 D3: kql.ts CRIT_KQL replaced the old "unclassified is P3" expression and nothing else. The pins below
// predate it, so each text is hashed with CRIT_KQL put back to the old expression: any other change still fails.
const OLD_CRIT = 'iff(isempty(tostring(criticality)), "3", tostring(criticality))';
// Spec 084 D16: the expired wording changed; put the old one back (24 h window) before hashing.
const unD16 = (v) => v.replaceAll(' forgotten after 30 days; Pulse', ' left the 24 h window; Pulse');
// Spec 087 F1: the two retire blocks are the only change; take them out (plain and JSON-escaped) before hashing.
const unR = (v) => [K.RETIRE_KQL, K.SEEN_RETIRE_KQL].reduce((a, b) => (typeof b === 'string' ? a.replaceAll(b + '\n', '').replaceAll(JSON.stringify(b).slice(1, -1) + '\\n', '') : a), v);
const unD3 = (v0) => { const v = unR(v0); return (typeof K.CRIT_KQL === 'string' ? unD16(v).replaceAll(K.CRIT_KQL, OLD_CRIT).replaceAll(JSON.stringify(K.CRIT_KQL).slice(1, -1), JSON.stringify(OLD_CRIT).slice(1, -1)) : v); };
const hashes = () => Object.fromEntries(Object.entries(variants).map(([vn, s]) =>
  [vn, Object.fromEntries(Object.entries(outputs(s)).map(([k, v]) => [k, sha(unD3(v))]))]));

if (process.argv.includes('--print')) { console.log(JSON.stringify(hashes(), null, 2)); process.exit(0); }

// Spec 055 re-pinned the alert searches, the digest and the savedSearches lists holding them (next() padding: n rows, not one).
// Pinned from the pre-F3 kql.ts (commit 5d0860d) with --print. Spec 043 §6 re-pinned the alert searches (and the
// savedSearches lists holding them): alertFeed's ledger read gained `| where computed_at >= now() - 300`.
// Spec 052 re-pinned pulse_rollup / rollupQuery / rollupBackfill (no sort, no prev) and the savedSearches lists holding it.
// Spec 053 re-pinned gapsQuery / gapsParts (gap edges, no sort / prev; raw texts carry their window bounds, so the
// four windows now differ in off / legacy too); saved-search text remains unchanged.
// Spec 070 re-pinned after LABEL_KQL and pulse_names in body(); pulse_rollup, rollupQuery, rollupBackfill, pulse_ledger_asset and ledgerAsset unchanged.
// Spec 070 review: pulse_alert_missing labels a long display as 40 characters + an ellipsis + the received name.
const STANDARD = {
  auto: {
    savedSearches: 'c9d886d73cf4fad44916', 'query:pulse_rollup': 'cda960ef9c1dd568d9b1', 'query:pulse_state': '83d253cf03ee66dfea63',
    'query:pulse_ledger_asset': '22d1cfec0f3a703f6d80', 'query:pulse_ledger_source': 'ecb6736c7b62a9d10045', 'query:pulse_alert_missing': '436b6804b4a9529bd0e5',
    'query:pulse_alert_source_down': 'cdfebbe6e32bd0427799', 'query:pulse_source_digest': 'c7b0f8d2900dafa48700', alertMissing: '436b6804b4a9529bd0e5',
    body: '4e06aa37d26c740d62c8', entityQuery: '72bac15774ed1b5882c6', sourceQuery: '4c77308d10c47e7f1692', rollupQuery: 'cda960ef9c1dd568d9b1',
    rollupBackfill: '41cb8c4dc83a7aaf3e3f', ledgerAsset: '22d1cfec0f3a703f6d80', ledgerSource: 'ecb6736c7b62a9d10045', activityQuery: '914362c0afc9efe0b7ba',
    fleetQuery: 'c349cfa1604751c1e97a', gapsQuery: 'f458cdebcf4b253abfaf', gapsCutEdges: '9d9f4a0c9611c64ba50a',
    'activityParts:day': '4d2daa6f2fb759d8b9e4', 'activityParts60:day': '6d625dc1561baa435a38', 'fleetParts:day': '7bb3f84e516b5bb59446', 'gapsParts:day': 'e81b38b722012686b1f7', 'rollupApplies:day': 'b5bea41b6c623f7c09f1',
    'activityParts:old': '3ba1b7ebb3076db8d512', 'activityParts60:old': '6d625dc1561baa435a38', 'fleetParts:old': 'd9c8083fb39eccaa961a', 'gapsParts:old': '3e20e68a87fc37d6118c', 'rollupApplies:old': 'b5bea41b6c623f7c09f1',
    'activityParts:hour': '6135675a2324263b8375', 'activityParts60:hour': '6d625dc1561baa435a38', 'fleetParts:hour': 'fef4c8304337d15c2d7b', 'gapsParts:hour': '098e32f13732328b6530', 'rollupApplies:hour': 'fcbcf165908dd18a9e49',
    'activityParts:short': '6135675a2324263b8375', 'activityParts60:short': '6d625dc1561baa435a38', 'fleetParts:short': 'fef4c8304337d15c2d7b', 'gapsParts:short': '255cdea263df15243051', 'rollupApplies:short': 'fcbcf165908dd18a9e49',
    historyCutS: 'e13a7d74d8e66c718643',
  },
  off: {
    savedSearches: 'b3af92302ff4e418d9c9', 'query:pulse_rollup': 'cda960ef9c1dd568d9b1', 'query:pulse_state': '3474d308017546a53ebf',
    'query:pulse_ledger_asset': '2bc8208551a4af24b625', 'query:pulse_ledger_source': 'f093a7589395fb6dbac8', 'query:pulse_alert_missing': '436b6804b4a9529bd0e5',
    'query:pulse_alert_source_down': 'cdfebbe6e32bd0427799', 'query:pulse_source_digest': '8a79f04d613bfb9ddd9f', alertMissing: '436b6804b4a9529bd0e5',
    body: '2ba50723440000b8d940', entityQuery: '059fdd702725e755b6e9', sourceQuery: 'cc02de6dcb827a6c74cb', rollupQuery: 'cda960ef9c1dd568d9b1',
    rollupBackfill: '41cb8c4dc83a7aaf3e3f', ledgerAsset: '2bc8208551a4af24b625', ledgerSource: 'f093a7589395fb6dbac8', activityQuery: '914362c0afc9efe0b7ba',
    fleetQuery: 'c349cfa1604751c1e97a', gapsQuery: 'f458cdebcf4b253abfaf', gapsCutEdges: '9d9f4a0c9611c64ba50a',
    'activityParts:day': '6135675a2324263b8375', 'activityParts60:day': '6d625dc1561baa435a38', 'fleetParts:day': 'fef4c8304337d15c2d7b', 'gapsParts:day': '255cdea263df15243051', 'rollupApplies:day': 'fcbcf165908dd18a9e49',
    'activityParts:old': '6135675a2324263b8375', 'activityParts60:old': '6d625dc1561baa435a38', 'fleetParts:old': 'fef4c8304337d15c2d7b', 'gapsParts:old': 'd9179a41e2a4d6407e56', 'rollupApplies:old': 'fcbcf165908dd18a9e49',
    'activityParts:hour': '6135675a2324263b8375', 'activityParts60:hour': '6d625dc1561baa435a38', 'fleetParts:hour': 'fef4c8304337d15c2d7b', 'gapsParts:hour': '098e32f13732328b6530', 'rollupApplies:hour': 'fcbcf165908dd18a9e49',
    'activityParts:short': '6135675a2324263b8375', 'activityParts60:short': '6d625dc1561baa435a38', 'fleetParts:short': 'fef4c8304337d15c2d7b', 'gapsParts:short': '255cdea263df15243051', 'rollupApplies:short': 'fcbcf165908dd18a9e49',
    historyCutS: 'e13a7d74d8e66c718643',
  },
  remind: {
    savedSearches: '14d8aedddca84fb9aaac', 'query:pulse_rollup': 'cda960ef9c1dd568d9b1', 'query:pulse_state': '4028685c1ead5d97ea44',
    'query:pulse_ledger_asset': '32c2838eacdd59fdbcd3', 'query:pulse_ledger_source': '235a86a0313ba836d3a0', 'query:pulse_alert_missing': '436b6804b4a9529bd0e5',
    'query:pulse_alert_source_down': 'cdfebbe6e32bd0427799', 'query:pulse_source_digest': 'c7b0f8d2900dafa48700', alertMissing: '436b6804b4a9529bd0e5',
    body: '1e38c9345a781d838a72', entityQuery: '36e2073920cd6fea9b48', sourceQuery: '7ef8eb60ec889a20dd8f', rollupQuery: 'cda960ef9c1dd568d9b1',
    rollupBackfill: '41cb8c4dc83a7aaf3e3f', ledgerAsset: '32c2838eacdd59fdbcd3', ledgerSource: '235a86a0313ba836d3a0', activityQuery: '914362c0afc9efe0b7ba',
    fleetQuery: 'c349cfa1604751c1e97a', gapsQuery: 'f458cdebcf4b253abfaf', gapsCutEdges: '9d9f4a0c9611c64ba50a',
    'activityParts:day': '4d2daa6f2fb759d8b9e4', 'activityParts60:day': '6d625dc1561baa435a38', 'fleetParts:day': '7bb3f84e516b5bb59446', 'gapsParts:day': 'e81b38b722012686b1f7', 'rollupApplies:day': 'b5bea41b6c623f7c09f1',
    'activityParts:old': '3ba1b7ebb3076db8d512', 'activityParts60:old': '6d625dc1561baa435a38', 'fleetParts:old': 'd9c8083fb39eccaa961a', 'gapsParts:old': '3e20e68a87fc37d6118c', 'rollupApplies:old': 'b5bea41b6c623f7c09f1',
    'activityParts:hour': '6135675a2324263b8375', 'activityParts60:hour': '6d625dc1561baa435a38', 'fleetParts:hour': 'fef4c8304337d15c2d7b', 'gapsParts:hour': '098e32f13732328b6530', 'rollupApplies:hour': 'fcbcf165908dd18a9e49',
    'activityParts:short': '6135675a2324263b8375', 'activityParts60:short': '6d625dc1561baa435a38', 'fleetParts:short': 'fef4c8304337d15c2d7b', 'gapsParts:short': '255cdea263df15243051', 'rollupApplies:short': 'fcbcf165908dd18a9e49',
    historyCutS: 'e13a7d74d8e66c718643',
  },
  legacy: {
    savedSearches: 'b3af92302ff4e418d9c9', 'query:pulse_rollup': 'cda960ef9c1dd568d9b1', 'query:pulse_state': '3474d308017546a53ebf',
    'query:pulse_ledger_asset': '2bc8208551a4af24b625', 'query:pulse_ledger_source': 'f093a7589395fb6dbac8', 'query:pulse_alert_missing': '436b6804b4a9529bd0e5',
    'query:pulse_alert_source_down': 'cdfebbe6e32bd0427799', 'query:pulse_source_digest': '8a79f04d613bfb9ddd9f', alertMissing: '436b6804b4a9529bd0e5',
    body: '2ba50723440000b8d940', entityQuery: '059fdd702725e755b6e9', sourceQuery: 'cc02de6dcb827a6c74cb', rollupQuery: 'cda960ef9c1dd568d9b1',
    rollupBackfill: '41cb8c4dc83a7aaf3e3f', ledgerAsset: '2bc8208551a4af24b625', ledgerSource: 'f093a7589395fb6dbac8', activityQuery: '914362c0afc9efe0b7ba',
    fleetQuery: 'c349cfa1604751c1e97a', gapsQuery: 'f458cdebcf4b253abfaf', gapsCutEdges: '9d9f4a0c9611c64ba50a',
    'activityParts:day': '6135675a2324263b8375', 'activityParts60:day': '6d625dc1561baa435a38', 'fleetParts:day': 'fef4c8304337d15c2d7b', 'gapsParts:day': '255cdea263df15243051', 'rollupApplies:day': 'fcbcf165908dd18a9e49',
    'activityParts:old': '6135675a2324263b8375', 'activityParts60:old': '6d625dc1561baa435a38', 'fleetParts:old': 'fef4c8304337d15c2d7b', 'gapsParts:old': 'd9179a41e2a4d6407e56', 'rollupApplies:old': 'fcbcf165908dd18a9e49',
    'activityParts:hour': '6135675a2324263b8375', 'activityParts60:hour': '6d625dc1561baa435a38', 'fleetParts:hour': 'fef4c8304337d15c2d7b', 'gapsParts:hour': '098e32f13732328b6530', 'rollupApplies:hour': 'fcbcf165908dd18a9e49',
    'activityParts:short': '6135675a2324263b8375', 'activityParts60:short': '6d625dc1561baa435a38', 'fleetParts:short': 'fef4c8304337d15c2d7b', 'gapsParts:short': '255cdea263df15243051', 'rollupApplies:short': 'fcbcf165908dd18a9e49',
    historyCutS: 'e13a7d74d8e66c718643',
  },
};

let fail = 0;
const t = (msg, fn) => { let r; try { r = fn(); } catch (e) { r = `threw ${e.message}`; } if (r !== true) { fail++; console.log(`FAIL ${msg}`, r === false ? '' : r); } };

/* 1 · Standard is byte-identical */
const got = hashes();
for (const [vn, want] of Object.entries(STANDARD))
  for (const [k, h] of Object.entries(want)) t(`standard ${vn}: ${k} unchanged`, () => got[vn]?.[k] === h || `${got[vn]?.[k]} != ${h}`);
t('the pin covers every output', () => Object.keys(STANDARD).length === Object.keys(variants).length
  && Object.keys(variants).every((vn) => Object.keys(STANDARD[vn]).length === Object.keys(got[vn]).length));

/* 2 · Hourly */
const hourly = { ...base, searchLoad: 'hourly' };
const hs = K.savedSearches(hourly);
const hc = C.cadenceOf('hourly', base.rollCall).crons;
t('hourly: the same seven searches', () => JSON.stringify(hs.map((d) => d.id)) === JSON.stringify(K.savedSearches(base).map((d) => d.id)));
t('hourly: crons from cadenceOf', () => hs.every((d) => d.cron === hc[d.id] && d.enabled !== false));
t('hourly: the Hourly crons', () => JSON.stringify(Object.fromEntries(hs.map((d) => [d.id, d.cron]))) === JSON.stringify({
  pulse_rollup: '3 * * * *', pulse_state: '5 * * * *', pulse_ledger_asset: '15 * * * *', pulse_ledger_source: '15 * * * *',
  pulse_alert_missing: '25 * * * *', pulse_alert_source_down: '25 * * * *', pulse_source_digest: '15 7 * * *' }));
const hr = hs.find((d) => d.id === 'pulse_rollup');
t("hourly: the rollup search's earliest is -130m", () => hr.earliest === '-130m');
// Spec 083 D10: Every hour's rollup buckets on 900 s (rollupSpanOf('hourly')).
t('hourly: the rollup query writes the -130m window', () => hr.query.includes('bin(now() - 7800, 900) + 900') && !hr.query.includes('now() - 1200'));
t('hourly: the backfill still takes its own range', () => K.rollupQuery(hourly, 86400).includes('bin(now() - 86400, 900) + 900'));
const hb = K.body(hourly);
t('hourly: newly_missing window is runEvery 3660', () => /silent_s <= tolerance_s \+ 0 \+ 3660$/.test(hb));
t('hourly: the tail cut is 5100 s', () => hb.includes('bin(now() - 5100, 900)') &&!hb.includes('now() - 1800,'));
const hst = hs.find((d) => d.id === 'pulse_state').query;
t('hourly: rollup_ok against maxLagS 4800', () => hst.includes('now() - newest_bucket <= 4800'));
t('hourly: history cut follows the tail', () => K.historyCutS(NOW, 1800, hourly) === Math.floor((NOW - 5100) / 1800) * 1800
  && JSON.stringify(K.activityParts(hourly, 1800, 'g1', windows.day)).includes('bin(now() - 5100, 1800)'));

/* 3 · Daily */
const daily = { ...base, searchLoad: 'daily' };
const ds = K.savedSearches(daily);
const ds7 = ds.filter((d) => d.id !== 'pulse_roll_call');
t('daily: none of the seven is dropped', () => JSON.stringify(ds7.map((d) => d.id)) === JSON.stringify(K.savedSearches(base).map((d) => d.id)) && ds7.length === 7);
t('daily: all seven are enabled false', () => ds7.every((d) => d.enabled === false));
t('daily: pulse_roll_call is the eighth, enabled (F4)', () => ds.length === 8 && ds.filter((d) => d.id === 'pulse_roll_call' && d.enabled !== false).length === 1);
t('daily: each keeps a cron (the Standard one, as a placeholder)', () => ds7.every((d, i) => d.cron === K.savedSearches(base)[i].cron));
t('daily: the readers treat the rollup as off', () => !K.body(daily).includes('pulse_metrics_pq_5m') && !K.rollupOn(daily)
  && !ds.find((d) => d.id === 'pulse_ledger_asset').query.includes('rollup_ok') && !ds.find((d) => d.id === 'pulse_state').query.includes('rollup_ok')
  && K.body(daily).startsWith(K.body({ ...base, rollup: 'off' }).split('\n')[0]));
t('daily: no history reads the rollup', () => K.activityParts(daily, 1800, 'g1', windows.day).mode === 'raw');
t('standard: no enabled:false anywhere', () => K.savedSearches(base).every((d) => d.enabled !== false));

/* 4 · code */
const src = readFileSync(join(root, 'src/lib/kql.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
t('kql.ts imports cadenceOf from ./cadence', () => /import\s*\{[^}]*\bcadenceOf\b[^}]*\}\s*from\s*'\.\/cadence'/.test(src));
t("kql.ts has no '/5' cron literal", () => !/'[^'\n]*\/5 \* \* \* \*'/.test(src) && !/cron:\s*'/.test(src));
t('kql.ts has no RUN_EVERY = 360 literal', () => !/RUN_EVERY\s*=\s*\d/.test(src) && !/\b360\b/.test(src));
t('kql.ts readers use effectiveRollup', () => /effectiveRollup\(s\)/.test(src));

/* 5 · constants */
t('kql.ts exports ROLLUP_SPAN, TAIL_S, ROLLUP_MAX_LAG_S at the Standard values', () => K.ROLLUP_SPAN === 300 && K.TAIL_S === 1800 && K.ROLLUP_MAX_LAG_S === 1500);
t('rollup.ts keeps them too', () => R.ROLLUP_SPAN === 300 && R.TAIL_S === 1800 && R.ROLLUP_MAX_LAG_S === 1500);

/* 6 · rollup.ts: cadence-aware verdict */
const saved = { query: K.rollupQuery(base), schedule: { enabled: true } };
const v = (newestAgo, maxLagS) => R.rollupVerdict({ saved, dataset: base.dataset, newestBucket: NOW - newestAgo, oldestBucket: NOW - 2 * 86400, nowS: NOW, lookbackS: 86400, maxLagS });
t('rollupVerdict: Standard default max lag 1500', () => v(1400).use === true && v(1600).reason === 'behind');
t('rollupVerdict: maxLagS from the Hourly cadence', () => v(4000, C.cadenceOf('hourly').rollup.maxLagS).use === true && v(5000, 4800).reason === 'behind');
t('rollupMaxLagS(load)', () => R.rollupMaxLagS('standard') === 1500 && R.rollupMaxLagS('hourly') === 4800 && R.rollupMaxLagS('daily') === 1500);
t('rollupTailS(load)', () => R.rollupTailS('standard') === 1800 && R.rollupTailS('hourly') === 5100);

/* 7 · rollCallQuery computes today once (F3); spec 084 D11: the known senders join today's scan in one body */
{
  const rq = K.rollCallQuery(daily);
  const raw = { ...daily, rollup: 'off', searchLoad: 'daily' };
  // Spec 083 R3: the roll call names its last-hour columns events_hour / value_hour (no `_1h` name).
  const h = K.body(raw).split('\n| extend mw_sc')[0].replace(/\bevents_1h\b/g, 'events_hour').replace(/\bvalue_1h\b/g, 'value_hour');
  t('rollCallQuery: the raw head appears once, first', () => rq.startsWith(h) && rq.split(h).length === 2);
  t('rollCallQuery: one body (one maintenance lookup, one overrides lookup)', () => (rq.match(/lookup pulse_maintenance/g) ?? []).length === 1
    && (rq.match(/lookup pulse_overrides/g) ?? []).length === 1);
  t('rollCallQuery: reads no $vt_results, no leftanti', () => !rq.includes('$vt_results') && !rq.includes('join kind=leftanti'));
  t('rollCallQuery: n_missing totals after the states', () => rq.indexOf('n_missing = sum(is_miss)') > rq.indexOf('"not_seen")'));
}

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('kql-load ok');
