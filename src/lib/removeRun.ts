/* Spec 085 F6: pure helpers for the removal run view: lanes, kept rows and the summary. No React. */
import type { RunLog, RunLogStep } from './runLog';
import type { RemovalScan } from './remove';
import type { RemoveParts } from './removeView';

export const SEARCH_LANE = 'search';

/** The run view's lanes: Search, then one per group. */
export function removeLanes(scan: RemovalScan, parts: RemoveParts): { id: string; title: string }[] {
  return [
    ...(parts.search ? [{ id: SEARCH_LANE, title: 'Search' }] : []),
    ...(parts.stream ? scan.groups.map((g) => ({ id: g.group, title: `Group ${g.group}` })) : []),
  ];
}

/** Kept pack/dest rows: shown as `kept` (never failed), with the reason. */
export function keptRows(scan: RemovalScan, parts: RemoveParts): RunLogStep[] {
  if (!parts.stream) return [];
  return scan.groups.flatMap((g) => g.kept.map((k): RunLogStep => ({
    id: `${g.group}/kept/${k.id}`, lane: g.group, title: `Kept ${k.id}`, status: 'kept', msg: `kept: ${k.why}`,
  })));
}

/** The log with the kept rows added (once). */
export function withKept(log: RunLog, kept: RunLogStep[]): RunLog {
  const have = new Set(log.steps.map((s) => s.id));
  return { ...log, steps: [...log.steps, ...kept.filter((k) => !have.has(k.id))] };
}

/** `Removed from 3 groups and Search · 2 kept`; the Search or group part is dropped when unticked. */
export function removeSummary(scan: RemovalScan, parts: RemoveParts): string {
  const n = scan.groups.length;
  const bits = [
    ...(parts.stream ? [`${n} ${n === 1 ? 'group' : 'groups'}`] : []),
    ...(parts.search ? ['Search'] : []),
  ];
  return `Removed from ${bits.join(' and ')} · ${keptRows(scan, parts).length} kept`;
}
