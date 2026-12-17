import { captureEvents, type CapturePoint } from './capture';
import { keyVerdict, namesWouldChange, samplesFromCapture, type Sample, type KeyVerdict } from './identity';

/** `point` is where Pulse sees the source (spec 080 D15: after its pack); `sending` says the source is heard. */
export type ScanSource = { id: string; group: string; input: string; spec: string; point?: CapturePoint; sending?: boolean };

export type ScanProgress = {
  id: string;
  phase: 'start' | 'done';
  done: number;
  total: number;
  /** Set on `done` only when this source was stored. Abort omits in-flight sources, so they have no result. */
  result?: ScanResult;
};

export type ScanResult =
  | { verdict: KeyVerdict; samples: Sample[] }
  | { error: Error }
  /** The saved sender key changed after this row was scored. The old verdict is gone. */
  | { stale: true };

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

/** Sum of `keyVerdict.renamed` across finished Check rows. Capture failures and rows marked stale after a key change add nothing. */
export function scanRenamedTotal(results: Iterable<ScanResult> | Map<string, ScanResult>): number {
  const rows: Iterable<ScanResult> = results instanceof Map ? results.values() : results;
  let n = 0;
  for (const row of rows) if ('verdict' in row) n += row.verdict.renamed;
  return n;
}

/** The Sources action line. The renamed clause is omitted when the scan has renamed nothing. */
export function scanSummaryLine(base: string, renamed: number): string {
  return renamed > 0 ? `${base} · ${namesWouldChange(renamed)}` : base;
}

export function scanEstimate(n: number): string {
  const waitSec = Math.ceil(n / 2) * 10;
  const wait =
    waitSec < 60 ? `about ${waitSec} s` : `about ${Math.round(waitSec / 60)} min`;
  const word = n === 1 ? 'source' : 'sources';
  return `Captures 10 s from each of ${n} ${word}, ${wait}`;
}

export async function scanSources(
  sources: ScanSource[],
  opts: { concurrency: number; durationS: number; signal?: AbortSignal },
  onProgress?: (p: ScanProgress) => void,
): Promise<Map<string, ScanResult>> {
  const results = new Map<string, ScanResult>();
  const total = sources.length;
  let settled = 0;
  let next = 0;
  let inFlight = 0;

  if (total === 0) return results;

  await new Promise<void>((resolve) => {
    const maybeDone = () => {
      if (inFlight === 0 && (next >= total || opts.signal?.aborted)) resolve();
    };

    const pump = () => {
      while (!opts.signal?.aborted && inFlight < opts.concurrency && next < total) {
        const src = sources[next++];
        inFlight++;
        onProgress?.({ id: src.id, phase: 'start', done: settled, total });
        void (async () => {
          try {
            if (opts.signal?.aborted) return;
            const events = await captureEvents(src.group, src.input, {
              durationS: opts.durationS,
              maxEvents: 100,
              signal: opts.signal,
              point: src.point ?? {},
            });
            const samples = samplesFromCapture(events);
            results.set(src.id, { verdict: keyVerdict(src.spec, samples, { pack: src.point?.pack, sending: src.sending }), samples });
          } catch (err) {
            // This worker is detached (`void`). Rethrowing is an unhandled rejection, and
            // `finally` still resolves the scan with no row, so the Check cell shows an em dash.
            // Abort omits the source. Every other failure is stored, including a dropped fetch
            // (TypeError), not only CaptureError.
            if (opts.signal?.aborted || isAbort(err)) return;
            results.set(src.id, { error: err instanceof Error ? err : new Error(String(err)) });
          } finally {
            inFlight--;
            // Abort leaves the source out of the map. Counting that exit made
            // "N of M finished" larger than the number of stored results.
            const result = results.get(src.id);
            if (result) settled++;
            onProgress?.({ id: src.id, phase: 'done', done: settled, total, ...(result ? { result } : {}) });
            pump();
            maybeDone();
          }
        })();
      }
      maybeDone();
    };
    pump();
  });

  return results;
}