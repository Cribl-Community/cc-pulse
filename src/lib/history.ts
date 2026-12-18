import type { Row } from './api';
import type { Win } from './timescope';
import { entityKey, isLive, type Entity } from './model';
import type { Override } from './deploy';

/* Availability, incidents and flapping (spec 009), derived from the gap ledger (kql.ts gapsQuery): every silence
   longer than 2 min per entity. Nothing is stored — history is recomputed from the heartbeat each time, with each
   asset's own learned tolerance, so changing a threshold also changes what history "would have alerted". */
export type Gap = { start: number; end: number; secs: number };
export type Ledger = Record<string, Gap[]>;
const n = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);

export function toLedger(rows: Row[]): Ledger {
  const out: Ledger = {};
  for (const r of rows) (out[entityKey(String(r.worker_group), String(r.input), String(r.asset))] ??= []).push({ start: n(r.gap_start), end: n(r.gap_end), secs: n(r.gap_s) });
  for (const k in out) out[k].sort((a, b) => a.start - b.start);
  return out;
}

export type Health = { availability: number; downtime_s: number; incidents: number; longest_s: number };
const nowSec = () => Date.now() / 1000;

/** A silence's over-tolerance part [start+tol, end] clipped to win; undefined when it does not overlap. */
function clip(start: number, end: number, tol: number, win: Win): [number, number] | undefined {
  const a = Math.max(start + tol, win.from), b = Math.min(end, win.to);
  return b > a ? [a, b] : undefined;
}

/** The over-tolerance silences of an asset as [start, end, secs]; the ongoing one ends at nowS. */
const silences = (e: Entity, gaps: Gap[], tol: number, nowS: number) => {
  const l: [number, number, number, boolean][] = gaps.filter((g) => g.secs > tol).map((g): [number, number, number, boolean] => [g.start, g.end, g.secs, false]);
  if (e.raw === 'missing') l.push([e.last_seen, nowS, e.silent_s, true]);
  return l;
};

/** Share of the window the asset was within its tolerance. The ongoing silence counts too. */
export function healthOf(e: Entity, gaps: Gap[] = [], win: Win, nowS: number = nowSec()): Health {
  const tol = e.tolerance_s || 300;
  let down = 0, inc = 0, longest = 0;
  for (const [from, to, secs] of silences(e, gaps, tol, nowS)) {
    const c = clip(from, to, tol, win);
    if (c) { down += c[1] - c[0]; inc += 1; longest = Math.max(longest, secs); }
  }
  const span = win.to - win.from;
  const availability = span > 0 ? Math.min(1, Math.max(0, 1 - down / span)) : 1;
  return { availability, downtime_s: down, incidents: inc, longest_s: longest };
}

/** Fleet availability: average over assets that should be reporting. */
export function fleetAvailability(fleet: Entity[], ledger: Ledger, win: Win, nowS: number = nowSec()) {
  const live = fleet.filter(isLive);
  if (!live.length) return undefined;
  return live.reduce((s, e) => s + healthOf(e, ledger[e.key], win, nowS).availability, 0) / live.length;
}

/** The feed's order: open incidents first, then newest end, then newest start. */
export const byNewest = (a: Incident, b: Incident) => (b.end ?? Infinity) - (a.end ?? Infinity) || b.start - a.start;

/* ---------- incident feed ---------- */
/** How an incident stands: still `open`, `resolved` (the sender came back), or `expired`: its sender left the snapshot
 *  while silent, which is how the incident ledger closes it (spec 030, `event = "expired"`; spec 087 D18). */
export type IncidentEvent = 'open' | 'resolved' | 'expired';
export type Incident = { id: string; start: number; end?: number; secs: number; entities: Entity[]; ongoing: boolean; event: IncidentEvent;
  /** An `expired` incident only: when its silence began (the ledger's last_seen_at_open); `start` is when it expired. */
  since?: number };
const TOGETHER_S = 120;
/** Every silence that went past tolerance, newest first. Silences that began within 2 min on the same source merge
 *  into one incident: that is how a shared cause shows up. */
export function incidentsOf(fleet: Entity[], ledger: Ledger, win: Win, nowS: number = nowSec()): Incident[] {
  const raw: { e: Entity; start: number; end?: number; secs: number }[] = [];
  for (const e of fleet) {
    if (!isLive(e) && e.state !== 'maintenance') continue;
    const tol = e.tolerance_s || 300;
    for (const [start, end, secs, live] of silences(e, ledger[e.key] ?? [], tol, nowS)) if (clip(start, end, tol, win)) raw.push({ e, start, end: live ? undefined : end, secs });
  }
  raw.sort((a, b) => a.start - b.start);
  const out: Incident[] = [];
  for (const r of raw) {
    const hit = out.find((i) => i.entities[0].group === r.e.group && i.entities[0].input === r.e.input && Math.abs(i.start - r.start) <= TOGETHER_S && !!i.end === !!r.end);
    if (hit && !hit.entities.some((x) => x.key === r.e.key)) { hit.entities.push(r.e); hit.secs = Math.max(hit.secs, r.secs); if (r.end) hit.end = Math.max(hit.end ?? 0, r.end); }
    else out.push({ id: `${r.e.key}@${r.start}`, start: r.start, end: r.end, secs: r.secs, entities: [r.e], ongoing: !r.end, event: r.end ? 'resolved' : 'open' });
  }
  return out.sort(byNewest);
}

/** Spec 087 D18: the incident ledger's own `expired` rows (pulse_ledger_asset, spec 030), one per incident, at the
 *  first ledger run that wrote it expired (a pending expiry is written again until it is delivered). Read-only: the
 *  Incidents page runs it only when a retire override exists. `fromS` is the earliest run time read. */
export const expiredLedgerQuery = (fromS: number): string =>
  `dataset="$vt_results" | where jobName == "pulse_ledger_asset" | where event == "expired" | where computed_at >= ${Math.floor(fromS)}
| summarize computed_at = min(computed_at), last_seen_at_open = min(last_seen_at_open) by worker_group, input, asset, incident_id`;

/** Spec 087 D18: the incidents the ledger actually expired because their sender was retired. A ledger `expired` row
 *  (from expiredLedgerQuery) counts only when
 *  - the ledger closed it inside `win` (its `computed_at`, which is also the incident's `start` and `end` here),
 *  - a retire override covers that silence: same input and asset, and the silence began at or before the override's
 *    `ack_seen` (+1 s), so a sender that came back and left again later is not "retired" by a stale override,
 *  - and the sender is not in `fleet` now (a sender back in the snapshot has its silence among the ordinary incidents).
 *  Nothing is made up from the overrides alone: no ledger row, no incident. `since` is when the silence began. */
export function expiredIncidents(rows: Row[], fleet: Entity[], overrides: Override[], win: Win): Incident[] {
  const inFleet = new Set(fleet.map((e) => e.key));
  const byId = new Map<string, Incident>();
  for (const r of rows) {
    const at = n(r.computed_at), since = n(r.last_seen_at_open);
    const group = String(r.worker_group ?? ''), input = String(r.input ?? ''), asset = String(r.asset ?? '');
    if (!at || !since || !input || at < win.from || at > win.to) continue;
    const key = entityKey(group, input, asset);
    if (inFleet.has(key)) continue;
    if (!overrides.some((o) => o.action === 'retire' && o.input === input && o.asset === asset && since <= n(o.ack_seen) + 1)) continue;
    const id = String(r.incident_id ?? `${key}@${since}`);
    const had = byId.get(id);
    if (had && had.start <= at) continue;
    const secs = Math.max(0, at - since);
    const e: Entity = {
      key, group, input, asset, state: 'missing', raw: 'missing', signal: '',
      silent_s: secs, tolerance_s: 0, gap_s: 0, active_min: 0, events: 0, events_1h: 0, vol_ratio: 1,
      max_lag_s: 0, lag_now_s: 0, min_lag_s: 0, key_src: '', maintenance: '', cluster: '', last_seen: since, last_seen_utc: '', overridden: false,
    };
    byId.set(id, { id, start: at, end: at, since, secs, entities: [e], ongoing: false, event: 'expired' });
  }
  return [...byId.values()].sort((a, b) => b.start - a.start);
}


/** Flapping: assets that crossed their tolerance 3+ times in the window — usually a threshold that is too tight. */
export const flappers = (fleet: Entity[], ledger: Ledger, win: Win) =>
  fleet.map((e) => { const tol = e.tolerance_s || 300; return { e, n: (ledger[e.key] ?? []).filter((g) => g.secs > tol && clip(g.start, g.end, tol, win)).length }; }).filter((x) => x.n >= 3).sort((a, b) => b.n - a.n);
