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
  === JSON.stringify(['pulse_alert_missing', 'pulse_alert_source_down', 'pulse_ledger_asset', 'pulse_ledger_source', 'pulse_rollup', 'pulse_roll_call', 'pulse_seen', 'pulse_source_digest', 'pulse_state'].sort()));
t('kql.ts still joins pulse_assets on asset and reads asset_src', () => {
  const src = readFileSync(join(root, 'src/lib/kql.ts'), 'utf8');
  return src.includes('| lookup pulse_assets.csv on asset') && src.includes('asset_src');
});
t('alert messages say senders', () => {
  const j = JSON.stringify(K.savedSearches(base('daily')));
  return j.includes('senders reporting') && j.includes('senders at once') && !/ assets (reporting|at once)|an asset stopped/.test(j);
});

const q = K.rollCallQuery(base('daily'));
const lines = q.split('\n').map((x) => x.trim());
// Spec 084 D11 / D11a / T0-1 / T0-2: the known senders come from d_seen, not the previous roll call.
t('reads the raw dataset first', () => /^dataset="d" _metric=="pulse.heartbeat"/.test(q));
t('reads no $vt_results and exports nothing', () => !q.includes('$vt_results') && !/\bexport\b/.test(q));
t('reads d_seen once, bounded 266400 s, inside the union', () => (q.match(/dataset="d_seen"/g) ?? []).length === 1
  && q.includes('| union (dataset="d_seen" | where _time >= now() - 266400'));
t('the known senders: last_seen by sender, the 30-day forget', () => K.ROLL_CALL_FORGET_D === 30
  && q.includes('summarize k_last = max(last_seen) by worker_group, input, asset') && q.includes(`where now() - k_last <= ${30 * 86400}`));
t('one maintenance fold, one overrides and one inventory lookup serve both', () => (q.match(/\| lookup /g) ?? []).length === 3
  && (q.match(/lookup pulse_maintenance/g) ?? []).length === 1 && (q.match(/mv-expand/g) ?? []).length === 1
  && q.includes('k_last=max(k_last)') && q.indexOf('k_last=max(k_last)') < q.indexOf('lookup pulse_overrides'));
t('the fold re-checks the fleet, group and source maintenance windows (3 > 2 > 1)', () =>
  q.includes('mw_key = case(mw_sc == "3", strcat("i:", worker_group, "|", input), mw_sc == "2", strcat("g:", worker_group), "*")')
  && q.includes('mw_best = max(mw_tag)') && q.includes('substring(mw_best, 1)'));
t('no daily saved search uses take_any', () => K.savedSearches(base('daily')).every((d) => !/take_any/.test(d.query ?? '')));
t('a known sender with no heartbeat in the window takes its last_seen from _seen', () =>
  q.includes('t_last = last_seen, last_seen = coalesce(last_seen, k_last)'));
t('seen = a heartbeat in the last 24 h', () => q.includes('seen = isnotnull(t_last) and t_last >= now() - 86400'));
t('states: maintenance / muted / seen ok / acked / not_seen', () =>
  q.includes('state = case(state in ("maintenance", "muted"), state, seen, "ok", ov_on and action == "ack" and last_seen <= todouble(ack_seen) + 1, "acked", "not_seen")'));
t('no late, delayed, skew or low volume', () => q.includes('raw_state = iff(seen, "ok", "not_seen"), signal = ""') && !/signal_list|n_delayed|n_skew|n_low/.test(q));
t('is_new: seen, not known, and only when _seen holds any sender', () => q.includes('eventstats n_known = countif(is_known)')
  && q.includes('is_new = seen and is_known == false and n_known > 0') && /\| project [^\n]*\blast_seen(, slot_s)?, is_new$/m.test(q));
t('not_seen rows keep silent_min (from last_seen), maintenance and the entity columns', () =>
  lines.some((x) => x.startsWith('| extend silent_min = round(silent_s / 60, 1)')) && !/project-away[^\n]*\bmaintenance\b/.test(q)
  && /\| project worker_group, input, asset, state, raw_state, signal, newly_missing, silent_min, [^\n]*\bmaintenance, criticality, team, display_name\b/.test(q));
t('totals: expected = ok, not_seen, acked; reporting = ok; missing = not_seen', () =>
  q.includes('is_exp = iff(state in ("ok", "not_seen", "acked"), 1, 0), is_rep = iff(state == "ok", 1, 0)') && q.includes('is_miss = iff(state == "not_seen", 1, 0)'));
t('periodSince cuts the raw read, never the _seen read', () => {
  const p = K.savedSearches({ ...base('daily'), periodSince: 1797400000 }).find((x) => x.id === 'pulse_roll_call').query;
  return p.includes('dataset="d" _metric=="pulse.heartbeat"\n| where _time >= 1797400000') && p.includes('| union (dataset="d_seen" | where _time >= now() - 266400\n');
});
t('body() without known senders is unchanged (no _seen)', () => !/d_seen|k_last|t_last/.test(K.body(base('standard'))) && !/d_seen|k_last|t_last/.test(K.body(base('daily'))));
t('today\'s scan uses the same three maintenance windows', () => K.entityQuery({ ...base('daily'), rollup: 'off' }).includes('mw_key = case(mw_sc == "3", strcat("i:", worker_group, "|", input), mw_sc == "2", strcat("g:", worker_group), "*")'));

t('fields', () => ['n_expected', 'n_reporting', 'n_missing', 'missing_list', 'computed_at = now()'].every((f) => q.includes(f)));
t('spec 077 D3: no sort (Cribl keeps 10,000 rows of a sort silently)', () => !/\| sort by/.test(q));
// Spec 077: the reader that carries the notification.
t('reader cron: minute+15, six hours after the roll call', () => K.rollCallNotifyCron({ hour: 7, minute: 0 }) === '15 8,9,10,11,12,13 * * *');
t('reader cron wraps past midnight and past :59', () => K.rollCallNotifyCron({ hour: 21, minute: 50 }) === '5 23,0,1,2,3,4 * * *');
t('reader query: no summarize/eventstats, leftanti on its own runs, one row, template columns first', () => {
  const r = K.rollCallNotifyQuery();
  return !/summarize|eventstats|\| sort/.test(r) && r.includes('join kind=leftanti (dataset="$vt_results" | where jobName == "pulse_roll_call_notify"')
    && r.includes('| take 1') && r.trimEnd().endsWith('| project n_reporting, n_expected, n_missing, missing_list, computed_at')
    && r.includes('| where todouble(n_missing) > 0') && !K.rollCallNotifyQuery(true).includes('n_missing) > 0') && !/signal/.test(r)
    && !K.ROLL_CALL_NOTIFY_COLUMNS.includes('signal_list');
});
t('reader keeps its runs over the whole window', () => { const x = K.rollCallNotifySearch(base('daily')); return x.keepLastN >= 7 && x.id === 'pulse_roll_call_notify'; });
t('the missing list is capped (characters, cut at a comma) with "+N more", no array_* functions', () => /extract\(@'\^\(\.\{0,\d+\}\),'/.test(q) && q.includes(' more') && !/array_|strcat_array|pack_array/.test(q));
t('no rollup dataset', () => !/rollup/.test(K.rollCallQuery(base('daily', { rollup: 'auto' }))) && !/rollup/.test(K.rollCallQuery(base('standard', { rollup: 'auto' }))));
t('message template (spec 084 D11: seen today, no signals)', () => K.ROLL_CALL_MESSAGE === 'Pulse roll call: {{resultSet[0].n_reporting}} of {{resultSet[0].n_expected}} seen today, {{resultSet[0].n_missing}} not seen: {{resultSet[0].missing_list}}.');
t('message helper', () => K.rollCallMessage({ n_reporting: 47, n_expected: 50, n_missing: 3, missing_list: 'a, b, c' })
  === 'Pulse roll call: 47 of 50 seen today, 3 not seen: a, b, c.');
t('message helper, nobody missing', () => K.rollCallMessage({ n_reporting: 50, n_expected: 50, n_missing: 0, missing_list: '' })
  === 'Pulse roll call: 50 of 50 seen today, 0 not seen: none.');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('roll-call ok');
