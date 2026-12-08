// Page chunks are loaded on demand (React.lazy). A chunk that did not download used to end on "Failed to fetch
// dynamically imported module: …/Overview-….js" with nothing tried again (2026-12-08, a Git install of cc-pulse).
// No React here, so tests can load it alone.

/** Waits before each retry of a page chunk. */
export const CHUNK_RETRY_WAITS_MS = [500, 2000];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The chunk URL a failed dynamic import names (Chromium: "Failed to fetch dynamically imported module: <url>",
 *  Firefox: "error loading dynamically imported module: <url>"). Safari names none. */
export function chunkUrlOf(e: unknown): string | undefined {
  const m = /dynamically imported module:?\s+(\S+)/i.exec(e instanceof Error ? e.message : String(e));
  return m?.[1];
}

/** True for a dynamic import that failed to download (as opposed to a module that threw while it ran). */
export function isChunkLoadError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported/i.test(msg);
}

/** The message the page shows when a chunk still does not download after the retries. */
export function chunkLoadMessage(url: string | undefined): string {
  const file = url ? url.slice(url.lastIndexOf('/') + 1).split('?')[0] : 'one of its files';
  return `Pulse could not download ${file}, even after retrying. The network dropped the request, or Pulse was upgraded ` +
    'while this page was open. Reload the page to get the current version.';
}

/** Runs `load` (a dynamic import), retrying after each wait while the chunk failed to download. The last try asks
 *  for the chunk's URL with a query string: a browser may keep a failed module fetch, and a new URL is fetched anew.
 *  An error thrown by the module itself is not retried. */
export async function importWithRetry<T>(
  load: () => Promise<T>,
  o: { waits?: number[]; importUrl?: (url: string) => Promise<T> } = {},
): Promise<T> {
  const waits = o.waits ?? CHUNK_RETRY_WAITS_MS;
  const importUrl = o.importUrl ?? ((url: string) => import(/* @vite-ignore */ url) as Promise<T>);
  let last: unknown;
  for (let i = 0; i <= waits.length; i++) {
    if (i) await sleep(waits[i - 1]);
    try { return await load(); }
    catch (e) {
      if (!isChunkLoadError(e)) throw e;
      last = e;
    }
  }
  const url = chunkUrlOf(last);
  if (url) {
    try { return await importUrl(`${url}${url.includes('?') ? '&' : '?'}retry=${Date.now()}`); }
    catch { /* fall through to the message */ }
  }
  throw new Error(chunkLoadMessage(url), { cause: last });
}
