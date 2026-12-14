// Sender census (spec 078 D1, D2, D6): pure functions over the last hour of heartbeats.
export type CensusRow = { worker_group: string; input: string; asset_src: string; senders: number; heartbeats: number; minutes: number; sender_minutes: number };
export type SourceCensus = { worker_group: string; input: string; senders: number; perMinute: number; churn: number; srcs: { asset_src: string; senders: number }[]; suspect: boolean };

export const SUSPECT_MIN = 1000;
export const CHURN_MAX = 3;
export const CENSUS_TTL_S = 3600;
export const CENSUS_ROWS_MAX = 500;

export function senderCensusQuery(dataset: string): string {
  return `dataset="${dataset}" _metric=="pulse.heartbeat"
| extend minute = bin(_time, 60)
| summarize senders=dcount(asset), heartbeats=count(), minutes=dcount(minute),
            sender_minutes=dcount(strcat(asset, "|", tostring(minute)))
    by worker_group, input, asset_src`;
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
  if (assetSrc === 'ip') return 'host is not a top-level field, try json:host | ip';
  if (assetSrc === 'host') return 'The names really change: pick a coarser field or PULSE_ASSET_CASE=short';
  return 'This rule matches a value that changes per event, try host';
}
