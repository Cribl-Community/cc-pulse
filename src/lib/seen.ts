// Spec 084 D11b: the pages' view of the 30-day memory (_seen).
import type { AppSettings } from './settings';
import { ROLL_CALL_FORGET_D } from './kql';
import { seenReadClause } from './rollup';

export type SeenRow = {
  worker_group: string;
  input: string;
  asset: string;
  first_seen: number;
  last_seen: number;
};

/** The pages' read of _seen: bounded, one row per sender, senders silent past the forget dropped. */
export const seenReadQuery = (s: AppSettings): string =>
  `${seenReadClause(s.dataset)}
| summarize first_seen = min(first_seen), last_seen = max(last_seen) by worker_group, input, asset
| where now() - last_seen <= ${ROLL_CALL_FORGET_D * 86400}`;

type Row = Record<string, unknown> & { worker_group?: string; input?: string; asset?: string };
const keyOf = (r: Row): string => `${r.worker_group}\u0000${r.input}\u0000${r.asset}`;

/** The snapshot plus one 'not_seen' row per known sender missing from it. A snapshot row always wins. */
export const withKnown = <T extends Row>(snapshot: T[], seen: SeenRow[], nowS: number): Array<T | Row> => {
  const have = new Set(snapshot.map(keyOf));
  const merged = new Map<string, SeenRow>();
  for (const r of seen) {
    const k = keyOf(r);
    const m = merged.get(k);
    if (!m) merged.set(k, { ...r });
    else {
      m.first_seen = Math.min(m.first_seen, r.first_seen);
      m.last_seen = Math.max(m.last_seen, r.last_seen);
    }
  }
  const out: Array<T | Row> = [...snapshot];
  for (const [k, r] of merged) {
    if (have.has(k)) continue;
    if (nowS - r.last_seen > ROLL_CALL_FORGET_D * 86400) continue;
    out.push({
      worker_group: r.worker_group,
      input: r.input,
      asset: r.asset,
      state: 'not_seen',
      raw_state: 'not_seen',
      first_seen: r.first_seen,
      last_seen: r.last_seen,
      silent_min: (nowS - r.last_seen) / 60,
    });
  }
  return out;
};
