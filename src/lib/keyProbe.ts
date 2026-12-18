// Spec 080: listen first, then choose keys. Pure module: no React, no api import.
import { AUTO, applyRule, chainOf, ipOf, type Sample } from './identity';
import { CHURN_MAX } from './census';

export const PROBE_DEFAULT_MIN = 5;
export const PROBE_EXTEND_MIN = 10;
export const PROBE_MAX_MIN = 60;
export const PROBE_SLOT_S = 60;
export const PROBE_RULES_MAX = 20;
export const PROBE_NEXT_MIN = 2;
export const PROBE_REFRESH_S = 60;

export type ProbeRow = { worker_group: string; input: string; rule: string; senders: number; events: number;
  sender_slots: number; port_values: number; ip_values: number };
/** One heartbeat totals row. probeTotalsQuery returns one per (worker_group, input, asset_src); `slot_list` is the
 *  slots that asset_src was heard in, so mergeTotals can count the source's own slots exactly. */
export type SourceTotal = { worker_group: string; input: string; events: number; slots: number; asset_src: string; slot_list?: number[] };
export type SourceSrc = { asset_src: string; events: number };
export type MergedTotal = SourceTotal & { srcs: SourceSrc[] };
export type KeyFlag = 'ip' | 'port' | 'one-name';
export type KeyOption = { rule: string; senders: number; perSlot: number; churn: number; matched: number; changing: boolean; flags: KeyFlag[];
  names: { value: string; events: number }[]; namesTop: boolean;
  /** False when the window's probe did not carry this rule (saved after listening started, or a pick). */
  measured: boolean };
export type SourceKeys = { worker_group: string; input: string; events: number; slots: number; current: string; used: string;
  options: KeyOption[]; recommended?: string; why: string; failed?: 'matched' | 'changing' | 'port' | 'one-name'; srcs: SourceSrc[]; counted: 'probe' | 'heartbeat' };
export type KeyTotal = { worker_group: string; input: string; events: number; slots: number };

const EXTRA = ['json:host', 'json:hostname', 'json:host.name'];

/** D3: the user's segments, then the auto chain, then three json: rules. No regex:, no duplicates, at most 20. */
export function probeRules(specs: string | string[]): string[] {
  const list = Array.isArray(specs) ? specs : [specs];
  const own: string[] = [];
  for (const spec of list) {
    for (const seg of chainOf(spec || '')) {
      const s = seg.trim();
      if (!s || s.startsWith('regex:') || own.includes(s)) continue;
      own.push(s);
    }
  }
  const out = own.slice(0, PROBE_RULES_MAX);
  for (const r of [...AUTO, ...EXTRA]) {
    if (out.length >= PROBE_RULES_MAX) break;
    if (!out.includes(r)) out.push(r);
  }
  return out;
}

/** Extra rules first, then the saved keys' rules, then the built-ins; no duplicates, at most 20. */
export function probeRulesFor(keys: Record<string, string>, extra: string[] = []): string[] {
  return probeRules([...extra, ...Object.values(keys)]);
}

/** `specs` are the key specs to probe (for chosen `inputs`, those sources' specs only). INPUTS is [] when none are chosen. */
export function probeVars(nowS: number, minutes: number, specs: string[], inputs?: string[]): { PULSE_PROBE_UNTIL: number; PULSE_PROBE_INPUTS: string[]; PULSE_PROBE_RULES: string[] } {
  return { PULSE_PROBE_UNTIL: nowS + Math.min(minutes, PROBE_MAX_MIN) * 60, PULSE_PROBE_INPUTS: inputs ? [...inputs] : [], PULSE_PROBE_RULES: probeRules(specs) };
}

const win = (s: number, e: number) => `_time >= ${Math.floor(s)} and _time < ${Math.ceil(e)}`;
const q = (s: string) => JSON.stringify(s);
const PORT_RE = String.raw`^(\d{1,3}(\.\d{1,3}){3}|\[[0-9a-fA-F:.]+\]):\d+$`;
const IP_RE = String.raw`^(\d{1,3}(\.\d{1,3}){3}|\[?[0-9a-fA-F:]*:[0-9a-fA-F:.]*\]?)(:\d+)?$`;

/** Two-stage summarize: per (key_value, slot), then per rule. No eventstats, no sort. */
export function probeQuery(dataset: string, startS: number, endS: number): string {
  return `dataset="${dataset}" _metric=="pulse.keyprobe" | where ${win(startS, endS)}
| extend slot = bin(_time, ${PROBE_SLOT_S}), is_port = iff(key_value matches regex ${q(PORT_RE)}, 1, 0), is_ip = iff(key_value matches regex ${q(IP_RE)}, 1, 0)
| summarize events=sum(_value), is_port=max(is_port), is_ip=max(is_ip) by worker_group, input, rule, key_value, slot
| summarize senders=dcount(key_value), events=sum(events), sender_slots=count(),
            port_values=dcountif(key_value, is_port == 1), ip_values=dcountif(key_value, is_ip == 1)
    by worker_group, input, rule`;
}

export function probeTotalsQuery(dataset: string, startS: number, endS: number): string {
  return `dataset="${dataset}" _metric=="pulse.heartbeat" | where ${win(startS, endS)}
| extend slot = bin(_time, ${PROBE_SLOT_S})
| summarize events=sum(_value) by worker_group, input, asset_src, slot
| summarize events=sum(events), slots=dcount(slot), slot_list=values(slot) by worker_group, input, asset_src`;
}

export function keyTotalsQuery(dataset: string, startS: number, endS: number): string {
  return `dataset="${dataset}" _metric=="pulse.keytotal" | where ${win(startS, endS)}
| extend slot = bin(_time, ${PROBE_SLOT_S})
| summarize events=sum(_value), slots=dcount(slot) by worker_group, input`;
}

/**
 * D6 Refresh: probeQuery and probeTotalsQuery as one ad-hoc search. Each row says which half it is in `part`.
 * Spec 088 D1 adds the names part (`part="names"`, sorted or not) unless `withNames` is false: the Listen step never
 * reads names, and the keys step leaves them out of a read that `readNames` says skips them.
 */
export function listenQuery(dataset: string, startS: number, endS: number, sorted = true, withNames = true): string {
  return `${probeQuery(dataset, startS, endS)}
| extend part="probe"
| union (${probeTotalsQuery(dataset, startS, endS)}
| extend part="totals")
| union (${keyTotalsQuery(dataset, startS, endS)}
| extend part="keytotals")${withNames ? `
| union (${namesPart(dataset, startS, endS, sorted)})` : ''}`;
}

/** Above this many key values the names sort is skipped (variant B). */
export const NAMES_SORT_MAX = 9_000;
export type NameRow = { worker_group: string; input: string; rule: string; key_value: string; events: number };

/**
 * T0-1 (specs/088-sender-keys-show-names/t0.md): set to true only once Q1 or Q2 passed on the org and Q4 cost at most
 * about 1.5× the job without names. Until then D1's fallback holds: names are read on the first read and on a manual
 * Refresh, never on the 60 s timer.
 */
export const NAMES_ON_TIMER = false;

/** D1: this many reads in a row where only the names part failed (the same job without it worked), and the names
 *  wait for a manual Refresh. One failure can be a timeout or a proxy blip, so the next read asks again. */
export const NAMES_FAIL_MAX = 2;

/**
 * D1: whether this read of the keys step asks for the names part. `first`: no names read has succeeded yet.
 * `failed`: Search rejected the last names part, so only a deliberate Refresh tries it again.
 */
export function readNames(o: { manual: boolean; first: boolean; failed: boolean }, onTimer: boolean = NAMES_ON_TIMER): boolean {
  if (o.manual) return true;
  if (o.failed) return false;
  return o.first || onTimer;
}

/** D1: the names each key found, at most 3 per (worker_group, input, rule), most events first when sorted. */
export function namesPart(dataset: string, startS: number, endS: number, sorted: boolean): string {
  return `dataset="${dataset}" _metric=="pulse.keyprobe" | where ${win(startS, endS)}
| summarize events=sum(_value) by worker_group, input, rule, key_value${sorted ? '\n| sort by events desc' : ''}
| dedup num_duplicates=3 by worker_group, input, rule
| project worker_group, input, rule, key_value, events
| extend part="names"`;
}

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const str = (v: unknown) => (v == null ? '' : String(v));
/** A values() column: an array, or its JSON text (Search may return either). */
const numList = (v: unknown): number[] | undefined => {
  let a: unknown = v;
  if (typeof v === 'string') {
    try { a = JSON.parse(v); } catch { a = v.split(','); }
  }
  if (!Array.isArray(a)) return undefined;
  return a.map((x) => String(x).trim()).filter(Boolean).map(Number).filter(Number.isFinite);
};

/**
 * D8: one total per source. Under `auto` one source resolves to several asset_src values (host for some events,
 * syslog or ip for others), and probeTotalsQuery returns one row for each. Events add up; slots are the slots the
 * source was heard in at all (the union of each row's slot_list, at least the largest row's slots); asset_src is the
 * one that names the most events (the rule used today), and `srcs` lists every one by events.
 */
export function mergeTotals(totals: readonly SourceTotal[], keyTotals: readonly KeyTotal[] = []): (MergedTotal & { counted: 'probe' | 'heartbeat' })[] {
  const merged = mergeHeartbeat(totals);
  const out: (MergedTotal & { counted: 'probe' | 'heartbeat' })[] = merged.map((t) => ({ ...t, counted: 'heartbeat' as const }));
  for (const k of keyTotals ?? []) {
    const hit = out.find((t) => t.worker_group === k.worker_group && t.input === k.input);
    if (hit) { hit.events = num(k.events); hit.slots = num(k.slots); hit.counted = 'probe'; }
    else out.push({ worker_group: k.worker_group, input: k.input, events: num(k.events), slots: num(k.slots), asset_src: '', srcs: [], counted: 'probe' });
  }
  return out;
}

function mergeHeartbeat(totals: readonly SourceTotal[]): MergedTotal[] {
  type Acc = { t: MergedTotal; slotSet: Set<number> };
  const by = new Map<string, Acc>();
  for (const r of totals ?? []) {
    const key = `${r.worker_group}\u0000${r.input}`;
    let a = by.get(key);
    if (!a) {
      a = { t: { worker_group: r.worker_group, input: r.input, events: 0, slots: 0, asset_src: '', srcs: [] }, slotSet: new Set() };
      by.set(key, a);
    }
    const events = num(r.events);
    a.t.events += events;
    a.t.slots = Math.max(a.t.slots, num(r.slots));
    for (const s of r.slot_list ?? []) a.slotSet.add(s);
    const src = a.t.srcs.find((x) => x.asset_src === r.asset_src);
    if (src) src.events += events;
    else a.t.srcs.push({ asset_src: r.asset_src, events });
  }
  return [...by.values()].map(({ t, slotSet }) => {
    const srcs = [...t.srcs].sort((x, y) => y.events - x.events);
    const slot_list = [...slotSet].sort((x, y) => x - y);
    return { ...t, slots: Math.max(t.slots, slot_list.length), asset_src: srcs[0]?.asset_src ?? '', srcs,
      ...(slot_list.length ? { slot_list } : {}) };
  });
}

/** Splits listenQuery's rows back into probe rows and source totals (Search may return numbers as strings). */
export function splitListenRows(rows: readonly Record<string, unknown>[]): { rows: ProbeRow[]; totals: SourceTotal[]; names: NameRow[]; keyTotals: KeyTotal[] } {
  const keyTotals: KeyTotal[] = [];
  const probe: ProbeRow[] = [];
  const totals: SourceTotal[] = [];
  const names: NameRow[] = [];
  for (const r of rows) {
    if (r.part === 'names') {
      names.push({ worker_group: str(r.worker_group), input: str(r.input), rule: str(r.rule), key_value: str(r.key_value), events: num(r.events) });
      continue;
    }
    const base = { worker_group: str(r.worker_group), input: str(r.input), events: num(r.events) };
    if (r.part === 'keytotals') {
      keyTotals.push({ ...base, slots: num(r.slots) });
      continue;
    }
    if (r.part === 'totals') {
      const list = numList(r.slot_list);
      totals.push({ ...base, slots: num(r.slots), asset_src: str(r.asset_src), ...(list ? { slot_list: list } : {}) });
    }
    else if (r.part === 'probe') probe.push({ ...base, rule: str(r.rule), senders: num(r.senders), sender_slots: num(r.sender_slots),
      port_values: num(r.port_values), ip_values: num(r.ip_values) });
  }
  return { rows: probe, totals, names, keyTotals };
}

export function examplesQuery(dataset: string, input: string, rule: string, startS: number, endS: number): string {
  return `dataset="${dataset}" _metric=="pulse.keyprobe" | where ${win(startS, endS)} and input == ${q(input)} and rule == ${q(rule)}
| summarize events=sum(_value) by key_value
| top 5 by events`;
}

export function probeSamplesQuery(dataset: string, input: string, startS: number, endS: number): string {
  return `dataset="${dataset}" _metric=="pulse.keysample" | where ${win(startS, endS)} and input == ${q(input)}
| take 25`;
}

/** D14: an empty after-pack capture of a sending source, and no probe samples either. */
export function noAfterPackText(pack: string): string {
  return `Pulse can't sample this source after pack ${pack}. Measure keys (5 min) to get samples from where Pulse runs.`;
}

/** D14: the source is sending when any of its senders is still heard (not missing, not muted). */
export function sourceSending(list: readonly { state: string }[]): boolean {
  return list.some((e) => e.state !== 'missing' && e.state !== 'muted');
}

/** Search and Pulse columns on a `pulse.keysample` row that are not the event's own fields. */
const PROBE_SAMPLE_DROP = new Set(['_raw', '_time', '_metric', '_value', 'worker_group', 'input', 'raw_sample', 'fields_json',
  'src_ip', 'cribl_breaker', 'cribl_pipe', 'dataset']);

/**
 * D5b/D14: one `probeSamplesQuery` row as a Key Advisor sample. The row is the raw event (`_raw` cut at 2 KB, plus
 * the event's own fields at top level). `raw_sample` / `fields_json` are read when present (old sample shape).
 */
export function sampleFromProbeRow(row: Record<string, unknown>): Sample {
  const raw = typeof row._raw === 'string' ? row._raw : row.raw_sample != null ? String(row.raw_sample) : '';
  let fields: Record<string, unknown> = {};
  if (typeof row.fields_json === 'string' && row.fields_json) {
    try {
      const parsed: unknown = JSON.parse(row.fields_json);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) fields = { ...(parsed as Record<string, unknown>) };
    } catch { /* fall through to top-level fields */ }
  }
  for (const [k, v] of Object.entries(row)) {
    if (k.startsWith('__') || PROBE_SAMPLE_DROP.has(k) || k in fields || v === undefined) continue;
    fields[k] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
  }
  const port = row.__srcIpPort;
  const src_ip = row.src_ip != null && row.src_ip !== ''
    ? String(row.src_ip)
    : port != null ? ipOf(port) : '';
  return { raw, fields, src_ip };
}

/** One source's id across worker groups: the same input id (e.g. syslog:in_syslog) exists on every group, so key
 *  choices, picks and today's rules are keyed by `<group>/<input>`, never by the input alone. */
export const sourceId = (s: { worker_group: string; input: string }): string => `${s.worker_group}/${s.input}`;

/** Spec 090 B3: the window's probed rules as a table read counts them. A rule picked in Setup's drawer that the window
 *  had not probed (`pending`, by group) stays *Not measured yet* even once probeRulePlan records it in `rules`, until a
 *  read has probe rows for it in its group: the probe measures it only from the minute after the deploy. */
/** Counted from "Use this rule": the commit and deploy take up to a minute, then the probe needs a minute of events. */
export const PENDING_GRACE_S = 180;
export const pendingKey = (group: string, rule: string) => `${group}\u0000${rule}`;
export function probedRules(rules: Record<string, string[]> | undefined, pending: Record<string, string[]>,
  rows: readonly { worker_group: string; rule: string }[],
  /** Review fix: when each pending rule was deployed (pendingKey → epoch s). A rule the probe has carried for
   *  PENDING_GRACE_S with no row names nothing: it counts as measured, so the step says it found no name
   *  instead of "Not measured yet" for ever. */
  o: { since?: Record<string, number>; nowS?: number } = {}): Record<string, string[]> | undefined {
  if (!rules) return undefined;
  const out: Record<string, string[]> = { ...rules };
  const nowS = o.nowS ?? Math.floor(Date.now() / 1000);
  const waited = (g: string, r: string) => { const at = o.since?.[pendingKey(g, r)]; return at !== undefined && nowS - at >= PENDING_GRACE_S; };
  for (const [g, list] of Object.entries(pending)) {
    const wait = list.filter((r) => !rows.some((x) => x.worker_group === g && x.rule === r) && !waited(g, r));
    if (wait.length && out[g]) out[g] = out[g].filter((r) => !wait.includes(r));
  }
  return out;
}

/** `keys`: today's rule per source, by sourceId (`<group>/<input>`); a plain input id is the fallback for a single group. */
export function sourceKeys(rows: ProbeRow[], totals: SourceTotal[], keys: Record<string, string>,
  names: readonly NameRow[] = [], namesTop = true, extra: { keyTotals?: readonly KeyTotal[]; probed?: Record<string, string[]>; picks?: Record<string, string> } = {}): SourceKeys[] {
  const out: SourceKeys[] = [];
  for (const t of mergeTotals(totals, extra.keyTotals ?? [])) {
    const mine = rows.filter((r) => r.worker_group === t.worker_group && r.input === t.input);
    const current = keys[sourceId(t)] || keys[t.input] || 'auto';
    const rules = probeRules(current);
    for (const r of mine) if (!rules.includes(r.rule)) rules.push(r.rule);
    const pick = extra.picks?.[sourceId(t)];
    if (pick && !rules.includes(pick)) rules.push(pick);
    const seen = extra.probed?.[t.worker_group];
    const options: KeyOption[] = rules.map((rule) => {
      const r = mine.find((x) => x.rule === rule);
      const measured = seen === undefined || seen.includes(rule);
      const nm = names.filter((n) => n.worker_group === t.worker_group && n.input === t.input && n.rule === rule)
        .map((n) => ({ value: n.key_value, events: num(n.events) })).sort((a, b) => b.events - a.events);
      if (!r) return { rule, senders: 0, perSlot: 0, churn: 0, matched: 0, changing: false, flags: [], names: nm, namesTop, measured };
      const perSlot = t.slots > 0 ? r.sender_slots / t.slots : 0;
      const churn = perSlot > 0 ? r.senders / perSlot : 0;
      const flags: KeyFlag[] = [];
      if (r.senders > 0 && r.ip_values / r.senders >= 0.5) flags.push('ip');
      if (r.port_values > 0) flags.push('port');
      if (r.senders === 1 && r.events > 1000) flags.push('one-name');
      return { rule, senders: r.senders, perSlot, churn, matched: t.events > 0 ? Math.min(1, r.events / t.events) : 0,
        changing: t.slots >= 3 && churn >= CHURN_MAX, flags, names: nm, namesTop, measured };
    });
    options.sort((a, b) => b.matched - a.matched || b.senders - a.senders);
    const used = t.asset_src;
    const rec = recommendKey(options, used);
    out.push({ worker_group: t.worker_group, input: t.input, events: t.events, slots: t.slots, current, used, options, counted: t.counted,
      recommended: rec.rule, why: rec.why, ...(rec.failed ? { failed: rec.failed } : {}), srcs: t.srcs });
  }
  return out.sort((a, b) => b.events - a.events);
}

export type KeyFailed = 'matched' | 'changing' | 'port' | 'one-name';

/** The first 080 D9 rule a key fails, in order: under 95 %, names change, carries a port, one name for every event. */
function failedRule(o: KeyOption, used: string): KeyFailed | undefined {
  if (o.matched < 0.95) return 'matched';
  if (o.changing) return 'changing';
  if (o.flags.includes('port')) return 'port';
  if (o.flags.includes('one-name') && o.rule !== used) return 'one-name';
  return undefined;
}

export function recommendKey(all: KeyOption[], used: string): { rule?: string; why: string; failed?: KeyFailed } {
  const options = all.filter((o) => o.measured !== false);
  const ok = options.filter((o) => failedRule(o, used) === undefined);
  if (!ok.length) {
    const best = [...options].sort((a, b) => b.matched - a.matched || b.senders - a.senders)[0];
    const failed = best ? failedRule(best, used) : undefined;
    return { why: 'No measured key is steady. Write a rule in the Key Advisor', ...(failed ? { failed } : {}) };
  }
  const rank = (o: KeyOption) => (o.flags.includes('ip') ? 1 : 0);
  ok.sort((a, b) => rank(a) - rank(b) || (a.rule === used ? 0 : 1) - (b.rule === used ? 0 : 1)
    || b.matched - a.matched || a.senders - b.senders);
  const best = ok[0];
  return { rule: best.rule, why: `${best.rule} names ${Math.round(best.matched * 100)} % of events and gives ${best.senders} sender${best.senders === 1 ? '' : 's'}` };
}

export function captureMismatch(samples: Sample[], options: KeyOption[]): { rule: string; capture: number; probe: number } | undefined {
  if (!samples.length) return undefined;
  for (const o of options) {
    const hit = samples.filter((s) => applyRule(o.rule, { ...s.fields, _raw: s.raw, src_ip: s.src_ip })).length;
    const capture = hit / samples.length;
    if (capture >= 0.9 && o.matched < 0.05) return { rule: o.rule, capture, probe: o.matched };
  }
  return undefined;
}

/** `choice`: the chosen rule per source, by sourceId (`<group>/<input>`); a plain input id is the fallback. */
export function sendersAfter(sources: SourceKeys[], choice: Record<string, string>): { before: number; after: number } {
  let before = 0, after = 0;
  for (const s of sources) {
    const b = s.options.find((o) => o.rule === s.used)?.senders ?? 0;
    const a = s.options.find((o) => o.rule === (choice[sourceId(s)] ?? choice[s.input] ?? s.used))?.senders ?? b;
    before += b; after += a;
  }
  return { before, after };
}

/** D6: Next is enabled after PROBE_NEXT_MIN minutes, or when every source has at least 2 slots. */
export function listenReady(startS: number, nowS: number, totals: SourceTotal[], keyTotals: readonly KeyTotal[] = []): boolean {
  if (nowS - startS >= PROBE_NEXT_MIN * 60) return true;
  const sources = mergeTotals(totals, keyTotals);
  return sources.length > 0 && sources.every((t) => t.slots >= 2);
}
