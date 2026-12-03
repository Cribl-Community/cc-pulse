import type { ScanResult } from './identityScan';

/**
 * Finished Check rows for this visit. In memory only — not KV.
 * Cancel and leaving the page abort the capture; they still keep every source that already finished.
 * A newer check bumps the generation so a late commit from the aborted run cannot overwrite it.
 */
type Listener = (rows: Map<string, ScanResult>) => void;

let generation = 0;
let rows = new Map<string, ScanResult>();
/** Sources whose saved key changed during this check. A late note or commit must not put the old verdict back. */
let staleIds = new Set<string>();
const listeners = new Set<Listener>();

function publish(): void {
  for (const listener of listeners) listener(new Map(rows));
}

export function scanRows(): Map<string, ScanResult> {
  return new Map(rows);
}

/** Pushes the current rows immediately, then again whenever they change. */
export function subscribeScanRows(listener: Listener): () => void {
  listeners.add(listener);
  listener(new Map(rows));
  return () => { listeners.delete(listener); };
}

/** A new check replaces whatever the previous one had shown. */
export function beginScanRows(): number {
  generation += 1;
  rows = new Map();
  staleIds = new Set();
  publish();
  return generation;
}

/** One source finished. Ignored once a newer check has started. A key saved during this check stores `{ stale: true }` instead of the pre-apply verdict. */
export function noteScanRow(gen: number, id: string, result: ScanResult): void {
  if (gen !== generation) return;
  const next = new Map(rows);
  next.set(id, staleIds.has(id) ? { stale: true } : result);
  rows = next;
  publish();
}

/**
 * The saved sender key changed, so this source's Check verdict was scored against the previous rule.
 * Replaces a stored row with `{ stale: true }` (the Check column says "Check again") and drops it from
 * the renamed summary. A source that was never checked stays blank.
 */
export function staleScanRow(id: string): void {
  staleIds.add(id);
  if (!rows.has(id)) return;
  const next = new Map(rows);
  next.set(id, { stale: true });
  rows = next;
  publish();
}

/**
 * The map `scanSources` returns, including after abort (finished rows kept, in-flight omitted).
 * Leaving the page does not start a new check, so this still commits.
 */
export function commitScanRows(gen: number, map: Map<string, ScanResult>): void {
  if (gen !== generation) return;
  const next = new Map(map);
  for (const id of staleIds) if (next.has(id) || rows.has(id)) next.set(id, { stale: true });
  rows = next;
  publish();
}

export function resetScanKeepForTests(): void {
  generation = 0;
  rows = new Map();
  staleIds = new Set();
  listeners.clear();
}
