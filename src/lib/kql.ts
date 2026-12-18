import { effectiveRollup, type AppSettings } from './settings';
import { cadenceOf, freshS, groupPeriod, hbPeriodOf, normalizeLoad, type Cadence, type SavedId } from './cadence';
import { CLASS_KEYS, hasLongWait, isLong, normalizeClasses, REMIND_NEVER_S, writerTerms } from './classRules';
import { gapSOf, seenDataset, seenReadClause, rollupDataset, rollupDatasetOf, rollupMaxLagS, rollupSpanOf, rollupWindow, ROLLUP_SPAN } from './rollup';
import { ALERT_CAPS, lifecycleColumns, runSummary, san } from './routes';
/** Spec 026's constants, at their Standard values (026's gate reads them). The queries take theirs from the cadence. */
export { ROLLUP_SPAN, TAIL_S, ROLLUP_MAX_LAG_S } from './rollup';
/* Pulse detection logic. Entity = (worker_group, input, asset). Learned cadence: expected_gap = span/active minutes;
   tolerance = clamp(K × gap, MIN_GAP, MAX_GAP) unless an override sets it. Constants are inlined as literals (not
   `let`) because the alert searches reuse the body inside join sub-queries.
   States, strongest first (suppressions win over alarms):
     maintenance · muted · acked (until the asset sends again) · learning · missing · late · delayed · ok
   Signals (badges, never alerts on their own): clock_skew · delayed · low_volume
   Lookups the body needs — all published by the app: pulse_overrides, pulse_assets, pulse_names, pulse_maintenance. */

/** Display name when set, else the received asset key (D5). */
/** Spec 087 'Query changes': byte-exact blocks. */
export const RETIRE_KQL = [
  '| extend retired = ov_on and action == "retire" and last_seen <= todouble(ack_seen) + 1',
  '| where retired == false',
  '| project-away retired',
].join('\n');
export const SEEN_RETIRE_KQL = [
  '| lookup pulse_overrides.csv on input, asset',
  '| extend retired = isnotnull(action) and action == "retire" and last_seen <= todouble(ack_seen) + 1',
  '| where retired == false',
  '| project worker_group, input, asset, first_seen, last_seen',
].join('\n');
export const LABEL_KQL = 'iff(isempty(display_name), asset, display_name)';

/** Spec 033: every cron and window below follows the refresh period. A settings object without searchLoad (a caller
 *  that predates 033) is Standard. */
const cadence = (s: AppSettings): Cadence => cadenceOf(normalizeLoad(s.searchLoad), s.rollCall);
/** How old an upstream run a scheduled reader may accept (D3). Standard stays `now() - 300`. */
const readerFreshS = (s: AppSettings) => freshS(normalizeLoad(s.searchLoad));
/** The rollup window in force (Standard's when the load has none: the daily rollup search is disabled, never read). */
const rwin = (s: AppSettings) => rollupWindow(normalizeLoad(s.searchLoad));
/** newly_missing window: one run of the saved searches plus 60 s of slack, so an incident is never skipped. */
const RUN_EVERY = (s: AppSettings) => cadence(s).runEvery;

/** Spec 026: rollup mode unless the settings say 'off'. A settings object without the field (a caller that predates
 *  spec 026, e.g. the spec 015 gate) reads raw; loadSettings() always fills it, with 'auto' as the default.
 *  Spec 033: effectiveRollup, so the daily load always reads raw. */
export const rollupOn = (s: AppSettings) => (effectiveRollup(s) ?? 'off') !== 'off';

/** Spec 083 D8: a heartbeat stands for one slot of its own period (D4: `hb_period_s`, 60 on rows written before it). */
export const SLOT = 'coalesce(hb_period_s, 60)';
const loadOf = (s: AppSettings) => normalizeLoad(s.searchLoad);
/** Every hour and Every 6 hours: the rollup bucket is the period (D10), with its own dataset (_15m, _1h). */
const coarseRollup = (s: AppSettings) => loadOf(s) === 'hourly' || loadOf(s) === 'sixhourly';
/** D8 / D6: bin on SLOT when the period, or a worker group's accuracy, is coarser than a minute. Every 5 / 15 minutes
 *  without a coarser group keep `60`, so their text stays main's (D2). */
export const slotted = (s: AppSettings) => {
  const l = loadOf(s);
  return hbPeriodOf(l) > 60 || Object.values(s.accuracy ?? {}).some((v) => groupPeriod(l, v) > 60);
};
const slotBin = (s: AppSettings) => (slotted(s) ? SLOT : '60');
/** The coarsest heartbeat period any worker group sends at under these settings. */
export const maxSlotS = (s: AppSettings): number => {
  const l = loadOf(s);
  return Math.max(hbPeriodOf(l), ...Object.values(s.accuracy ?? {}).map((v) => groupPeriod(l, v)));
};
/** Spec 083 T3 (e): a slot covers its whole period. A sender on a 900 / 3600 s slot sends one row per slot, so a bin
 *  finer than the slot would be empty between two rows (a dip, or a gap, every bin). Spreads a row over every `span`
 *  bin its slot covers, from the slot start `bin(t, sl)`: `n` copies (`j` = 0 … n - 1), `b` the bin; the caller divides
 *  the row's value by `n`, so a bin's sum stays the slot's rate and the total is unchanged. Bins after now() are
 *  dropped. Only used when maxSlotS > span: Every 5 / 15 minutes without a coarser group keep their text (R1). */
const spreads = (s: AppSettings, span: number) => slotted(s) && maxSlotS(s) > span;
const slotSpread = (s: AppSettings, span: number, t: string, sl: string, keep = '') => `| extend sl = ${sl}, b0 = bin(${t}, ${sl})
| extend n = toint((sl - 1) / ${span}) + 1, sh = split("${Array.from({ length: Math.ceil(maxSlotS(s) / span) }, (_, i) => i).join(',')}", ",")
| mv-expand sh
| extend j = toint(sh)
| where j < n and b0 + j * ${span} < now()
| extend b = bin(b0 + j * ${span}, ${span})${keep ? `\n| where ${keep}` : ''}`;
/** The rollup bucket the readers and writer use: rollupSpanOf on Every hour / 6 hours, else the 5-minute one. */
const spanOf = (s: AppSettings) => (coarseRollup(s) ? rollupSpanOf(loadOf(s)) : ROLLUP_SPAN);
/** The rollup dataset in force: `<ds>_15m` / `<ds>_1h` on Every hour / 6 hours, else `<ds>_5m`. */
const rollupDs = (s: AppSettings) => (coarseRollup(s) ? rollupDatasetOf(s.dataset, loadOf(s)) : rollupDataset(s.dataset));

/** Readers dedupe the rollup: every bucket is written by about two runs. Cribl KQL has no arg_max / max_by, and
 *  take_any(*) doesn't expand the row (probed on the org, 2026-11-13), so each column takes one aggregate. The copies
 *  are identical, and a later copy can only grow its bucket (late events): counts, last_* and the lag max go up,
 *  first_* and the lag min go down, so max / min give the newest copy's values. */
const DEDUPE = `summarize events=max(events), bytes=max(bytes), active_min=max(active_min), first_min=min(first_min), last_min=max(last_min),
            first_s=min(first_s), last_s=max(last_s), in_gap_start=max(in_gap_start), in_gap_end=max(in_gap_end),
            max_lag_s=max(max_lag_s), min_lag_s=min(min_lag_s), asset_src=max(asset_src), written_at=max(written_at)
          by worker_group, input, asset, bucket`;
const DEDUPE_SLOT = DEDUPE.replace('asset_src=max(asset_src),', 'asset_src=max(asset_src), slot_s=max(slot_s),');

/** The cut between the rollup (buckets < cut) and the raw tail (events >= cut). */
const CUT = (s: AppSettings) => `bin(now() - ${rwin(s).tailS}, ${spanOf(s)})`;

/** lag_now_s / events_1h inputs, computed per row before the summarize. maxif(event_lag_s, _time > now() - 900) and
 *  sumif(_value, …) give the same values (a null when no row matches, like maxif) but cost ~25× more CPU in Cribl
 *  Search: 4,282 vs 186 CPU-s for 10 min of a 400k-rows/min tail, and ~96 % of pulse_state (spike 048, 2026-11-26). */
const RECENT = 'extend lag_recent = iff(_time > now() - 900, event_lag_s, null), value_1h = iff(_time > now() - 3600, _value, 0)';

/** Raw mode (and rollup 'off'): one summarize over the raw dataset. The pre-026 body, with RECENT (spike 048). */
const rawHead = (s: AppSettings) => `dataset="${s.dataset}" _metric=="pulse.heartbeat"
| extend minute = bin(_time, ${slotBin(s)})
| ${RECENT}
| summarize first_seen=min(_time), last_seen=max(_time), active_min=dcount(minute),
            events=sum(_value), bytes=sum(bytes), max_lag_s=max(event_lag_s), min_lag_s=min(event_lag_s),
            lag_now_s=max(lag_recent), events_1h=sum(value_1h),
            key_src=max(asset_src)${slotted(s) ? ', slot_s=max(' + SLOT + ')' : ''}
          by worker_group, input, asset`;

/** Rollup mode: the deduped rollup up to the cut, plus the raw tail summarized per entity and bucket inside the raw
 *  dataset (dcount there only), then one sum per entity across both. Same columns as rawHead.
 *  first_seen / last_seen come from the exact first_s / last_s (to the second, like raw); the coalesce only covers
 *  bucket rows written before those columns existed.
 *  Spec 083 T10: a slot longer than the bucket (Every hour with a group on 3600 s, Every 15 minutes with one on 900 or
 *  3600 s) spans several buckets, and the worker processes of one sender send their heartbeats for a slot at different
 *  times, so one slot shows up in several buckets (rollup and tail alike), each with active_min 1. Summing those would
 *  count the slot once per bucket where rawHead's dcount(minute) counts it once. So when a slot can be longer than the
 *  bucket (spreads), each row gets a slot key `sk`: the slot start (first_min, the bucket's only minute) for a bucket
 *  of such a slot, else the bucket itself, and one summarize per entity and `sk` keeps one copy of active_min (max)
 *  before the sum. A slot that straddles the cut gets the same key on both sides. Without spreads the text is unchanged. */
const rollupHead = (s: AppSettings) => {
  const once = spreads(s, spanOf(s));
  const sk = `iff(coalesce(slot_s, 60) > ${spanOf(s)}, first_min, bucket)`;
  return `dataset="${rollupDs(s)}"
| where bucket < ${CUT(s)}
| ${slotted(s) ? DEDUPE_SLOT : DEDUPE}
| extend first_seen = coalesce(first_s, first_min), last_seen = coalesce(last_s, last_min), key_src = asset_src, events_1h = iff(bucket > now() - 3600, events, 0)${once ? `, sk = ${sk}` : ''}
| project worker_group, input, asset, bucket, first_seen, last_seen, active_min, events, bytes, max_lag_s, min_lag_s, events_1h, key_src${slotted(s) ? ', slot_s' : ''}${once ? ', sk' : ''}
| union (dataset="${s.dataset}" _metric=="pulse.heartbeat"
  | where _time >= ${CUT(s)}
  | extend minute = bin(_time, ${slotBin(s)}), bucket = bin(_time, ${spanOf(s)})
  | ${RECENT}
  | summarize first_seen=min(_time), last_seen=max(_time), active_min=dcount(minute),
              events=sum(_value), bytes=sum(bytes), max_lag_s=max(event_lag_s), min_lag_s=min(event_lag_s),
              lag_now_s=max(lag_recent), events_1h=sum(value_1h),
              key_src=max(asset_src)${slotted(s) ? ', slot_s=max(' + SLOT + ')' : ''}${once ? ', first_min=min(minute)' : ''}
            by worker_group, input, asset, bucket${once ? `
  | extend sk = ${sk}
  | project-away first_min` : ''})${once ? `
| summarize first_seen=min(first_seen), last_seen=max(last_seen), active_min=max(active_min),
            events=sum(events), bytes=sum(bytes), max_lag_s=max(max_lag_s), min_lag_s=min(min_lag_s),
            lag_now_s=max(lag_now_s), events_1h=sum(events_1h), key_src=max(key_src), slot_s=max(slot_s)
          by worker_group, input, asset, sk` : ''}
| summarize first_seen=min(first_seen), last_seen=max(last_seen), active_min=sum(active_min),
            events=sum(events), bytes=sum(bytes), max_lag_s=max(max_lag_s), min_lag_s=min(min_lag_s),
            lag_now_s=max(lag_now_s), events_1h=sum(events_1h), key_src=max(key_src)${slotted(s) ? ', slot_s=max(slot_s)' : ''}
          by worker_group, input, asset`;
};

export const lookbackSeconds = (lb: string) => { const m = lb.match(/^-(\d+)([mhd])$/); return m ? Number(m[1]) * { m: 60, h: 3600, d: 86400 }[m[2] as 'm' | 'h' | 'd'] : 86400; };

/** Spec 083 T2: the restart window (D13) is on: settings.periodSince is a number (savedSearches adds `_time >= P`).
 *  T5: returns P (the hold's start) or undefined. */
const sinceOn = (s: AppSettings): number | undefined =>
  typeof s.periodSince === 'number' && Number.isFinite(s.periodSince) ? s.periodSince : undefined;

/** Rollup mode: one summarize of the rollup's newest and oldest buckets. `rollup_ok` = the newest bucket is within
 *  the cadence's rollup.maxLagS (ROLLUP_MAX_LAG_S in Standard) and the oldest is at least LOOKBACK − 600 s old.
 *  Spec 083 T8: with settings.periodSince = P the count restarts at P, so a rollup whose oldest bucket is at or before
 *  P + one bucket span covers everything read since then and is ready too. Without periodSince the text is unchanged. */
const rollupFlag = (s: AppSettings) => {
  const p = sinceOn(s);
  const old = `now() - oldest_bucket >= ${lookbackSeconds(s.learning.LOOKBACK) - 600}`;
  return `
| extend rk = 1
| join kind=leftouter (dataset="${rollupDs(s)}"
  | summarize newest_bucket=max(bucket), oldest_bucket=min(bucket)
  | extend rk = 1) on rk
| extend rollup_ok = isnotnull(newest_bucket) and now() - newest_bucket <= ${rollupMaxLagS(loadOf(s))} and ${p === undefined ? old : `(${old} or oldest_bucket <= ${p + spanOf(s)})`}`;
};

/** pulse_state in rollup mode: output `rollup_ok` as a column and keep every row (its readers filter on it). */
const stateFlag = (s: AppSettings) => rollupOn(s) ? `${rollupFlag(s)}
| project-away rk, newest_bucket, oldest_bucket` : '';

/** One maintenance lookup for all three scopes: expand each row to scope 1 (fleet), 2 (group), 3 (source), look up
 *  once on mw_key, keep the highest-ranked open window (3 > 2 > 1, as windowFor in maintenance.ts), re-aggregate. */
const foldWith = (aggs: string) => `| extend mw_sc = split("1,2,3", ",")
| mv-expand mw_sc
| extend mw_key = case(mw_sc == "3", strcat("i:", worker_group, "|", input), mw_sc == "2", strcat("g:", worker_group), "*")
| lookup pulse_maintenance.csv on mw_key
| extend mw_tag = iff(isnotnull(mw_start) and now() >= todouble(mw_start) and now() < todouble(mw_end), strcat(mw_sc, coalesce(mw_reason, "maintenance")), "")
| summarize mw_best = max(mw_tag), ${aggs}
          by worker_group, input, asset
| extend maintenance = iff(mw_best == "", "", substring(mw_best, 1))
| project-away mw_best`;
const foldAggsOf = (s: AppSettings) => `first_seen=min(first_seen), last_seen=max(last_seen), active_min=max(active_min),
            events=max(events), bytes=max(bytes), max_lag_s=max(max_lag_s), min_lag_s=min(min_lag_s),
            lag_now_s=max(lag_now_s), events_1h=max(events_1h), key_src=max(key_src)${slotted(s) ? ', slot_s=max(slot_s)' : ''}`;
const maintenanceFoldOf = (s: AppSettings) => foldWith(foldAggsOf(s));
const maintenanceFold = maintenanceFoldOf({} as AppSettings);

export const classesOf = (s: AppSettings) =>
  normalizeClasses(s.notify?.classes, { GRACE_S: Number(s.learning.GRACE_S) || 0, quietM: s.notify?.quietM ?? 0, remindH: s.notify?.remindH ?? 0 });

/** Save cost: each lookup operator costs about 5 s at save, and the app proxy times out at 30 s, so pulse_state keeps
 *  its lookup count low (one for maintenance, folded over the three scopes). */
/** Spec 079: the grace in pulse_state's `newly_missing`. learning.GRACE_S is no longer set by Pulse (D1), so it comes from the
 *  classes. Nothing in Pulse reads `newly_missing` (the asset writer has its own per-class `elig`), so it is one number,
 *  not a per-class case() that would grow pulse_state: the shortest wait of an alerted class inside the window. Four
 *  equal classes give their shared wait, which is today's GRACE_S and today's text. */
const stateWaitS = (s: AppSettings): number => {
  const c = classesOf(s);
  const w = CLASS_KEYS.filter((k) => c[k].alert && !isLong(c[k].waitS)).map((k) => c[k].waitS);
  return w.length ? Math.min(...w) : 0;
};
/** `known` (spec 084 D11, the Once a day roll call only): a subquery of known senders (k_last) unioned into the raw
 *  head, before the maintenance fold, so one fold, one overrides and one inventory lookup serve both. A known sender
 *  with no heartbeat in the raw window takes last_seen = k_last; t_last keeps the raw window's own last heartbeat. */
export function body(s: AppSettings, known?: string) {
  const L = s.learning;
  const head = known === undefined ? (rollupOn(s) ? rollupHead(s) : rawHead(s)) : `${rawHead(s)}
| union (${known})`;
  const fold = known === undefined ? (slotted(s) ? maintenanceFoldOf(s) : maintenanceFold) : `${foldWith(`${foldAggsOf(s)}, k_last=max(k_last)`)}
| extend t_last = last_seen, last_seen = coalesce(last_seen, k_last), first_seen = coalesce(first_seen, k_last)`;
  return `${head}
${fold}
| extend silent_raw = now() - last_seen - 60
| extend silent_s = iff(silent_raw < 0, 0.0, silent_raw)
| extend span_min = max_of(1, (last_seen - first_seen) / 60 + 1)
| extend expected_gap_s = round(60 * span_min / active_min, 0)
| extend vol_ratio = iff(span_min >= 180 and events > 0, round(events_1h * span_min / (60.0 * events), 2), 1.0)
| lookup pulse_overrides.csv on input, asset
| extend ov_on = isnotnull(action) and action != "none" and (isnull(until_s) or todouble(until_s) <= 0 or todouble(until_s) > now())
${RETIRE_KQL}
| extend tolerance_s = iff(ov_on and action == "threshold" and todouble(max_gap_s) > 0, todouble(max_gap_s), ${slotted(s) ? 'iff(expected_gap_s <= 1.5 * coalesce(slot_s, 60) and coalesce(slot_s, 60) > 60, 2 * coalesce(slot_s, 60), max_of(' + L.MIN_GAP + ', min_of(' + L.K + ' * expected_gap_s, ' + L.MAX_GAP + ')))' : `max_of(${L.MIN_GAP}, min_of(${L.K} * expected_gap_s, ${L.MAX_GAP}))`})
| lookup pulse_assets.csv on asset
| extend raw_state = case(${slotted(s) ? `active_min * coalesce(slot_s, 60) < ${L.LEARN_MIN * 60}` : `active_min < ${L.LEARN_MIN}`}, "learning", silent_s > tolerance_s, "missing", silent_s > ${slotted(s) ? 'iff(expected_gap_s <= 1.5 * coalesce(slot_s, 60) and coalesce(slot_s, 60) > 60, 1.5 * coalesce(slot_s, 60), 0.6 * tolerance_s)' : '0.6 * tolerance_s'}, "late", "ok")
| extend signal = case(min_lag_s < -${L.FUTURE_S}, "clock_skew", lag_now_s > ${L.LAG_MAX}, "delayed", raw_state == "ok" and vol_ratio < ${L.VOL_MIN}, "low_volume", "")
| extend state = case(maintenance != "", "maintenance", ov_on and action == "mute", "muted",
                      ov_on and action == "ack" and raw_state in ("missing", "late") and last_seen <= todouble(ack_seen) + 1, "acked",
                      raw_state == "ok" and signal == "delayed", "delayed", raw_state)
| extend newly_missing = state == "missing" and silent_s > tolerance_s + ${stateWaitS(s)} and silent_s <= tolerance_s + ${stateWaitS(s)} + ${RUN_EVERY(s)}`;
}

const ENTITY_COLS = 'worker_group, input, asset, state, raw_state, signal, newly_missing, silent_min, tolerance_s, expected_gap_s, active_min, events, events_1h, vol_ratio, bytes, max_lag_s, lag_now_s, min_lag_s, key_src, maintenance, criticality, team, display_name, cluster, cluster_min, last_seen_utc, last_seen';
export const entityQuery = (s: AppSettings) => `${body(s)}
| extend silent_min = round(silent_s / 60, 1), last_seen_utc = strftime(last_seen, "%Y-%m-%dT%H:%M:%SZ")
| project ${ENTITY_COLS}${slotted(s) ? ', slot_s' : ''}`;

/** Per source: assets reporting vs expected (the learned set). */
export const sourceQuery = (s: AppSettings) => `${body(s)}
| extend missing_asset = iff(state == "missing", ${LABEL_KQL}, null)
| summarize expected = countif(state in ("ok", "late", "missing", "delayed", "acked")), current = countif(state in ("ok", "late", "delayed")),
            missing = countif(state == "missing"), late = countif(state == "late"),
            learning = countif(state == "learning"), muted = countif(state in ("muted", "maintenance")),
            missing_list = values(missing_asset) by worker_group, input
| extend health = case(missing > 0, "degraded", expected == 0, "learning", "healthy")`;

const hb = (s: AppSettings) => `dataset="${s.dataset}" _metric=="pulse.heartbeat"`;
const q = (v: string) => JSON.stringify(v);

/** Fleet activity for sparklines and the fleet heartbeat: events per `span` seconds per entity. */
export const activityQuery = (s: AppSettings, span = 1800, group?: string) => `${hb(s)}${group ? ` worker_group==${q(group)}` : ''}
${spreads(s, span) ? `${slotSpread(s, span, '_time', SLOT)}
| summarize events=sum(todouble(_value) / n)` : `| extend b = bin(_time, ${span})
| summarize events=sum(_value)`} by worker_group, input, asset, b`;

/** Fleet heartbeat (Overview hero): events and distinct reporting assets per `span` seconds, whole fleet.
 *  T3 (e): a slot counts its sender in every bin it covers (slotSpread). */
export const fleetQuery = (s: AppSettings, span = 300) => `${hb(s)}
${spreads(s, span) ? `${slotSpread(s, span, '_time', SLOT)}
| summarize events=sum(todouble(_value) / n)` : `| extend b = bin(_time, ${span})
| summarize events=sum(_value)`}, assets=dcount(strcat(worker_group, "|", input, "|", asset)) by b`;

/** One entity: events per `span` seconds (span=60 gives the minute grid used to replay gaps). T3 (e): the Sender
 *  activity chart; a slot coarser than `span` is spread over its bins, so it shades no silence between two rows. */
export const entityActivityQuery = (s: AppSettings, input: string, asset: string, span = 600) =>
  `${hb(s)} input==${q(input)} asset==${q(asset)}
${spreads(s, span) ? `${slotSpread(s, span, '_time', SLOT)}
| summarize events=sum(todouble(_value) / n)` : `| extend b = bin(_time, ${span})
| summarize events=sum(_value)`}, max_lag_s=max(event_lag_s) by b`;

/** The window a gap query reads, as epoch seconds or a KQL expression (the rollup cut). Edges that only mark the
 *  window's own edge are dropped, so a sender active the whole range returns no row. */
export interface GapBounds { from?: number | string; to?: number | string }

/** `edge`, blanked where it can only be the window's own edge: a start at `col` needs activity more than `lead` s
 *  before it inside the window, an end needs a start at least `trail` s after it inside the window. */
const edgeIn = (w: GapBounds, edge: string, col: string, lead: number | string, trail: number | string) => {
  const c = [w.from !== undefined && `(${edge}) == "start" and ${col} <= ${w.from} + ${lead}`,
    w.to !== undefined && `(${edge}) == "end" and ${col} + ${trail} > ${w.to}`].filter(Boolean);
  return c.length ? `iff(${c.join(' or ')}, "", ${edge})` : edge;
};

/** Gap ledger (spec 009): only the edges of silences longer than 2 min. Every active minute is also counted at
 *  minute + 60 and + 120 (split + mv-expand, one scan): an active minute with the two before it empty starts a run
 *  after a gap, an empty minute whose two before are empty-then-active ends one. gapEdgeRows (series.ts) pairs each
 *  end with the next start. Spec 053: no `sort` / `prev()` (capped at 10,000 rows) and no `eventstats` (capped at
 *  50,000), both silently; `mv-expand` and `summarize` are exact. */
export const gapsQuery = (s: AppSettings, group?: string, w: GapBounds = {}) => `${hb(s)}${group ? ` worker_group==${q(group)}` : ''}
| extend minute = bin(_time, ${slotBin(s)})
| summarize ev=sum(_value)${slotted(s) ? `, sl=max(${SLOT})` : ''} by worker_group, input, asset, minute
| extend sh = split("0,${slotted(s) ? '1,2' : '60,120'}", ",")
| mv-expand sh
| extend d = toint(sh)${slotted(s) ? ' * sl' : ''}
| extend m = minute + d, own = iff(d == 0, 1, 0), n1 = iff(d == ${slotted(s) ? 'sl' : 60}, 1, 0), n2 = iff(d == ${slotted(s) ? '2 * sl' : 120}, 1, 0)
| summarize own=max(own), n1=max(n1), n2=max(n2)${slotted(s) ? ', sl=max(sl)' : ''} by worker_group, input, asset, m
| where n1 == 0 and own != n2
| extend edge = ${edgeIn(w, 'iff(own == 1, "start", "end")', 'm', slotted(s) ? '2 * sl' : 120, slotted(s) ? 'sl' : 60)}
| where edge != ""
| project worker_group, input, asset, edge, t=iff(own == 1, m, m - ${slotted(s) ? '2 * sl' : 120})`;

/* ---------- spec 026: history queries in rollup mode ---------- */
/** A history window in epoch seconds. `nowS` is the clock the cut is computed from. `rollupFromS` is the oldest
 *  bucket the rollup holds (from the rollup check): a window that starts before it reads raw, since the rollup would
 *  come back short there. Undefined means no limit is known (tests, the parity script). */
export interface HistoryWindow { earliestS: number; latestS: number; nowS: number; rollupFromS?: number }
/** What the caller runs: `rollup` is bounded at the cut; `raw` is either the whole raw query (no rollup) or the raw
 *  tail from the cut onward. The caller merges the two results. */
export interface HistoryParts { mode: 'raw' | 'rollup' | 'rollup+tail'; rollup?: string; raw?: string }

/** The cut for a given bin span, aligned to that span (matches the tail cut used by body()). Without settings, or in
 *  Standard, the tail is TAIL_S; otherwise the cadence's rollup.tailS. */
export const historyCutS = (nowS: number, span: number, s?: AppSettings) => Math.floor((nowS - rollupWindow(normalizeLoad(s?.searchLoad)).tailS) / span) * span;
const cutExpr = (s: AppSettings, span: number) => `bin(now() - ${rwin(s).tailS}, ${span})`;

/** Rollup is used only for 'auto', span >= 300 s, a window longer than 1 h, and a window the rollup reaches back to. */
export function rollupApplies(s: AppSettings, span: number, w?: HistoryWindow): boolean {
  // Spec 083 D10: on Every hour / 6 hours the bucket is 900 / 3600 s, so only a span that is a whole number of buckets.
  const sp = spanOf(s);
  return !!w && rollupOn(s) && span >= sp && (sp === ROLLUP_SPAN || span % sp === 0) && w.latestS - w.earliestS > 3600
    && (w.rollupFromS === undefined || w.earliestS >= w.rollupFromS);
}

function plan(s: AppSettings, span: number, w: HistoryWindow | undefined, rollup: (cut: string) => string, tail: (cut: string) => string, raw: string): HistoryParts {
  if (!w || !rollupApplies(s, span, w)) return { mode: 'raw', raw };
  const cut = cutExpr(s, span);
  if (w.latestS <= historyCutS(w.nowS, span, s)) return { mode: 'rollup', rollup: rollup(cut) };
  return { mode: 'rollup+tail', rollup: rollup(cut), raw: tail(cut) };
}

const rollupHist = (s: AppSettings, cut: string, group?: string, slot = false) => `dataset="${rollupDs(s)}"${group ? ` worker_group==${q(group)}` : ''}
| where bucket < ${cut}
| ${slot ? DEDUPE_SLOT : DEDUPE}`;

/** activityQuery in rollup mode. Raw (unchanged text) for ≤ 1 h windows, 'off' or spans < 300 s.
 *  T3 (e): a rollup row of a slot coarser than `span` is spread from its slot start (first_min) like the raw rows. */
export function activityParts(s: AppSettings, span = 1800, group?: string, w?: HistoryWindow): HistoryParts {
  const sp = spreads(s, span);
  return plan(s, span, w,
    (cut) => sp ? `${rollupHist(s, cut, group, true)}
${slotSpread(s, span, 'first_min', 'coalesce(slot_s, 60)', `b < ${cut}`)}
| summarize events=sum(todouble(events) / n) by worker_group, input, asset, b` : `${rollupHist(s, cut, group)}
| extend b = bin(bucket, ${span})
| summarize events=sum(events) by worker_group, input, asset, b`,
    (cut) => `${hb(s)}${group ? ` worker_group==${q(group)}` : ''}
| where _time >= ${cut}
${sp ? `${slotSpread(s, span, '_time', SLOT, `b >= ${cut}`)}
| summarize events=sum(todouble(_value) / n)` : `| extend b = bin(_time, ${span})
| summarize events=sum(_value)`} by worker_group, input, asset, b`,
    activityQuery(s, span, group));
}

/** fleetQuery in rollup mode. Entities are unique per bucket after the dedupe, so counting them per bin is exact.
 *  T3 (e): with a slot coarser than `span`, each row counts its sender in every bin its slot covers (slotSpread). */
export function fleetParts(s: AppSettings, span = 300, w?: HistoryWindow): HistoryParts {
  const sp = spreads(s, span);
  return plan(s, span, w,
    (cut) => sp ? `${rollupHist(s, cut, undefined, true)}
${slotSpread(s, span, 'first_min', 'coalesce(slot_s, 60)', `b < ${cut}`)}
| extend k = strcat(worker_group, "|", input, "|", asset)
| summarize events=sum(todouble(events) / n) by b, k
| summarize events=sum(events), assets=count() by b` : `${rollupHist(s, cut)}
| extend b = bin(bucket, ${span}), k = strcat(worker_group, "|", input, "|", asset)
| summarize events=sum(events) by b, k
| summarize events=sum(events), assets=count() by b`,
    (cut) => sp ? `${hb(s)}
| where _time >= ${cut}
${slotSpread(s, span, '_time', SLOT, `b >= ${cut}`)}
| extend k = strcat(worker_group, "|", input, "|", asset)
| summarize events=sum(todouble(_value) / n) by b, k
| summarize events=sum(events), assets=count() by b` : `${hb(s)}
| where _time >= ${cut}
| extend b = bin(_time, ${span}), k = strcat(worker_group, "|", input, "|", asset)
| summarize events=sum(_value) by b, k
| summarize events=sum(events), assets=count() by b`,
    fleetQuery(s, span));
}

/** gapsQuery in rollup mode, the same edge idea at bucket grain: each bucket is also counted at bucket + 300 with its
 *  last_min. Two adjacent buckets give the gap between them directly (`gap`); a bucket with no bucket before it starts
 *  a run, an empty bucket after one ends it (paired in series.ts; a missing bucket is always a gap > 2 min); the inner
 *  gap of a bucket rides along (igs / ige). Window-edge starts / ends are blanked as in gapsQuery.
 *  A gap that straddles the cut is not produced by either part; the caller joins the last rollup row to the tail. */
export function gapsParts(s: AppSettings, group?: string, w?: HistoryWindow): HistoryParts {
  // Spec 083 D8/D10: on Every hour / 6 hours the step is the bucket (900 / 3600 s), and a gap between two buckets is two
  // empty slots (gapSOf). in_gap_* are null there (one slot per bucket), so igs / ige stay null.
  const sp = spanOf(s);
  const gapS = sp === ROLLUP_SPAN ? 120 : gapSOf(loadOf(s));
  // T3 (e): a group on a slot coarser than the bucket (Every 5 / 15 minutes or Every hour with a coarser accuracy)
  // writes one bucket per slot, so stepping by the bucket would open a gap after every row. Its rows step on their own
  // grid instead, `st` = max(bucket, slot) from the slot start (first_min), and a gap between two of them is two empty
  // slots (`2 * sl`, never less than gapS). 60 s rows keep st = the bucket, so they are read as before.
  const slotGrid = (cut: string) => `${rollupHist(s, cut, group, true)}
| extend sl = coalesce(slot_s, 60)
| extend st = max_of(${sp}, sl)
| extend sh = split("0,1", ",")
| mv-expand sh
| extend k = toint(sh) * st
| extend b = bin(first_min, st) + k, own = iff(k == 0, 1, 0), nb = iff(k > 0, 1, 0), fm = iff(k == 0, first_min, null), pl = iff(k > 0, last_min, null),
         igs = iff(k == 0, in_gap_start, null), ige = iff(k == 0, in_gap_end, null)
| summarize own=max(own), nb=max(nb), fm=min(fm), pl=max(pl), igs=max(igs), ige=max(ige), sl=max(sl), st=max(st) by worker_group, input, asset, b
| extend edge = case(own == 1 and nb == 1 and fm - pl > max_of(${gapS}, 2 * sl), "gap", own == 1 and nb == 0, "start", own == 0 and nb == 1, "end", "")
| extend edge = ${edgeIn({ from: w?.earliestS, to: cut }, 'edge', 'b', 'st', '2 * st')}
| where edge != "" or isnotnull(igs)
| project worker_group, input, asset, edge, t=case(edge == "start", fm, edge == "end", pl, null),
          gap_start=iff(edge == "gap", pl, null), gap_end=iff(edge == "gap", fm, null), igs, ige`;
  return plan(s, sp, w,
    (cut) => maxSlotS(s) > sp ? slotGrid(cut) : `${rollupHist(s, cut, group)}
| extend sh = split("0,${sp}", ",")
| mv-expand sh
| extend k = toint(sh)
| extend b = bucket + k, own = iff(k == 0, 1, 0), nb = iff(k == ${sp}, 1, 0), fm = iff(k == 0, first_min, null), pl = iff(k == ${sp}, last_min, null),
         igs = iff(k == 0, in_gap_start, null), ige = iff(k == 0, in_gap_end, null)
| summarize own=max(own), nb=max(nb), fm=min(fm), pl=max(pl), igs=max(igs), ige=max(ige) by worker_group, input, asset, b
| extend edge = case(own == 1 and nb == 1 and fm - pl > ${gapS}, "gap", own == 1 and nb == 0, "start", own == 0 and nb == 1, "end", "")
| extend edge = ${edgeIn({ from: w?.earliestS, to: cut }, 'edge', 'b', sp, 2 * sp)}
| where edge != "" or isnotnull(igs)
| project worker_group, input, asset, edge, t=case(edge == "start", fm, edge == "end", pl, null),
          gap_start=iff(edge == "gap", pl, null), gap_end=iff(edge == "gap", fm, null), igs, ige`,
    (cut) => gapsQuery(s, group, { from: cut, to: w?.latestS }).replace('\n| extend minute', `\n| where _time >= ${cut}\n| extend minute`),
    gapsQuery(s, group, { from: w?.earliestS, to: w?.latestS }));
}

/** The two edges of the gaps cut (rollup+tail mode only): each entity's last minute before the cut, from the rollup,
 *  and its first minute at or after the cut, from the raw tail. joinCutGaps (series.ts) turns them into the gap that
 *  straddles the cut, which neither gapsParts part produces. */
export function gapsCutEdges(s: AppSettings, group?: string): { rollup: string; raw: string } {
  const cut = cutExpr(s, spanOf(s));
  return {
    rollup: `${rollupHist(s, cut, group)}
| summarize last_min=max(last_min) by worker_group, input, asset`,
    raw: `${hb(s)}${group ? ` worker_group==${q(group)}` : ''}
| where _time >= ${cut}
| extend minute = bin(_time, ${slotBin(s)})
| summarize first_min=min(minute) by worker_group, input, asset`,
  };
}

/** Raw samples sent by the pack for the Key Advisor (spec 003). */
export const samplesQuery = (s: AppSettings, input: string) => `dataset="${s.dataset}" (kind=="pulse.sample" or isnotnull(raw_sample)) input==${q(input)}
| sort by _time desc
| limit 300
| project _time, worker_group, input, raw_sample, fields_json, src_ip`;

/** Spec 074 D4, Count now: one source's senders since the key change (read-only, never saved). */
export const keyCountQuery = (s: AppSettings, group: string, input: string, sinceS: number) => `${hb(s)} worker_group==${q(group)} input==${q(input)}
| where _time >= ${Math.floor(sinceS)}
| summarize last_seen=max(_time), events=sum(_value), key_src=max(asset_src) by asset
| sort by asset asc`;

/* ---------- scheduled searches (spec 005) ---------- */
const live = 'state != "muted" and state != "maintenance" and raw_state != "learning"';
/** A values() array as "a,b" (its JSON form, brackets and quotes dropped), and as "a, b" for messages. */
const unjson = (col: string) => String.raw`replace_regex(tostring(${col}), @'[\[\]"]', "")`;
const listText = (col: string) => `replace_regex(${unjson(col)}, ",", ", ")`;
/** Spec 079 D3: a row's criticality as a class "1"–"4". Inventory lookups write "" for an unset criticality
 *  (inventory.ts); that, a null, and anything outside 1–4 read as "4" (UNCLASSIFIED_CRIT in classRules.ts), so an
 *  unclassified sender is P4, never "" (toint("") is null and would drop the row from a route's `not (...)`), and
 *  the JSON event never gets an empty number. Kept short: the legacy asset writer must stay under 4,600 chars. */
export const CRIT_KQL = String.raw`iff(tostring(criticality) in ("1","2","3"),tostring(criticality),"4")`;
const teamOr = String.raw`iff(isempty(tostring(team)), "unassigned", tostring(team))`;
/** Latest $vt_results run for a saved search (one row per key after the filter). */
const latestRun = (job: string, col: string) =>
  `dataset="$vt_results" | where jobName == "${job}" | eventstats mx = max(${col}) | where ${col} == mx`;
/** Spec 030 §1: an alert search reads its ledger writer's latest run and keeps the (incident_id, event) pairs that no
 *  earlier run of this alert search sent (leftanti), so a pair is never sent twice. */
const alertFeed = (kind: 'asset' | 'source', job: string, fresh: number) =>
  // Spec 043 §6 (T0.5): only a ledger run within freshS, so an event left unsent at a switch to the daily period is dropped,
  // not sent days late. The writers' read of their own previous run (latestRun) stays unguarded.
  // Spec 056: no eventstats here (an eventstats and a sort, with a notification, fail the job): the latest run's computed_at
  // comes from a one-row summarize joined on a constant.
  `dataset="$vt_results" | where jobName == "pulse_ledger_${kind}" | where computed_at >= now() - ${fresh} | extend one = 1
| join kind=inner (dataset="$vt_results" | where jobName == "pulse_ledger_${kind}" | where computed_at >= now() - ${fresh} | summarize mx = max(computed_at) | extend one = 1) on one
| where computed_at == mx and event in ("opened", "resolved", "reminder", "expired")
| project-away one, mx
| join kind=leftanti (dataset="$vt_results" | where jobName == "${job}" | project incident_id, event) on incident_id, event
| extend alerted_at = now()`;
const alertState = `| extend state = iff(event in ("opened", "reminder"), "firing", "resolved"), event = tostring(event)`;
/** The tracking window in hours, for the *Closed: … left the 24 h window* text. */
const windowH = (s: AppSettings) => Math.round((lookbackSeconds(s.learning.LOOKBACK) / 3600) * 10) / 10;
function alertMissing(s: AppSettings) {
  // Per-row columns here; n_alerts / others / more_s come from runSummary (routes.ts), one sort and a joined count.
  // Route and default searches recompute the summary over the rows they keep.
  // The label is the first 40 characters of the display name, plus "…" when it was longer, then " (" and the
  // received name and ")". The received name is cut only to its 32-character budget, on its own, so the closing
  // ")" and the name survive. asset_s sanitizes that whole label (ALERT_CAPS.missing.asset_s). _re is the
  // sanitizer pattern, projected away with display_name — not a result column. One copy of the pattern, because
  // the hourly query is within a few characters of the 4,200 limit.
  const feed = alertFeed('asset', 'pulse_alert_missing', readerFreshS(s));
  const caps = ALERT_CAPS.missing;
  const re = String.raw`@'["\\<>|\x00-\x1f]'`;
  const cut = (x: string, n: number) => `substring(replace_regex(tostring(${x}),_re," "),0,${n})`;
  const label = `iff(isempty(display_name),substring(asset,0,32),strcat(substring(display_name,0,40),iff(strlen(display_name)>40,"…","")," (",substring(asset,0,32),")"))`;
  return `${feed}
| lookup pulse_names.csv on asset
| extend criticality = ${CRIT_KQL}, team = ${teamOr}, silent_min = coalesce(todouble(silent_min), 0), tolerance_s = coalesce(todouble(tolerance_s), 0)
| extend severity = case(criticality == "1", "critical", criticality == "2", "error", criticality == "3", "warning", "info")
| extend _re=${re}, asset_u = substring(url_encode(asset),0,96), asset = ${label}
| extend asset_s = ${cut('asset', caps.asset_s)}, input_s = ${cut('input', 32)}, worker_group_s = ${cut('worker_group', 32)}, team_s = ${cut('team', 32)}
${alertState}
| extend incident_id_s = ${cut('incident_id', caps.incident_id_s)}
| project-away display_name,_re${lifecycleColumns('missing', windowH(s))}${runSummary('missing', false, feed)}`;
}
/** Spec 084: a known sender is forgotten after this many days without a heartbeat (roll call and pulse_seen). */
export const ROLL_CALL_FORGET_D = 30;

/** Spec 030 §1: the incident ledger writer. Reads the pulse_state snapshot, its own latest run (prev) and the alert
 *  search's latest run (delivered); writes one row per entity (event "none" when nothing happens) plus lifecycle rows. */
/** The union branch: the open incidents missing from `snap`. An empty `snap` (pulse_state late or skipped, or the rollup
 *  lagging: `rollup_ok` is one flag for the whole run) says nothing about the entities, so it must not expire them.
 *  The branch starts from snap's one-row count (n_snap) and leftouter-joins the open incidents the leftanti left (all of
 *  them when snap is empty). `up` = snap has rows: then `expired` as before. Not `up`: every open incident is carried
 *  forward as it is (`open`, or its pending event, still pending), and with no open incident the null row becomes one
 *  "none" row, so the output is never empty and two late runs in a row never make the next run seed again. */
/** Spec 049 (`held`, the asset writer with a quiet period): a held incident whose sender left a non-empty snapshot is
 *  dropped, never `expired` (it was never announced); with an empty snapshot it is carried as `held`. Without `held`
 *  the text is unchanged. */
/** Spec 083 T2 (`hold`, settings.periodSince set): pulse_state lists only the senders seen since the switch, so a sender
 *  absent from a non-empty snapshot is not gone, the count has not caught up yet. The branch then never expires (or
 *  drops) an incident: every open incident it holds is carried as with an empty snapshot, and normal expiry resumes
 *  once the hold ends. Without `hold` the text is unchanged (check-083 R1).
 *  Spec 083 T5: `hold` is P itself and the hold ends on the clock, inside the query: it is on while now() - P < 93600
 *  (26 h, HOLD_S), so normal expiry resumes 26 h after the switch even when no later deploy clears P. */
const gone = (cnt: string, prev: string, anti: string, key: string, cols: string, held = false, ds = '') => {
  const keep = `(isnotnull(pe)${held ? ' and pe != "held"' : ''} and (pend == false or pe != "opened"))`;
  return `
| union (${cnt} | extend one = 1
| join kind=leftouter (${prev}
| join kind=leftanti (${anti}) on ${key}
| join kind=leftouter (${seenReadClause(ds)} | summarize sl = max(last_seen) by ${key} | where now() - sl <= ${ROLL_CALL_FORGET_D * 86400}) on ${key} | extend one = 1) on one
| where n_snap == 0 or sl > 0 or ${keep}
| project ${cols}, event = case(isnull(pe), "none", n_snap > 0 and isnull(sl), iff(pe in ("resolved", "expired"), pe, "expired"), pend${held ? ' or pe == "held"' : ''}, pe, "open"), opened_at = po, notified_at = pt, last_seen_at_open = pl)`;
};
/** Spec 083 T5: how long after the switch (P) the incident hold stays on, in seconds: 26 h, the same window after
 *  which periodSinceFor stops carrying P. */
const HOLD_S = 93600;
/** Spec 030 §3 seeding: n_led counts the writer's real ledger rows only. Every real row (main branch or an incident
 *  carried by gone()) has opened_at set; the placeholder "none" row gone() emits when there is no fresh pulse_state run
 *  and no open incident has opened_at = po = null (and a null key). Counting it would end seeding on a run that saw no
 *  snapshot, and the next run would open (notify) every asset that was already missing. */
const nLed = 'summarize n_led = countif(isnotnull(opened_at)) | extend one = 1';
/** The pulse_state snapshot a ledger writer reads.
 *  Standard and daily keep the inline freshness window (D1: byte-identical to main). Fast and hourly keep only the
 *  latest run inside it. freshS('fast') equals the 15-minute period and the writers run 4 minutes later, so a previous
 *  pulse_state that finished ≥4 minutes late is still inside now()-900 (keepLastN 2) and would be summed with the
 *  current snapshot. Hourly has the same hole once a state run is ~40 minutes late. alertFeed already takes
 *  max(computed_at); these readers did not.
 *  NOT a `let`: Cribl Search accepts `let snap = dataset=… | …;` and then returns zero rows for `snap | …` (probed on the
 *  org 2026-11-27: even `let s = dataset="$vt_results" | where jobName == "x"; s | count` is 0, scalar lets work, `toscalar()`
 *  and `let s = (…)` are rejected). The first Fast/Hourly runs of spec 051 read an empty snapshot that way: every ledger
 *  and alert search returned no row. The clause is inlined at each use and the three forms below keep each copy short,
 *  because the ledger budget is 4,000 characters:
 *    snap  the rows, mx dropped;  bare  the rows with mx left on (the caller summarizes or projects next);
 *    cnt   the one-row count n_snap (the rows `snap` would hold, so 0 when rollup_ok is false). */
function stateSnap(s: AppSettings): { latest: boolean; snap: string; bare: string; cnt: string } {
  const load = normalizeLoad(s.searchLoad);
  const window = `dataset="$vt_results" | where jobName == "pulse_state" | where computed_at >= now() - ${readerFreshS(s)}`;
  const roll = rollupOn(s);
  if (load === 'fast' || load === 'hourly' || load === 'sixhourly') {
    const base = `${window} | eventstats mx = max(computed_at)`;
    const keep = roll ? 'computed_at == mx and rollup_ok' : 'computed_at == mx';
    const bare = `${base} | where ${keep}`;
    return { latest: true, snap: `${bare} | project-away mx`, bare, cnt: `${base} | summarize n_snap = countif(${keep})` };
  }
  const snap = `${window}${roll ? '\n| where rollup_ok' : ''}`;
  return { latest: false, snap, bare: snap, cnt: `${snap} | summarize n_snap = count()` };
}
/** Spec 079 D7: the KQL test "this missing sender is listed" for the digest (alert-off classes out) and, with
 *  `withWait`, the roll call (a long-wait class only once silent ≥ its wait). '' when every class is listed. */
function listedTest(s: AppSettings, withWait: boolean): string {
  const c = classesOf(s);
  const on = CLASS_KEYS.filter((k) => c[k].alert && !(withWait && isLong(c[k].waitS)));
  const long = withWait ? CLASS_KEYS.filter((k) => c[k].alert && isLong(c[k].waitS)) : [];
  if (on.length === 4) return '';
  const parts = [`${CRIT_KQL} in (${on.map((k) => `"${k}"`).join(', ')})`];
  if (!on.length) parts.length = 0;
  for (const k of long) parts.push(`(${CRIT_KQL} == "${k}" and silent_min * 60 >= ${c[k].waitS})`);
  return parts.length ? parts.join(' or ') : 'false';
}
function ledgerAsset(s: AppSettings) {
  const L = s.learning;
  const daily = normalizeLoad(s.searchLoad) === 'daily';
  // Spec 079: per-class terms (wait D4, quiet and reminder D6, alerted classes D2). Four equal classes collapse to
  // today's constants, and so to today's text.
  const T = writerTerms(normalizeClasses(s.notify?.classes, { GRACE_S: Number(s.learning.GRACE_S) || 0, quietM: s.notify?.quietM ?? 0, remindH: s.notify?.remindH ?? 0 }));
  const never = String(REMIND_NEVER_S);
  const rd = T.remindCase === never ? '' : T.remindCase;
  // Grace before alerting (Settings → Setup → Search): an asset opens only once it has stayed silent GRACE_S past its
  // tolerance: silent_s > tolerance_s + GRACE_S, with silent_s = computed_at - last_seen - 60 as body() computes it at
  // the snapshot's computed_at (the 60 is folded into the constant), so a blip that recovers sooner never opens. Only
  // the opening test uses it: an open incident still resolves as soon as the asset is back. The writer no longer
  // re-rounds silent_min (pulse_state already rounds it; the alert search coalesces it), to stay under 4000 chars.
  // Eligibility is today's alert filter (newly_missing): `state == "missing"`, which already implies live (not muted, not
  // in maintenance, not learning) and raw_state "missing", and also excludes `acked`: suppressions gate opening.
  const wc = T.waitCase;
  const waitConst = /^\d+$/.test(wc);
  const grace = waitConst ? (Number(wc) > 0 ? ` and computed_at - last_seen > todouble(tolerance_s) + ${Number(wc) + 60}` : '') : ` and computed_at - last_seen > todouble(tolerance_s) + 60 + ${wc}`;
  const allIn = T.alertIn.length === 4;
  const critFirst = !waitConst || !allIn;
  const inList = allIn ? '' : T.alertIn.length ? ` and criticality in (${T.alertIn.map((k) => `"${k}"`).join(', ')})` : ' and false';
  const { latest, snap, bare, cnt } = stateSnap(s);
  // Spec 049: quiet period per sender (notify.quietM, 0 = off and the text below is unchanged). A new incident for a
  // sender whose latest `opened` went out less than qs seconds ago is written `held` (never sent); a held incident is
  // opened once its sender is out of the quiet period and still eligible, and dropped silently if the sender is back.
  // The memory (plo) is the writer's own latest run, every row: last_opened_at, kept only inside the quiet period, so
  // `isnotnull(plo)` is the quiet test. Each row then carries last_opened_at (its notified_at when it is `opened`).
  const qs = daily ? 0 : T.maxQuietS;
  const qConst = /^\d+$/.test(T.quietCase);
  const inQuiet = qConst ? 'isnotnull(plo)' : 'now() - plo < qc';
  const outQuiet = qConst ? 'isnull(plo)' : '(isnull(plo) or now() - plo >= qc)';
  const prev = `${latestRun('pulse_ledger_asset', 'computed_at')} | where event != "none"
| join kind=leftouter (${latestRun('pulse_alert_missing', 'alerted_at')} | project incident_id, event, dl = 1) on incident_id, event
| extend pend = ${qs ? '(event in ("open", "held")) == false' : 'event != "open"'} and isnull(dl)
| where pend or event in ("open", "opened", "reminder"${qs ? ', "held"' : ''})
| project worker_group, input, asset, pe = event, po = opened_at, pt = notified_at, pl = last_seen_at_open, pc = criticality, pm = team, pend`;
  // Fast and hourly take the per-cluster counts from the stream itself (one more copy of the snapshot would not fit the
  // budget); `covered` then tests for a cluster itself, where the join's null c_n did for an empty one.
  const clusters = latest
    ? `| eventstats c_n=countif(lv), c_up=countif(lv and raw_state in ("ok", "late")) by cluster`
    : `| join kind=leftouter (${snap}
  | where isempty(cluster) == false | extend lv = ${live}
  | summarize c_n=countif(lv), c_up=countif(lv and raw_state in ("ok", "late")) by cluster) on cluster`;
  return `${snap}
| extend lv = ${live}
| eventstats s_live=countif(lv), s_missing=countif(lv and raw_state == "missing") by worker_group, input
${clusters}
| extend collective = s_live >= ${L.SRC_MIN} and s_missing >= ${L.SRC_PCT} * s_live
| extend covered = ${latest ? 'isempty(cluster) == false' : 'isnotnull(c_n)'} and c_n > 0 and c_up * 100 >= coalesce(todouble(cluster_min), 50) * c_n
${critFirst ? `| extend criticality = ${CRIT_KQL}\n` : ''}| extend miss = (raw_state in ("ok", "late")) == false, elig = state == "missing" and (collective or covered) == false${inList}${grace}, one = 1
| extend ${critFirst ? '' : `criticality = ${CRIT_KQL}, `}team = ${teamOr}
| join kind=leftouter (${prev}) on worker_group, input, asset${qs ? `
| join kind=leftouter (${latestRun('pulse_ledger_asset', 'computed_at')} | where last_opened_at > now() - ${qs} | project worker_group, input, asset, plo = last_opened_at) on worker_group, input, asset${qConst ? '' : `\n| extend qc = ${T.quietCase}`}` : ''}
| join kind=leftouter (dataset="$vt_results" | where jobName == "pulse_ledger_asset" | ${nLed}) on one
| extend reuse = isnotnull(pe)
| extend event = case(reuse == false, iff(miss and elig, iff(n_led > 0, ${qs ? `iff(${inQuiet}, "held", "opened")` : '"opened"'}, "open"), "none"),${qs ? `
    pe == "held", iff(miss, iff(elig and ${outQuiet}, "opened", "held"), "none"),` : ''}
    pe in ("resolved", "expired"), pe, pend, iff(miss, pe, iff(pe == "opened", "none", "resolved")),
    miss == false, "resolved",${rd ? `
    now() - pt >= ${rd} and (state in ("acked", "muted", "maintenance")) == false, "reminder",` : ''} "open")
| extend opened_at = iff(reuse, po, toint(now())), last_seen_at_open = iff(reuse, pl, last_seen),
    notified_at = case(reuse == false, toint(now()), event == "reminder" and pend == false, toint(now()),${qs ? ' pe == "held" and event == "opened", toint(now()),' : ''} pt)
${gone(cnt, prev, latest ? `${bare} | project worker_group, input, asset` : snap, 'worker_group, input, asset', 'worker_group, input, asset, criticality = pc, team = pm', qs > 0, s.dataset)}
| extend incident_id = strcat("pulse:asset:", worker_group, ":", input, ":", asset, ":", tostring(opened_at)), computed_at = now()${qs ? ', last_opened_at = iff(event == "opened", notified_at, plo)' : ''}`;
}
/** Spec 030 §1, source kind: keyed on worker_group, input (asset empty); delivery is pulse_alert_source_down.
 *  crit_min / teams aggregate the currently missing assets only, so a recovered source has none. A reused row (open,
 *  resolved, reminder, a retried event) keeps the values its incident opened with (pc / pm), as the expired branch
 *  does: spec §3, routes match every lifecycle row "because the row keeps the asset's criticality and team", so a P1
 *  or team route that got `opened` also gets `resolved` (and PagerDuty Events v2 auto-resolves). */
function ledgerSource(s: AppSettings) {
  const L = s.learning;
  // Spec 079 D7: a source is not one class, so its reminder uses the largest remindH of the four.
  const rh = Math.max(...CLASS_KEYS.map((k) => classesOf(s)[k].remindH));
  const { bare, cnt } = stateSnap(s);
  const prev = `${latestRun('pulse_ledger_source', 'computed_at')} | where event != "none"
| join kind=leftouter (${latestRun('pulse_alert_source_down', 'alerted_at')} | project incident_id, event, dl = 1) on incident_id, event
| extend pend = event != "open" and isnull(dl)
| where pend or event in ("open", "opened", "reminder")
| project worker_group, input, pe = event, po = opened_at, pt = notified_at, pl = last_seen_at_open, pc = crit_min, pm = teams, pend`;
  const ents = `${bare}
| extend lv = ${live}
| extend lm = lv and raw_state == "missing"
| extend missing_asset = iff(lm, ${LABEL_KQL}, null), crit_n = iff(lm, toint(${CRIT_KQL}), null), team_n = iff(lm, ${teamOr}, null)
| summarize s_live=countif(lv), s_missing=countif(lm), last_seen=max(last_seen),
            missing_list=values(missing_asset), crit_min=min(crit_n), teams=values(team_n) by worker_group, input
| extend pct = round(100.0 * s_missing / s_live, 0), asset = ""
| extend elig = s_live >= ${L.SRC_MIN} and s_missing >= ${L.SRC_PCT} * s_live
| extend raw_state = iff(elig, "missing", "ok"), state = raw_state, miss = elig, one = 1`;
  return `${ents}
| join kind=leftouter (${prev}) on worker_group, input
| join kind=leftouter (dataset="$vt_results" | where jobName == "pulse_ledger_source" | ${nLed}) on one
| extend reuse = isnotnull(pe)
| extend event = case(reuse == false, iff(miss and elig, iff(n_led > 0, "opened", "open"), "none"),
    pe in ("resolved", "expired"), pe, pend, iff(miss, pe, iff(pe == "opened", "none", "resolved")),
    miss == false, "resolved",${rh > 0 ? `
    now() - pt >= ${rh * 3600}, "reminder",` : ''} "open")
| extend opened_at = iff(reuse, po, toint(now())), last_seen_at_open = iff(reuse, pl, last_seen),
    notified_at = case(reuse == false, toint(now()), event == "reminder" and pend == false, toint(now()), pt),
    crit_min = iff(reuse, toint(pc), crit_min), teams = iff(reuse, pm, teams)
${gone(cnt, prev, `${bare} | summarize n_e = count() by worker_group, input`, 'worker_group, input', 'worker_group, input, crit_min = pc, teams = pm', false, s.dataset)}
| extend asset = "", incident_id = strcat("pulse:source:", worker_group, ":", input, "::", tostring(opened_at)), computed_at = now()`;
}
export function ledgerQuery(s: AppSettings, kind: 'asset' | 'source'): string {
  return kind === 'asset' ? ledgerAsset(s) : ledgerSource(s);
}

/** Digest columns (029 contract in routes.ts ALERT_COLUMNS.digest). A digest is a summary, not a lifecycle
 *  event: no state, event, or incident_id. teams_j is ",a,b," so a route can match one team exactly with contains_cs. */
const groupedColumns = (kind: 'digest', base: string) => `
| extend crit_min = coalesce(crit_min, 3)
| extend teams_l = ${unjson('teams')}
| extend teams_j = strcat(",", teams_l, ","), severity = case(crit_min == 1, "critical", crit_min == 2, "error", crit_min == 3, "warning", "info")
| extend input_s = ${san('input', 32)}, input_u = substring(url_encode(input), 0, 96), worker_group_s = ${san('worker_group', 32)},
         teams_s = ${san(listText('teams'), 48)}, missing_s = ${san(listText('missing_list'), 160)}
| project-away teams_l${runSummary(kind, false, base)}`;
function alertSourceDown(s: AppSettings) {
  const feed = alertFeed('source', 'pulse_alert_source_down', readerFreshS(s));
  return `${feed}
| extend s_live = coalesce(toint(s_live), 0), s_missing = coalesce(toint(s_missing), 0)
| extend pct = iff(s_live > 0, round(100.0 * s_missing / s_live, 0), 0)
| extend crit_min = coalesce(crit_min, 3)
| extend teams_l = ${unjson('teams')}
| extend teams_j = strcat(",", teams_l, ","), severity = case(crit_min == 1, "critical", crit_min == 2, "error", crit_min == 3, "warning", "info")
| extend input_s = ${san('input', 32)}, input_u = substring(url_encode(input), 0, 96), worker_group_s = ${san('worker_group', 32)},
         teams_s = ${san(listText('teams'), 48)}, missing_s = ${san(listText('missing_list'), 160)}
${alertState}
| extend incident_id_s = ${san('incident_id', 140)}${lifecycleColumns('source_down', windowH(s))}
| project-away teams_l${runSummary('source_down', false, feed)}`;
}
/** Spec 051 D3: how old a pulse_state run the digest may read — the load's freshS (same as the ledger writers).
 *  Spec 081 D4: on sixhourly the digest runs at 15 <rollCall.hour> but pulse_state only at 5 0,6,12,18, so the newest
 *  run can be up to one period old: the window is one period plus freshS (21600 + 1800 = 23400 s). The latest-run join
 *  below keeps a single run, so the wider window never double counts. */
export const digestFreshS = (s: AppSettings): number => {
  const load = normalizeLoad(s.searchLoad);
  return load === 'sixhourly' ? cadenceOf(load).everyS + freshS(load) : readerFreshS(s);
};
function digest(s: AppSettings) {
  const ok = rollupOn(s) ? '\n| where rollup_ok' : '';
  // Spec 051: on fast and hourly the window can hold two pulse_state runs (a late one and the current one, keepLastN 2);
  // summing both would double expected / missing. Keep the latest, like stateSnap. Standard is unchanged (D1).
  const load = normalizeLoad(s.searchLoad);
  // Spec 056: not an eventstats (with the sort in runSummary and a notification it fails the job): a one-row summarize joined on a constant.
  const win = `dataset="$vt_results" | where jobName == "pulse_state" | where computed_at >= now() - ${digestFreshS(s)}`;
  const latest = load === 'fast' || load === 'hourly' || load === 'sixhourly' ? ` | extend one = 1\n| join kind=inner (${win} | summarize mx = max(computed_at) | extend one = 1) on one\n| where computed_at == mx | project-away one, mx` : '';
  const lt = listedTest(s, false);
  const miss = lt ? `state == "missing" and (${lt})` : 'state == "missing"';
  const head = `${win}${latest}${ok}
| extend missing_asset = iff(${miss}, ${LABEL_KQL}, null), signal_asset = iff(signal != "", strcat(${LABEL_KQL}, " (", signal, ")"), null)
| extend crit_n = iff(${miss}, toint(${CRIT_KQL}), null), team_n = iff(${miss}, ${teamOr}, null)
| summarize expected = countif(${live}), current = countif(${live} and raw_state in ("ok", "late")), missing = countif(${miss}),
            signals = countif(signal != ""), missing_list = values(missing_asset), signal_list = values(signal_asset),
            crit_min = min(crit_n), teams = values(team_n) by worker_group, input
| where missing > 0 or signals > 0`;
  return `${head}${groupedColumns('digest', head)}
| extend signals_s = ${san(listText('signal_list'), 60)}`;
}

/** Spec 026: writes closed 5-minute buckets to the rollup dataset. Minute grain, then per bucket.
 *  Spec 052: no `sort` and no `prev()`. Cribl Search's `sort` keeps 10,000 rows without saying so, which cut the rollup to
 *  the first ~2,000 buckets on a fleet of ~85 senders (hourly) and hid every silent sender from pulse_state. The inner
 *  gap comes from which of the bucket's five minutes were active (m0..m4, see bucketGap in rollup.ts): one gap at
 *  most fits in five minutes (it needs two empty minutes between two active ones).
 *  `backfillS`: the one-off backfill over the last `backfillS` seconds. It starts at the first whole bucket inside that
 *  range, like the scheduled run, so the oldest bucket it writes is never partial.
 *  Spec 083 D6 (slotted, Every 5 / 15 minutes with a coarser group): `minute` is the row's slot, but `bucket` stays the
 *  5-minute bucket the row arrived in, `bin(_time, 300)`, never the slot start. A slot-start bucket (the top of the hour
 *  at 3600 s) falls out of the 40-minute window before the slot's heartbeat arrives, so a row after about :33 was never
 *  written, and the pulse_state cut (`bucket < CUT` vs `_time >= CUT`) no longer split rows cleanly. A slot of 900 / 3600
 *  s starts at or before its bucket, so `o` is floored at 0: the row sets f0, counts one slot and makes no inner gap. */
export const rollupQuery = (s: AppSettings, backfillS?: number) => (coarseRollup(s) ? periodRollupQuery(s, backfillS) : `${hb(s)}
${slotted(s) ? `| extend minute = bin(_time, ${SLOT}), bucket = bin(_time, 300)` :'| extend minute = bin(_time, 60), bucket = bin(_time, 300)'}
| summarize ev=sum(_value), by_=sum(bytes), lag_max=max(event_lag_s), lag_min=min(event_lag_s), src=max(asset_src), t_first=min(_time), t_last=max(_time)${slotted(s) ? `, sl=max(${SLOT})` : ''} by worker_group, input, asset, bucket, minute
| where bucket >= bin(now() - ${backfillS ?? lookbackSeconds(rwin(s).earliest)}, 300) + 300 and bucket < bin(now(), 300) - 300
| extend o = ${slotted(s) ? 'max_of(minute - bucket, 0)' : 'minute - bucket'}
| extend m0 = iff(o == 0, 1, 0), m1 = iff(o == 60, 1, 0), m2 = iff(o == 120, 1, 0), m3 = iff(o == 180, 1, 0), m4 = iff(o == 240, 1, 0)
| summarize events=sum(ev), bytes=sum(by_), first_min=min(minute), last_min=max(minute), first_s=min(t_first), last_s=max(t_last),
            f0=max(m0), f1=max(m1), f2=max(m2), f3=max(m3), f4=max(m4), max_lag_s=max(lag_max), min_lag_s=min(lag_min), asset_src=max(src)${slotted(s) ? ', slot_s=max(sl)' : ''}
          by worker_group, input, asset, bucket
| extend active_min = f0 + f1 + f2 + f3 + f4
| extend in_gap_start = case(f0 == 1 and f1 == 0 and f2 == 0 and (f3 == 1 or f4 == 1), bucket, f1 == 1 and f2 == 0 and f3 == 0 and f4 == 1, bucket + 60, null)
| extend in_gap_end = case(f0 == 1 and f1 == 0 and f2 == 0 and f3 == 1, bucket + 180, f0 == 1 and f1 == 0 and f2 == 0 and f3 == 0 and f4 == 1, bucket + 240, f1 == 1 and f2 == 0 and f3 == 0 and f4 == 1, bucket + 240, null)
| project-away f0, f1, f2, f3, f4
| extend written_at = now(), _time = bucket
| export to lake ${rollupDataset(s.dataset)}`);

/** Spec 083 D8/D10: the rollup of Every hour (15-minute buckets, `<ds>_15m`) and Every 6 hours (1-hour buckets, `<ds>_1h`).
 *  The bucket is the period, so it holds one slot: no slot flags, `in_gap_*` stay null (not written), and gaps come from
 *  bucket to bucket (first_s / last_s). `active_min` keeps its name and counts the bucket's active slots (rows are unique
 *  per slot after the first summarize). A group slot longer than the bucket (3600 s on Every hour) is in several buckets
 *  when its worker processes' heartbeats arrive apart; rollupHead counts it once by its slot start (T10). Upper bound: every closed bucket, `bucket < bin(now(), span)`, not Standard's one
 *  bucket of slack: with a 1-hour bucket that slack would leave the newest bucket 2 h old at pulse_state time, past the
 *  lag limit. A late row is still covered: earliest -130m writes each bucket in two runs and the readers keep the max. */
function periodRollupQuery(s: AppSettings, backfillS?: number): string {
  const sp = spanOf(s);
  return `${hb(s)}
| extend minute = bin(_time, ${SLOT}), bucket = bin(_time, ${sp})
| summarize ev=sum(_value), by_=sum(bytes), lag_max=max(event_lag_s), lag_min=min(event_lag_s), src=max(asset_src), t_first=min(_time), t_last=max(_time), sl=max(${SLOT}) by worker_group, input, asset, bucket, minute
| where bucket >= bin(now() - ${backfillS ?? lookbackSeconds(rwin(s).earliest)}, ${sp}) + ${sp} and bucket < bin(now(), ${sp})
| summarize events=sum(ev), bytes=sum(by_), first_min=min(minute), last_min=max(minute), first_s=min(t_first), last_s=max(t_last),
            active_min=count(), max_lag_s=max(lag_max), min_lag_s=min(lag_min), asset_src=max(src), slot_s=max(sl)
          by worker_group, input, asset, bucket
| extend written_at = now(), _time = bucket
| export to lake ${rollupDs(s)}`;
}

/** A saved-search definition. `cron` and `enabled` come from cadenceOf(s.searchLoad). A search the load turns off
 *  (null cron) keeps the Standard cron as a placeholder and carries `enabled: false`; one the load runs leaves
 *  `enabled` out (= enabled), so the Standard output stays byte-identical to the pre-033 one. */
export type SavedSearchDef = {
  id: SavedId | 'pulse_alert_long_silence'; cron: string; enabled?: false; earliest?: string; latest?: string; notify: boolean; desc: string; query: string; message?: string;
};
const STANDARD = cadenceOf('standard');
const sched = (c: Cadence, id: SavedId): { cron: string; enabled?: false } => {
  const cron = c.crons[id];
  return cron ? { cron } : { cron: STANDARD.crons[id] ?? '', enabled: false };
};

/* ---------- spec 033 §4: the roll call (daily period only) ---------- */
/** The roll call's missing list is cut at this many characters (at a comma), then " +N more". Cribl Search has no
 *  array_* functions (array_sort_asc, array_slice, array_length, strcat_array, pack_array: "Unknown Kusto scalar
 *  function", 2026-11-22), so the list is the values() JSON as text (unjson), like the digest's. Its order is values()'s. */
export const ROLL_CALL_LIST_CHARS = 1500;
/** The roll call's scan window: max(LOOKBACK, 25 h), as a saved-search `earliest`. */
export const rollCallEarliest = (s: AppSettings) => lookbackSeconds(s.learning.LOOKBACK) > 25 * 3600 ? s.learning.LOOKBACK : '-25h';

/** Spec 083 R3: the roll call names no rollup dataset, and no `_1h` name at all (a `_1h` reads as `<ds>_1h`), so its
 *  last-hour columns are `events_hour` / `value_hour` (toEntity reads events_hour when events_1h is absent). */
const rollCallNames = (q: string) => q.replace(/\bevents_1h\b/g, 'events_hour').replace(/\bvalue_1h\b/g, 'value_hour');
/** Spec 084 D11: "seen today". The raw window (rollCallEarliest) plus the known senders of `<ds>_seen` (bounded
 *  SEEN_READ_S, read inside the head's union, never first and never cut by periodSince), through one body: the same
 *  maintenance fold, overrides and inventory lookups for both. Per sender:
 *  - seen (state "ok"): a heartbeat in the last 24 h; `is_new` when it is not a known sender yet and `_seen` holds
 *    any sender (on the first run nobody is new);
 *  - not seen today (state "not_seen"): a known sender (kept ROLL_CALL_FORGET_D days) with none, with its last_seen;
 *  - maintenance, muted and acked suppress as before (body's state). No late, delayed, skew or low volume: signal "".
 *  Spec 079 D7: the missing list and n_missing keep the alerted classes only (listedTest, a long wait once silent_min
 *  reaches it). Reads no $vt_results and exports nothing (T0-1: an export keeps no $vt_results for the pages). */
export const rollCallQuery = (s: AppSettings): string => {
  const raw = { ...s, rollup: 'off' as const, searchLoad: 'daily' as const };
  const forgetS = ROLL_CALL_FORGET_D * 86400;
  const known = `${seenReadClause(s.dataset)}
  | summarize k_last = max(last_seen) by worker_group, input, asset
  | where now() - k_last <= ${forgetS}`;
  const rt = listedTest(s, true);
  const rcMiss = rt ? `state == "not_seen" and (${rt})` : 'state == "not_seen"';
  return rollCallNames(`${body(raw, known)}
| extend seen = isnotnull(t_last) and t_last >= now() - 86400, is_known = isnotnull(k_last)
| extend state = case(state in ("maintenance", "muted"), state, seen, "ok", ov_on and action == "ack" and last_seen <= todouble(ack_seen) + 1, "acked", "not_seen"),
         raw_state = iff(seen, "ok", "not_seen"), signal = "", newly_missing = false
| extend silent_min = round(silent_s / 60, 1), last_seen_utc = strftime(last_seen, "%Y-%m-%dT%H:%M:%SZ")
| eventstats n_known = countif(is_known)
| extend is_new = seen and is_known == false and n_known > 0
| project ${ENTITY_COLS}${slotted(raw) ? ', slot_s' : ''}, is_new
| extend is_exp = iff(state in ("ok", "not_seen", "acked"), 1, 0), is_rep = iff(state == "ok", 1, 0),
         is_miss = iff(${rcMiss}, 1, 0), missing_asset = iff(${rcMiss}, ${LABEL_KQL}, null)
| eventstats n_expected = sum(is_exp), n_reporting = sum(is_rep), n_missing = sum(is_miss), missing_names = values(missing_asset)
| extend missing_all = ${unjson('missing_names')}
| extend missing_cut = iff(strlen(missing_all) > ${ROLL_CALL_LIST_CHARS}, extract(@'^(.{0,${ROLL_CALL_LIST_CHARS}}),', 1, missing_all), missing_all)
| extend n_names = iff(isempty(missing_all), 0, countof(missing_all, ",") + 1), n_shown = iff(isempty(missing_cut), 0, countof(missing_cut, ",") + 1)
| extend missing_list = strcat(replace_regex(missing_cut, ",", ", "), iff(n_names > n_shown, strcat(" +", tostring(n_names - n_shown), " more"), ""))
| extend computed_at = now()
| project-away is_exp, is_rep, is_miss, missing_asset, missing_names, missing_all, missing_cut, n_names, n_shown`);
  // Spec 077 D3: no trailing sort. Cribl's `sort` keeps 10,000 rows silently ("applying implicit topN to sort"), so
  // a fleet past 10k senders lost rows from the snapshot. Nothing needs the order: the app sorts, the totals are
  // eventstats over every row, and the notification (on the reader below) carries no result rows.
};

/* ---------- spec 077: the roll call's notification moves onto a thin reader ---------- */
/** The reader that carries the roll-call notification. The roll call itself carries none: Cribl Search marks a
 *  scheduled job `failed` when a notification sits on a search whose summarize/eventstats emit preview signals
 *  ("Signal event received in notify pipeline function, which cannot handle previews", SEARCH-10203), and a failed
 *  job keeps no $vt_results, so the daily period never had a snapshot (org, 2026-12-09). The other periods already notify from
 *  thin $vt_results readers (spec 029), which complete. */
export const ROLL_CALL_NOTIFY = 'pulse_roll_call_notify';
/** Hours after the roll call the reader runs (one run per hour). The scheduler started the 07:00 roll call at 07:53
 *  on 2026-12-09, so one run an hour later is not enough. */
export const ROLL_CALL_NOTIFY_HOURS = 6;
/** A roll-call run older than this is never sent: a run missed for the whole window is dropped, not sent a day late. */
export const ROLL_CALL_NOTIFY_FRESH_S = (ROLL_CALL_NOTIFY_HOURS + 1) * 3600;
/** The reader keeps its own runs over the whole window, so the leftanti below always sees the run that sent. */
export const ROLL_CALL_NOTIFY_KEEP = ROLL_CALL_NOTIFY_HOURS + 2;
/** The columns the roll-call message reads (resultSet sees only the first 20, spec 057), then computed_at. */
export const ROLL_CALL_NOTIFY_COLUMNS = ['n_reporting', 'n_expected', 'n_missing', 'missing_list', 'computed_at'];

/** The reader's cron: minute+15 of the roll call, every hour for ROLL_CALL_NOTIFY_HOURS hours after it (wraps past
 *  midnight). Same tz as the roll call (savedBodyFor takes it from the cadence). */
export function rollCallNotifyCron(rollCall: { hour: number; minute?: number } | undefined): string {
  const h = rollCall?.hour ?? 6;
  const m0 = (rollCall?.minute ?? 0) + 15;
  const carry = m0 >= 60 ? 1 : 0;
  const hours = Array.from({ length: ROLL_CALL_NOTIFY_HOURS }, (_, i) => (h + 1 + i + carry) % 24);
  return `${m0 % 60} ${hours.join(',')} * * *`;
}

/** One row of the newest roll-call run this reader has not sent yet: no summarize, no eventstats (no preview signal
 *  reaches the notify function). The leftanti on its own runs makes each roll-call run send once, whichever hourly
 *  run sees it first. Without allClear only a run with missing senders gives a row (the notification's condition). */
export const rollCallNotifyQuery = (allClear = false): string =>
  `dataset="$vt_results" | where jobName == "pulse_roll_call"
| where todouble(computed_at) >= now() - ${ROLL_CALL_NOTIFY_FRESH_S}${allClear ? '' : '\n| where todouble(n_missing) > 0'}
| join kind=leftanti (dataset="$vt_results" | where jobName == "${ROLL_CALL_NOTIFY}" | project computed_at) on computed_at
| take 1
| project ${ROLL_CALL_NOTIFY_COLUMNS.join(', ')}`;

/** The reader's saved-search definition (daily period only), in the shape savedBodyFor takes. */
export const rollCallNotifySearch = (s: AppSettings) => ({
  id: ROLL_CALL_NOTIFY, desc: 'Pulse roll call notification: sends the newest roll call once (spec 077)',
  query: rollCallNotifyQuery(!!s.rollCall?.allClear), cron: rollCallNotifyCron(s.rollCall), earliest: `-${ROLL_CALL_NOTIFY_FRESH_S / 3600 + 1}h`, latest: 'now',
  keepLastN: ROLL_CALL_NOTIFY_KEEP,
});

/** The roll call notification message (resultSet[0] carries the totals). */
/** Spec 084 D11: "seen today", no signals (Once a day has no late, delayed, skew or low volume). */
export const ROLL_CALL_MESSAGE = 'Pulse roll call: {{resultSet[0].n_reporting}} of {{resultSet[0].n_expected}} seen today, {{resultSet[0].n_missing}} not seen: {{resultSet[0].missing_list}}.';
export const rollCallMessage = (r: { n_reporting: number; n_expected: number; n_missing: number; missing_list: string }) =>
  `Pulse roll call: ${r.n_reporting} of ${r.n_expected} seen today, ${r.n_missing} not seen: ${r.missing_list || 'none'}.`;

/** Spec 079 D5 / §3: the long-silence search. Reads `<dataset>_5m` over 7 days (earliest '-7d') and alerts the senders of
 *  an alerted long-wait class that stayed silent past their wait. Its own previous run ($vt_results) is the dedupe:
 *  `opened` once per silence, `reminder` every remindH of the class, `back` when the sender is back (or suppressed),
 *  `open` to carry the state. With no previous run of its own (n_led = 0) the only event is `open` (seeding, Q5).
 *  Every sender of the 7-day rollup gets a row on every run, `none` when it does not qualify (opened_at set), as the
 *  asset writer does: a run that dropped them wrote zero rows on a quiet fleet, and two quiet runs (keepLastN 2) brought
 *  n_led back to 0, so the next long silence was seeded `open` and never announced. The route searches never pass `none`.
 *  056: no eventstats and no sort; the latest previous run comes from a one-row summarize joined on a constant.
 *  criticality stays a string (CRIT_KQL, and in the `by`: max() turned it into a number in T0). */
export function longSilence(s: AppSettings): string {
  const c = classesOf(s);
  const never = String(REMIND_NEVER_S);
  const longs = CLASS_KEYS.filter((k) => c[k].alert && isLong(c[k].waitS));
  const pick = (f: (k: (typeof CLASS_KEYS)[number]) => number, dflt: string) =>
    longs.length ? `case(${longs.map((k) => `criticality == "${k}", ${f(k)}`).join(', ')}, ${dflt})` : dflt;
  const w = pick((k) => c[k].waitS, never);
  const rem = pick((k) => (c[k].remindH > 0 ? c[k].remindH * 3600 : REMIND_NEVER_S), never);
  const job = 'pulse_alert_long_silence';
  const prevAll = `dataset="$vt_results" | where jobName == "${job}"`;
  const cols = 'worker_group, input, asset, criticality, team, severity, state, event, silent_d, silent_min, tolerance_s, opened_at, notified_at, incident_id, incident_id_s, asset_s, asset_u, input_s, worker_group_s, team_s, alerted_at';
  const prevOpen = `${prevAll} | extend one = 1
  | join kind=inner (${prevAll} | summarize mx = max(alerted_at) | extend one = 1) on one
  | where alerted_at == mx and event in ("open", "opened", "reminder")`;
  // Spec 083 T2: with periodSince = P the rollup is read from P on (savedSearches), so a sender silent since before P
  // has no row and its open incident would be dropped (and opened again, notified, once P is cleared). Carry each such
  // incident forward as `open` (never routed) until the count catches up. Without periodSince the text is unchanged.
  // T5: the carry ends on the clock, 26 h (HOLD_S) after P, even when no later deploy clears P.
  const p = sinceOn(s);
  const hold = p !== undefined ? `
| union (${prevOpen}
  | where now() - ${p} < ${HOLD_S}
  | join kind=leftanti (dataset="${rollupDs(s)}" | where _time >= ${s.periodSince} | summarize by worker_group, input, asset) on worker_group, input, asset
  | extend event = "open", state = "resolved", alerted_at = now()
  | project ${cols})` : '';
  return `dataset="${rollupDs(s)}"
| summarize last_seen = max(last_s) by worker_group, input, asset
| lookup pulse_assets.csv on asset
| extend criticality = ${CRIT_KQL}, team = ${teamOr}
| extend w = ${w}, rem = ${rem}, silent_s = now() - last_seen, one = 1
| join kind=leftouter (${prevOpen}
  | project worker_group, input, asset, pe = event, po = opened_at, pt = notified_at) on worker_group, input, asset
| join kind=leftouter (${prevAll} | summarize n_led = countif(isnotnull(opened_at)) | extend one = 1) on one
| lookup pulse_overrides.csv on input, asset
| extend ov_on = isnotnull(action) and action != "none" and (isnull(until_s) or todouble(until_s) <= 0 or todouble(until_s) > now())
| extend mw_sc = split("1,2,3", ",")
| mv-expand mw_sc
| extend mw_key = case(mw_sc == "3", strcat("i:", worker_group, "|", input), mw_sc == "2", strcat("g:", worker_group), "*")
| lookup pulse_maintenance.csv on mw_key
| extend mw_on = isnotnull(mw_start) and now() >= todouble(mw_start) and now() < todouble(mw_end)
| summarize mw = max(iff(mw_on, 1, 0)) by worker_group, input, asset, criticality, team, last_seen, silent_s, w, rem, pe, po, pt, n_led, muted = iff(ov_on and action in ("mute", "retire"), 1, 0)
| extend event = case(silent_s <= w or mw == 1 or muted == 1, iff(isnull(pe), "none", "back"), isnull(pe), iff(n_led > 0, "opened", "open"), now() - pt >= rem, "reminder", "open")
| extend opened_at = iff(isnull(pe), toint(now()), po), notified_at = iff(event == "open" and isnotnull(pt), pt, toint(now())), silent_d = round(silent_s / 86400, 1), silent_min = round(silent_s / 60, 0), tolerance_s = 0, alerted_at = now()
| extend incident_id = strcat("pulse:long:", worker_group, ":", input, ":", asset, ":", tostring(opened_at))
| extend severity = case(criticality == "1", "critical", criticality == "2", "error", criticality == "3", "warning", "info"), state = iff(event in ("opened", "reminder"), "firing", "resolved")
| extend asset_s = ${san('asset', 76)}, asset_u = substring(url_encode(asset), 0, 96), input_s = ${san('input', 32)}, worker_group_s = ${san('worker_group', 32)}, team_s = ${san('team', 32)}, incident_id_s = ${san('incident_id', 100)}
| project ${cols}${hold}`;
}
const LONG_SILENCE_CRON = '13 * * * *';

/** D13: with settings.periodSince = P, a search that reads a Pulse dataset gets `| where _time >= P` right after the
 *  dataset clause (raw or rollup; never `bucket >= P`). The rollup-freshness join (it needs the oldest bucket) is left
 *  alone. P is cleared by periodSinceFor after 26 h, so it is only ever newer than the searches' windows. */
const withPeriodSince = (query: string, ds: string[], p: number): string => {
  const names = ds.map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(`(^|[^\\w])((?:join[^\\n(]*\\()?)(dataset="(?:${names})"[^\\n]*)\\n(\\s*)\\|`, 'g');
  return query.replace(re, (m, pre: string, join: string, clause: string, ind: string) =>
    join ? m : `${pre}${clause}\n${ind}| where _time >= ${p}\n${ind}|`);
};

/* ---------- spec 084 D11b: pulse_seen, the daily 30-day memory of who has ever sent ---------- */
/** The latest run of the period's snapshot job, unioned with the bounded _seen read (a union, never first: T0-2), one row
 *  per sender with its earliest first_seen and latest last_seen. A new sender takes first_seen = last_seen. Senders silent
 *  more than ROLL_CALL_FORGET_D days drop out. Reads no heartbeat dataset. */
export const seenQuery = (s: AppSettings): string => {
  const job = cadence(s).snapshotJob;
  return `${latestRun(job, 'computed_at')}
| where isnotnull(last_seen)
| project worker_group, input, asset, first_seen = last_seen, last_seen
| union (${seenReadClause(s.dataset)}
  | project worker_group, input, asset, first_seen, last_seen)
| summarize first_seen = min(first_seen), last_seen = max(last_seen) by worker_group, input, asset
${SEEN_RETIRE_KQL}
| where now() - last_seen <= ${ROLL_CALL_FORGET_D * 86400}
| extend run_at = now()
| export to lake ${seenDataset(s.dataset)}`;
};

const baseSearches = (s: AppSettings): SavedSearchDef[] => {
  const c = cadence(s);
  const longOn = normalizeLoad(s.searchLoad) !== 'daily' && hasLongWait(classesOf(s));
  return [
    { id: 'pulse_rollup', ...sched(c, 'pulse_rollup'), earliest: rwin(s).earliest, latest: 'now', notify: false, desc: `Pulse: ${spanOf(s) === 3600 ? '1-hour' : `${spanOf(s) / 60}-minute`} rollup of the heartbeat dataset (closed buckets only)`,
      query: rollupQuery(s) },
    { id: 'pulse_state', ...sched(c, 'pulse_state'), notify: false, desc: 'Pulse: sender state snapshot, read by the app through $vt_results',
      query: `${entityQuery(s)}${stateFlag(s)}\n| extend computed_at = now()` },
    { id: 'pulse_ledger_asset', ...sched(c, 'pulse_ledger_asset'), notify: false, desc: 'Pulse: incident ledger for senders (spec 030 F1)',
      query: ledgerQuery(s, 'asset') },
    { id: 'pulse_ledger_source', ...sched(c, 'pulse_ledger_source'), notify: false, desc: 'Pulse: incident ledger for sources (spec 030 F1)',
      query: ledgerQuery(s, 'source') },
    { id: 'pulse_alert_missing', ...sched(c, 'pulse_alert_missing'), notify: true, desc: 'Pulse alert: a sender stopped sending (once per incident)',
      query: alertMissing(s),
      message: 'Pulse [P{{resultSet[0].criticality}} {{resultSet[0].team}}]: {{resultSet[0].asset}} stopped sending to {{resultSet[0].input}} ({{resultSet[0].worker_group}}). Silent {{resultSet[0].silent_min}} min; learned tolerance {{resultSet[0].tolerance_s}} s.' },
    { id: 'pulse_alert_source_down', ...sched(c, 'pulse_alert_source_down'), notify: true, desc: 'Pulse alert: most senders of a source went silent together (one alert, not one per sender)',
      query: alertSourceDown(s),
      message: 'Pulse: {{resultSet[0].input}} ({{resultSet[0].worker_group}}) lost {{resultSet[0].s_missing}} of {{resultSet[0].s_live}} senders at once. Check the source, its forwarder or the network before the hosts. Missing: {{resultSet[0].missing_list}}.' },
    { id: 'pulse_source_digest', ...sched(c, 'pulse_source_digest'), notify: true, desc: 'Pulse digest: sources with missing senders or data-quality signals',
      query: digest(s),
      message: 'Pulse digest: {{resultSet[0].input}} has {{resultSet[0].current}}/{{resultSet[0].expected}} senders reporting. Missing: {{resultSet[0].missing_list}}. Signals: {{resultSet[0].signal_list}}.' },
    { id: 'pulse_seen' as const, ...sched(c, 'pulse_seen'), earliest: '-1h', latest: 'now', notify: false, desc: 'Pulse: the 30-day memory of senders (first and last seen), read by the roll call',
      query: seenQuery(s) },
    ...(longOn ? [{ id: 'pulse_alert_long_silence' as const, cron: LONG_SILENCE_CRON, earliest: '-7d', latest: 'now', notify: true,
      desc: 'Pulse alert: a sender of a long-wait class stayed silent past its wait (opened, reminder, back)', query: longSilence(s),
      message: 'Pulse [P{{resultSet[0].criticality}} {{resultSet[0].team}}]: {{resultSet[0].asset}} has been silent for {{resultSet[0].silent_d}} days on {{resultSet[0].input}} ({{resultSet[0].worker_group}}).' }] : []),
    ...(normalizeLoad(s.searchLoad) === 'daily' ? [{ id: 'pulse_roll_call' as const, ...sched(c, 'pulse_roll_call'), earliest: rollCallEarliest(s), latest: 'now',
      // notify: its notifications live on the reader, pulse_roll_call_notify (spec 077), written in the same step.
      notify: true, desc: 'Pulse roll call: who is reporting, who is missing (once a day)', query: rollCallQuery(s), message: ROLL_CALL_MESSAGE }] : []),
  ];
};

export const savedSearches = (s: AppSettings): SavedSearchDef[] => {
  const all = baseSearches(s);
  const p = s.periodSince;
  if (typeof p !== 'number' || !Number.isFinite(p)) return all;
  const ds = [s.dataset, rollupDs(s), rollupDataset(s.dataset)];
  return all.map((d) => ({ ...d, query: withPeriodSince(d.query, ds, p) }));
};


