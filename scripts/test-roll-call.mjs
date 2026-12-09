// Spec 033 §4: rollCallQuery and the pulse_roll_call saved search.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rollcall-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/kql.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'k.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const K = await import(join(tmp, 'k.mjs'));

let fail = 0;
const t = (msg, fn) => { let r; try { r = fn(); } catch (e) { r = `threw ${e.message}`; } if (r !== true) { fail++; console.log(`FAIL ${msg}`, r === false ? '' : r); } };
const base = (searchLoad, extra = {}) => ({ dataset: 'd', learning: { LOOKBACK: '-24h', GRACE_S: 0, MIN_GAP: 60, K: 4, MAX_GAP: 3600, LEARN_MIN: 30, FUTURE_S: 60, LAG_MAX: 600, VOL_MIN: 0.3 },
  notify: {}, rollup: 'auto', searchLoad, rollCall: { hour: 6, tz: 'UTC', allClear: false }, ...extra });

for (const l of ['standard', 'hourly']) t(`no roll call in ${l}`, () => !K.savedSearches(base(l)).some((d) => d.id === 'pulse_roll_call'));
t('daily has roll call', () => {
  const d = K.savedSearches(base('daily')).find((x) => x.id === 'pulse_roll_call');
  return !!d && d.cron === '0 6 * * *' && d.enabled !== false && d.notify === true && d.earliest === '-25h' && d.query === K.rollCallQuery(base('daily'));
});
t('earliest honours a longer LOOKBACK', () => K.rollCallEarliest(base('daily', { learning: { ...base('daily').learning, LOOKBACK: '-7d' } })) === '-7d');

// Spec 045 F6: wording changed, ids and the asset join did not (D1).
t('saved-search ids unchanged', () => JSON.stringify(K.savedSearches(base('daily')).map((d) => d.id).sort())
  === JSON.stringify(['pulse_alert_missing', 'pulse_alert_source_down', 'pulse_ledger_asset', 'pulse_ledger_source', 'pulse_rollup', 'pulse_roll_call', 'pulse_source_digest', 'pulse_state'].sort()));
t('kql.ts still joins pulse_assets on asset and reads asset_src', () => {
  const src = readFileSync(join(root, 'src/lib/kql.ts'), 'utf8');
  return src.includes('| lookup pulse_assets.csv on asset') && src.includes('asset_src');
});
t('alert messages say senders', () => {
  const j = JSON.stringify(K.savedSearches(base('daily')));
  return j.includes('senders reporting') && j.includes('senders at once') && !/ assets (reporting|at once)|an asset stopped/.test(j);
});

const q = K.rollCallQuery(base('daily'));
t('reads $vt_results', () => q.includes('dataset="$vt_results" | where jobName == "pulse_roll_call"'));
t('forget rule', () => K.ROLL_CALL_FORGET_D === 30 && q.includes(String(30 * 86400)));
// R5: the carry-forward branch (the union) takes only the previous run's missing rows, and re-checks every maintenance window.
const carry = (() => { const i = q.indexOf('| union ('); return i < 0 ? '' : q.slice(i, q.indexOf('| extend is_exp', i)); })();
const carryLines = carry.split('\n').map((x) => x.trim());
const prevFilter = carryLines.findIndex((x) => x.startsWith('| where') && x.includes('raw_state == "missing"'));
// F3: the anti-join is gone; the dedupe is eventstats only_carried + a where after the carried branch (carried rows come first).
const antiJoin = carryLines.findIndex((x) => x.startsWith('| eventstats only_carried'));
t('carry-forward branch found', () => carry.includes('jobName == "pulse_roll_call"') && antiJoin > 0 || carry);
t('carry-forward keeps only rows the previous run saw as missing (never learning / ok / late / delayed)', () =>
  prevFilter > 0 && prevFilter < antiJoin && /state in \("missing", "maintenance"\)/.test(carryLines[prevFilter]) || carryLines.slice(0, 4).join(' / '));
t('carry-forward drops previous muted / acked rows', () => !/state in \([^)]*"(muted|acked|learning|ok|late|delayed)"/.test(carryLines[prevFilter] ?? ''));
t('carry-forward re-checks the fleet, group and source maintenance windows', () =>
  carry.includes('mw_key = case(mw_sc == "3", strcat("i:", worker_group, "|", input), mw_sc == "2", strcat("g:", worker_group), "*")')
  && (carry.match(/lookup pulse_maintenance/g) ?? []).length === 1 && !/mw_(all|grp|src)/.test(carry) && !carry.includes('lookup pulse_names') || carry);
t('carry-forward fold ranks source 3 > group 2 > fleet 1', () => {
  const f = carry.slice(carry.indexOf('| extend mw_sc'));
  return /mw_sc == "3", strcat\("i:"/.test(f) && /mw_sc == "2", strcat\("g:"/.test(f) && /, "\*"\)/.test(f) && f.includes('mw_best = max(mw_tag)') && f.includes('substring(mw_best, 1)');
});
// R1: take_any(*) returns a boolean on the org and take_any(col) was never probed; the carried fold uses one max(col)
// per carried column, the aggregate T0-2 proved on numbers and strings.
const foldStart = carry.indexOf('| summarize mw_best');
const foldEnd = foldStart < 0 ? -1 : carry.indexOf('by worker_group, input, asset', foldStart);
const carriedAggs = foldStart >= 0 && foldEnd > foldStart ? carry.slice(foldStart, foldEnd) : '';
t('carry-forward fold summarize found', () => foldStart >= 0 && foldEnd > foldStart && carriedAggs.length > 0);
t('carry-forward fold lists 19 carried columns', () => Array.isArray(K.CARRIED_FOLD_COLS) && K.CARRIED_FOLD_COLS.length === 19
  && new Set(K.CARRIED_FOLD_COLS).size === 19);
t('carry-forward fold: one max(col) per carried column', () => carriedAggs.length > 0
  && K.CARRIED_FOLD_COLS.every((c) => carriedAggs.split(`${c}=max(${c})`).length === 2));
t('carry-forward fold has no take_any', () => carriedAggs.length > 0 && !/take_any/.test(carriedAggs) && !/take_any/.test(carry));
t('carry-forward fold aggregates are only max (mw_best plus the carried columns)', () => {
  const aggs = carriedAggs.match(/\b\w+=\w+\(\w+\)/g) ?? [];
  return aggs.length === 19 && aggs.every((a) => /^(\w+)=max\(\1\)$/.test(a));
});
t('no daily saved search uses take_any', () => K.savedSearches(base('daily')).every((d) => !/take_any/.test(d.query ?? '')));
t('carry-forward: an open window keeps the row as maintenance (not counted), else missing', () =>
  carry.includes('state = iff(maintenance != "", "maintenance", "missing")') && !/extend state = "missing"/.test(carry));
t('carry-forward still re-checks overrides and the 30-day forget', () => carry.includes('lookup pulse_overrides.csv on input, asset') && carry.includes('where not(ov_on)')
  && carry.includes(`where silent_s <= ${30 * 86400}`));
t('maintenance rows are not expected nor missing in the totals', () => /is_exp = iff\(state in \("ok", "late", "missing", "delayed", "acked"\)/.test(q) && q.includes('is_miss = iff(state == "missing", 1, 0)'));
t('today\'s scan uses the same three maintenance windows', () => K.entityQuery({ ...base('daily'), rollup: 'off' }).includes('mw_key = case(mw_sc == "3", strcat("i:", worker_group, "|", input), mw_sc == "2", strcat("g:", worker_group), "*")'));

t('fields', () => ['n_expected', 'n_reporting', 'n_missing', 'missing_list', 'signal_list', 'computed_at = now()'].every((f) => q.includes(f)));
t('spec 077 D3: no sort (Cribl keeps 10,000 rows of a sort silently)', () => !/\| sort by/.test(q));
// Spec 077: the reader that carries the notification.
t('reader cron: minute+15, six hours after the roll call', () => K.rollCallNotifyCron({ hour: 7, minute: 0 }) === '15 8,9,10,11,12,13 * * *');
t('reader cron wraps past midnight and past :59', () => K.rollCallNotifyCron({ hour: 21, minute: 50 }) === '5 23,0,1,2,3,4 * * *');
t('reader query: no summarize/eventstats, leftanti on its own runs, one row, template columns first', () => {
  const r = K.rollCallNotifyQuery();
  return !/summarize|eventstats|\| sort/.test(r) && r.includes('join kind=leftanti (dataset="$vt_results" | where jobName == "pulse_roll_call_notify"')
    && r.includes('| take 1') && r.trimEnd().endsWith('| project n_reporting, n_expected, n_missing, missing_list, signal_list, computed_at')
    && r.includes('| where todouble(n_missing) > 0') && !K.rollCallNotifyQuery(true).includes('n_missing) > 0');
});
t('reader keeps its runs over the whole window', () => { const x = K.rollCallNotifySearch(base('daily')); return x.keepLastN >= 7 && x.id === 'pulse_roll_call_notify'; });
t('the missing list is capped (characters, cut at a comma) with "+N more", no array_* functions', () => /extract\(@'\^\(\.\{0,\d+\}\),'/.test(q) && q.includes(' more') && !/array_|strcat_array|pack_array/.test(q));
t('no rollup dataset', () => !/rollup/.test(K.rollCallQuery(base('daily', { rollup: 'auto' }))) && !/rollup/.test(K.rollCallQuery(base('standard', { rollup: 'auto' }))));
t('message template', () => K.ROLL_CALL_MESSAGE.startsWith('Pulse roll call: {{resultSet[0].n_reporting}} of {{resultSet[0].n_expected}} senders reporting. Missing ({{resultSet[0].n_missing}}): ')
  && K.ROLL_CALL_MESSAGE.endsWith('Signals: {{resultSet[0].signal_list}}.'));
t('message helper', () => K.rollCallMessage({ n_reporting: 409, n_expected: 412, n_missing: 3, missing_list: 'a, b, c', signal_list: '2 delayed' })
  === 'Pulse roll call: 409 of 412 senders reporting. Missing (3): a, b, c. Signals: 2 delayed.');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('roll-call ok');
