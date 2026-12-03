// Spec 044 §4 (T5): pure view helpers for the Health check section. No network, no React.
import type { HealthCheck, HealthLane, HealthStatus } from './health';

export const LANES: HealthLane[] = ['stream', 'lake', 'search', 'alerts', 'identity'];
export const LANE_LABEL: Record<HealthLane, string> = { stream: 'Stream', lake: 'Lake', search: 'Search', alerts: 'Alerts', identity: 'Sender names' };
export const STATUS_LABEL: Record<HealthStatus, string> = { ok: 'OK', warn: 'Warning', fail: 'Problem', unknown: 'Not checked' };

const SEVERITY: Record<HealthStatus, number> = { fail: 3, warn: 2, unknown: 1, ok: 0 };
const laneIx = (l: HealthLane) => LANES.indexOf(l);

/** Worst status of a lane: fail > warn > not checked > ok. A lane with no checks is Not checked. */
export function laneWorst(checks: HealthCheck[], lane: HealthLane): HealthStatus {
  const rows = checks.filter((c) => c.lane === lane);
  if (!rows.length) return 'unknown';
  return rows.reduce<HealthStatus>((w, c) => (SEVERITY[c.status] > SEVERITY[w] ? c.status : w), 'ok');
}

/** One line per lane: the first row with the worst status, or a count when everything is fine. */
export function laneLine(checks: HealthCheck[], lane: HealthLane): string {
  const worst = laneWorst(checks, lane);
  const rows = checks.filter((c) => c.lane === lane);
  if (!rows.length) return 'Not checked';
  if (worst === 'ok') return rows.length === 1 ? rows[0].detail : `${rows.length} checks pass`;
  return rows.find((c) => c.status === worst)!.detail;
}

export const lanes = (checks: HealthCheck[]) => LANES.map((lane) => ({ lane, label: LANE_LABEL[lane], status: laneWorst(checks, lane), line: laneLine(checks, lane) }));

/** Summary text; Not checked is not counted. */
export function summaryLine(s: { problems: number; warnings: number }): string {
  return s.problems + s.warnings === 0 ? 'All checks pass' : `${s.problems} problem${s.problems === 1 ? '' : 's'}, ${s.warnings} warning${s.warnings === 1 ? '' : 's'}`;
}

/** Rows to show: problems, then warnings (each by lane order) first; with showAll, every other row follows grouped by lane. */
export function orderRows(checks: HealthCheck[], showAll: boolean): HealthCheck[] {
  const idx = new Map(checks.map((c, i) => [c.id, i]));
  const by = (a: HealthCheck, b: HealthCheck) => laneIx(a.lane) - laneIx(b.lane) || idx.get(a.id)! - idx.get(b.id)!;
  const bad = checks.filter((c) => c.status === 'fail' || c.status === 'warn')
    .sort((a, b) => SEVERITY[b.status] - SEVERITY[a.status] || by(a, b));
  if (!showAll) return bad;
  return [...bad, ...checks.filter((c) => c.status !== 'fail' && c.status !== 'warn').sort(by)];
}
