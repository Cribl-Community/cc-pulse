// Sender census (spec 078 D1, D2, D6): pure functions over the last hour of heartbeats.
export type CensusRow = { worker_group: string; input: string; asset_src: string; senders: number; heartbeats: number; minutes: number; sender_minutes: number; period_s?: number };
export type SourceCensus = { worker_group: string; input: string; senders: number; perMinute: number; churn: number; srcs: { asset_src: string; senders: number }[]; suspect: boolean };

export const SUSPECT_MIN = 1000;
export const CHURN_MAX = 3;
export const CENSUS_TTL_S = 3600;
export const CENSUS_ROWS_MAX = 500;

export function fanout(rows: CensusRow[]): Record<string, number> {
  const hb: Record<string, number> = {};
  const sm: Record<string, number> = {};
  for (const r of rows) {
    hb[r.worker_group] = (hb[r.worker_group] ?? 0) + (Number(r.heartbeats) || 0);
    sm[r.worker_group] = (sm[r.worker_group] ?? 0) + (Number(r.sender_minutes) || 0);
  }
  const out: Record<string, number> = {};
  for (const g of Object.keys(hb)) out[g] = sm[g] > 0 ? hb[g] / sm[g] : 0;
  return out;
}

/** Spec 083 D8: kql.ts's SLOT, written out here so census.ts does not import kql.ts (which reaches cadence.ts, a cycle). */
export const CENSUS_SLOT = 'coalesce(hb_period_s, 60)';

/** `slot` = slotted(settings) in kql.ts (Every hour, Every 6 hours, Once a day, or a group on a coarser accuracy): the
 *  minutes and sender_minutes bin on each heartbeat's own slot, not on 60 s, so a 900 / 3600 s sender counts once per
 *  slot (fanout and churn stay right), and `period_s` gives the slot for heartbeatsPerHour. Without it the text is
 *  main's (check-081 AC7). */
export function senderCensusQuery(dataset: string, window?: { startS: number; endS: number }, slot = false): string {
  const bounds = window ? ` earliest=${window.startS} latest=${window.endS}` : '';
  return `dataset="${dataset}"${bounds} _metric=="pulse.heartbeat"
| extend minute = bin(_time, ${slot ? CENSUS_SLOT : '60'})
| summarize senders=dcount(asset), heartbeats=count(), minutes=dcount(minute),
            sender_minutes=dcount(strcat(asset, "|", tostring(minute)))${slot ? `, period_s=max(${CENSUS_SLOT})` : ''}
    by worker_group, input, asset_src`;
}

/** The heartbeat period of each worker group's census rows (their coarsest `period_s`), 60 when the rows have none. */
export function censusPeriods(rows: CensusRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows ?? []) {
    const p = Number(r.period_s);
    out[r.worker_group] = Math.max(out[r.worker_group] ?? 60, p > 0 ? p : 60);
  }
  return out;
}

export function bySource(rows: CensusRow[]): SourceCensus[] {
  type Acc = { worker_group: string; input: string; senders: number; sm: number; minutes: number; srcs: { asset_src: string; senders: number }[] };
  const groups = new Map<string, Acc>();
  for (const r of rows ?? []) {
    const key = `${r.worker_group}\u0000${r.input}`;
    let a = groups.get(key);
    if (!a) {
      a = { worker_group: r.worker_group, input: r.input, senders: 0, sm: 0, minutes: 0, srcs: [] };
      groups.set(key, a);
    }
    a.senders += Number(r.senders) || 0;
    a.sm += Number(r.sender_minutes) || 0;
    a.minutes = Math.max(a.minutes, Number(r.minutes) || 0);
    a.srcs.push({ asset_src: r.asset_src, senders: Number(r.senders) || 0 });
  }
  const out: SourceCensus[] = [];
  for (const a of groups.values()) {
    const perMinute = a.minutes > 0 ? a.sm / a.minutes : 0;
    const churn = perMinute > 0 ? a.senders / perMinute : 0;
    const srcs = [...a.srcs].sort((x, y) => y.senders - x.senders);
    out.push({
      worker_group: a.worker_group,
      input: a.input,
      senders: a.senders,
      perMinute,
      churn,
      srcs,
      suspect: a.senders >= SUSPECT_MIN && churn >= CHURN_MAX,
    });
  }
  return out.sort((x, y) => y.senders - x.senders);
}

export function sampleNamesQuery(dataset: string, input: string): string {
  return `dataset="${dataset}" _metric=="pulse.heartbeat" | where input == "${input}" | summarize heartbeats=count() by asset, asset_src | take 20`;
}

export function keyHint(assetSrc: string): string {
  // Spec 080 D7: for syslog, host often is a top-level field; measuring every key tells which one names the senders.
  if (assetSrc === 'ip') return 'Measure keys for this source: Pulse counts the senders each key gives (json:host, host, ip and more) for 5 minutes';
  if (assetSrc === 'host') return 'The names really change: pick a coarser field or PULSE_ASSET_CASE=short';
  return 'This rule matches a value that changes per event, try host';
}
