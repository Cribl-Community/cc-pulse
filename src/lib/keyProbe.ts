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
export type KeyOption = { rule: string; senders: number; perSlot: number; churn: number; matched: number; changing: boolean; flags: KeyFlag[] };
export type SourceKeys = { worker_group: string; input: string; events: number; slots: number; current: string; used: string;
  options: KeyOption[]; recommended?: string; why: string; srcs: SourceSrc[] };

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

/** D6 Refresh: probeQuery and probeTotalsQuery as one ad-hoc search. Each row says which half it is in `part`. */
export function listenQuery(dataset: string, startS: number, endS: number): string {
  return `${probeQuery(dataset, startS, endS)}
| extend part="probe"
| union (${probeTotalsQuery(dataset, startS, endS)}
| extend part="totals")`;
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
export function mergeTotals(totals: readonly SourceTotal[]): MergedTotal[] {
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
export function splitListenRows(rows: readonly Record<string, unknown>[]): { rows: ProbeRow[]; totals: SourceTotal[] } {
  const probe: ProbeRow[] = [];
  const totals: SourceTotal[] = [];
  for (const r of rows) {
    const base = { worker_group: str(r.worker_group), input: str(r.input), events: num(r.events) };
    if (r.part === 'totals') {
      const list = numList(r.slot_list);
      totals.push({ ...base, slots: num(r.slots), asset_src: str(r.asset_src), ...(list ? { slot_list: list } : {}) });
    }
    else if (r.part === 'probe') probe.push({ ...base, rule: str(r.rule), senders: num(r.senders), sender_slots: num(r.sender_slots),
      port_values: num(r.port_values), ip_values: num(r.ip_values) });
  }
  return { rows: probe, totals };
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

/** `keys`: today's rule per source, by sourceId (`<group>/<input>`); a plain input id is the fallback for a single group. */
export function sourceKeys(rows: ProbeRow[], totals: SourceTotal[], keys: Record<string, string>): SourceKeys[] {
  const out: SourceKeys[] = [];
  for (const t of mergeTotals(totals)) {
    const mine = rows.filter((r) => r.worker_group === t.worker_group && r.input === t.input);
    const current = keys[sourceId(t)] || keys[t.input] || 'auto';
    const rules = probeRules(current);
    for (const r of mine) if (!rules.includes(r.rule)) rules.push(r.rule);
    const options: KeyOption[] = rules.map((rule) => {
      const r = mine.find((x) => x.rule === rule);
      if (!r) return { rule, senders: 0, perSlot: 0, churn: 0, matched: 0, changing: false, flags: [] };
      const perSlot = t.slots > 0 ? r.sender_slots / t.slots : 0;
      const churn = perSlot > 0 ? r.senders / perSlot : 0;
      const flags: KeyFlag[] = [];
      if (r.senders > 0 && r.ip_values / r.senders >= 0.5) flags.push('ip');
      if (r.port_values > 0) flags.push('port');
      if (r.senders === 1 && r.events > 1000) flags.push('one-name');
      return { rule, senders: r.senders, perSlot, churn, matched: t.events > 0 ? Math.min(1, r.events / t.events) : 0,
        changing: t.slots >= 3 && churn >= CHURN_MAX, flags };
    });
    options.sort((a, b) => b.matched - a.matched || b.senders - a.senders);
    const used = t.asset_src;
    const rec = recommendKey(options, used);
    out.push({ worker_group: t.worker_group, input: t.input, events: t.events, slots: t.slots, current, used, options,
      recommended: rec.rule, why: rec.why, srcs: t.srcs });
  }
  return out.sort((a, b) => b.events - a.events);
}

export function recommendKey(options: KeyOption[], used: string): { rule?: string; why: string } {
  const ok = options.filter((o) => o.matched >= 0.95 && !o.changing && !o.flags.includes('port')
    && (!o.flags.includes('one-name') || o.rule === used));
  if (!ok.length) return { why: 'No measured key is steady. Write a rule in the Key Advisor' };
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
export function listenReady(startS: number, nowS: number, totals: SourceTotal[]): boolean {
  if (nowS - startS >= PROBE_NEXT_MIN * 60) return true;
  const sources = mergeTotals(totals);
  return sources.length > 0 && sources.every((t) => t.slots >= 2);
}
