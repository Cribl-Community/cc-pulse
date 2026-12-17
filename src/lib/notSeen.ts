// Spec 084 D11b: the Overview and Senders pages read _seen (seenReadQuery) next to the snapshot and list every known
// sender missing from it as 'not_seen' (withKnown), labelled "not seen since <time>, <duration>".
// The read is cached in memory for CENSUS_TTL_S. Not in KV like the census: _seen has one row per sender (up to
// 50,000), and an app KV value tops out near 40 KB (413 above ~205 KB). It never throws: failures give { rows: [], error }.
import { CENSUS_TTL_S } from './census';
import { SEEN_READ_S } from './rollup';
import { seenReadQuery, withKnown, type SeenRow } from './seen';
import type { AppSettings } from './settings';
import { formatTs, type Tz } from './timescope';
import { fmtDur } from './model';

/** The job's time range: the whole SEEN_READ_S (74 h), since pulse_seen writes _seen once a day. */
export const SEEN_EARLIEST = `-${SEEN_READ_S / 3600}h`;
const SEEN_ROWS_MAX = 50_000;

export type SeenResult = { rows: SeenRow[]; at?: number; error?: string; cached?: boolean };
export type SeenDeps = {
  search: (query: string, earliest: string, latest: string, timeoutMs: number, limit: number) => Promise<Record<string, unknown>[]>;
  now?: () => number;
  force?: boolean;
};

const num = (v: unknown): number => (typeof v === 'number' ? v : Number(v));
const str = (v: unknown): string => (v === undefined || v === null ? '' : String(v));

/** Search rows → SeenRow, rows without a usable last_seen dropped. */
export function toSeenRows(rows: Record<string, unknown>[]): SeenRow[] {
  const out: SeenRow[] = [];
  for (const r of rows) {
    const last = num(r.last_seen);
    if (!Number.isFinite(last) || last <= 0) continue;
    const first = num(r.first_seen);
    out.push({ worker_group: str(r.worker_group), input: str(r.input), asset: str(r.asset), first_seen: Number.isFinite(first) && first > 0 ? first : last, last_seen: last });
  }
  return out;
}

let memo: { at: number; query: string; rows: SeenRow[] } | undefined;
/** Drops the in-memory copy (tests, or after a deploy that rewrote _seen). */
export const clearSeenCache = (): void => { memo = undefined; };

/** Reads _seen over SEEN_READ_S, reusing the copy in memory for the same query younger than CENSUS_TTL_S. */
export async function readSeen(s: AppSettings, deps: SeenDeps): Promise<SeenResult> {
  const now = deps.now ?? Date.now;
  const query = seenReadQuery(s);
  try {
    if (!deps.force && memo && memo.query === query && now() - memo.at < CENSUS_TTL_S * 1000) {
      return { rows: memo.rows, at: memo.at, cached: true };
    }
    const rows = toSeenRows(await deps.search(query, SEEN_EARLIEST, 'now', 120_000, SEEN_ROWS_MAX));
    const at = now();
    memo = { at, query, rows };
    return { rows, at };
  } catch (e) {
    return { rows: [], error: e instanceof Error ? e.message : String(e) };
  }
}

export type NotSeenRow = { key: string; worker_group: string; input: string; asset: string; first_seen: number; last_seen: number; silent_s: number };

/** The snapshot rows through withKnown, kept to the 'not_seen' ones (a roll-call snapshot's own included), most recent first. */
export function notSeenRows(snapshot: Record<string, unknown>[], seen: SeenRow[], nowS: number): NotSeenRow[] {
  return withKnown(snapshot, seen, nowS)
    .filter((r) => r.state === 'not_seen')
    .map((r) => {
      const last = num(r.last_seen);
      const silentMin = num(r.silent_min);
      return {
        key: `${str(r.worker_group)}|${str(r.input)}|${str(r.asset)}`, worker_group: str(r.worker_group), input: str(r.input), asset: str(r.asset),
        first_seen: num(r.first_seen), last_seen: last,
        silent_s: Number.isFinite(silentMin) ? silentMin * 60 : Math.max(0, nowS - last),
      };
    })
    .sort((a, b) => b.last_seen - a.last_seen || a.asset.localeCompare(b.asset));
}

/** "not seen since 2026-12-16 08:00:00, 6.0 d" (time in the page's tz, then how long ago). */
export const notSeenLabel = (lastSeenS: number, nowS: number, tz: Tz): string =>
  `not seen since ${formatTs(lastSeenS, tz)}, ${fmtDur(Math.max(0, nowS - lastSeenS))}`;
