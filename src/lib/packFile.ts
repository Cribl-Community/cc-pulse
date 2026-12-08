import { api } from './api';

/** Waits before each retry of a request that got no answer at all. */
export const RETRY_WAITS_MS = [1000, 3000];

/** fetch() rejects with a TypeError ("Failed to fetch", "Load failed", "NetworkError…") when no answer came back:
 *  a dropped connection, a proxy in the way, or Pulse's own files being swapped by an upgrade. An HTTP error does not. */
export const isNetworkError = (e: unknown) => e instanceof TypeError;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Runs `run`, retrying after each wait in `waits` while `retry(e)` says so. The last error names `what` and the
 *  number of tries, so a deploy row says which request failed instead of a bare "Failed to fetch" (2026-12-08). */
export async function withRetry<T>(what: string, run: () => Promise<T>, o: { retry?: (e: unknown) => boolean; waits?: number[] } = {}): Promise<T> {
  const retry = o.retry ?? isNetworkError;
  const waits = o.waits ?? RETRY_WAITS_MS;
  for (let i = 0; ; i++) {
    try { return await run(); }
    catch (e) {
      if (i < waits.length && retry(e)) { await sleep(waits[i]); continue; }
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(`${what}: ${msg}${i ? ` (tried ${i + 1} times)` : ''}`, { cause: e });
    }
  }
}

/** The pack file shipped with Pulse (static/cribl-pulse.crbl). A GET of Pulse's own file, so any failure is retried,
 *  and an HTTP error is not taken for the pack (an HTML error page would otherwise be uploaded as cribl-pulse.crbl). */
export function bundledPack(): Promise<Blob> {
  return withRetry('reading cribl-pulse.crbl from the Pulse app', async () => {
    const res = await fetch(`${import.meta.env.BASE_URL}cribl-pulse.crbl`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.blob();
  }, { retry: () => true });
}

/** Uploads a pack file to the group's staging area and returns its source for the install/upgrade call. Staging
 *  installs nothing, so a request that got no answer is safe to send again; an HTTP error is not retried. */
export function stagePack(group: string, body: Blob): Promise<{ source: string }> {
  return withRetry(`uploading cribl-pulse.crbl to ${group}`, () =>
    api<{ source: string }>(`/m/${group}/packs?filename=cribl-pulse.crbl`, {
      method: 'PUT', body, headers: { 'Content-Type': 'application/octet-stream' } }));
}
