// On-demand sender census (spec 078 D1): one ad-hoc search over the last hour, cached in KV `census/latest`.
// No timer: it runs only when a caller asks. It never throws; failures come back as { rows: [], error }.
import { api, kvGet, kvPut } from './api';
import { hostMode } from './host';
import { pollDelay } from './refresh';
import { CENSUS_ROWS_MAX, CENSUS_TTL_S, senderCensusQuery, type CensusRow } from './census';

export const CENSUS_KEY = 'census/latest';
const PAGE = 250;
const S = '/m/default_search/search';

export type CensusResult = { rows: CensusRow[]; at?: number; error?: string; cached?: boolean };
export type CensusDeps = {
  /** A request to the Cribl API: a path (after the API base) and init; resolves to the parsed JSON or the raw text. */
  req?: (path: string, init?: { method?: string; json?: unknown }) => Promise<unknown>;
  kvGet?: <T>(key: string, fallback: T) => Promise<T>;
  kvPut?: (key: string, value: unknown) => Promise<void>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  demo?: boolean;
  timeoutMs?: number;
};

/** NDJSON → objects: one JSON object per line, blank and unparsable lines ignored, the isFinished header dropped. */
export function parseNdjson(raw: unknown): Record<string, unknown>[] {
  const text = typeof raw === 'string' ? raw : raw == null ? '' : JSON.stringify(raw);
  const out: Record<string, unknown>[] = [];
  for (const line of text.split('\n')) {
    const l = line.trim();
    if (!l) continue;
    try {
      const o = JSON.parse(l) as Record<string, unknown>;
      if (o && typeof o === 'object' && !('isFinished' in o && 'totalEventCount' in o)) out.push(o);
    } catch { /* skip a broken line */ }
  }
  return out;
}

/** Reads a finished job's results page by page (limit + offset), up to `max` rows. */
export async function readResults(req: NonNullable<CensusDeps['req']>, id: string, max = CENSUS_ROWS_MAX): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; rows.length < max; offset += PAGE) {
    const limit = Math.min(PAGE, max - rows.length);
    const page = parseNdjson(await req(`${S}/jobs/${id}/results?limit=${limit}&offset=${offset}`));
    rows.push(...page);
    if (page.length < limit) break;
  }
  return rows.slice(0, max);
}

/** `slot`: slotted(settings) from kql.ts, so the count bins on each heartbeat's slot (spec 083 T6). */
export async function runCensus(dataset: string, opts: { force?: boolean; window?: { startS: number; endS: number }; slot?: boolean } & CensusDeps = {}): Promise<CensusResult> {
  const demo = opts.demo ?? hostMode() === 'demo';
  // Demo (spec 081 F6): the canned census of the six demo sources on wg-prod, no request and no KV.
  if (demo) {
    const rows = (await import('./demo')).censusRows() as CensusRow[];
    return { rows, at: (opts.now ?? Date.now)() };
  }
  const req = opts.req ?? ((path, init) => api(path, init as RequestInit & { json?: unknown }));
  const get = opts.kvGet ?? kvGet;
  const put = opts.kvPut ?? kvPut;
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  try {
    // A Listen-window census is its own count: it never reads or replaces census/latest (the last-hour census).
    if (!opts.force && !opts.window) {
      const c = await get<{ at?: number; rows?: CensusRow[]; slot?: boolean } | null>(CENSUS_KEY, null);
      // A count binned on the other grid (60 s vs the slot) is not reused: its fanout and churn would be off.
      if (c && typeof c.at === 'number' && Array.isArray(c.rows) && now() - c.at < CENSUS_TTL_S * 1000
        && (c.slot === true) === (opts.slot === true)) {
        return { rows: c.rows.slice(0, CENSUS_ROWS_MAX), at: c.at, cached: true };
      }
    }
    const created = (await req(`${S}/jobs`, { method: 'POST', json: { query: senderCensusQuery(dataset, opts.window, opts.slot === true), earliest: opts.window ? String(opts.window.startS) : '-1h', latest: opts.window ? String(opts.window.endS) : 'now' } })) as { items?: { id: string }[] };
    const id = created?.items?.[0]?.id;
    if (!id) return { rows: [], error: 'The census search did not start' };
    const t0 = now();
    for (let attempt = 0; ; attempt++) {
      const st = ((await req(`${S}/jobs/${id}/status`)) as { items?: { status?: string }[] })?.items?.[0];
      if (st?.status === 'completed') break;
      if (st?.status === 'failed' || st?.status === 'canceled') return { rows: [], error: `The census search ${st.status}` };
      if (now() - t0 > (opts.timeoutMs ?? 120_000)) return { rows: [], error: 'The census search timed out' };
      await sleep(pollDelay(attempt));
    }
    const rows = (await readResults(req, id)) as unknown as CensusRow[];
    const at = now();
    if (!opts.window) await put(CENSUS_KEY, opts.slot === true ? { at, rows, slot: true } : { at, rows }).catch(() => undefined);
    return { rows, at };
  } catch (e) {
    return { rows: [], error: e instanceof Error ? e.message : String(e) };
  }
}
