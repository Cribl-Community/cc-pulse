import { useEffect, useMemo, useState } from 'react';
import { runSearch, type Row } from '../lib/api';
import { loadOverrides, type Override } from '../lib/deploy';
import { applyOverride } from '../lib/overrideApply';
import { notSeenRows, readSeen, type NotSeenRow } from '../lib/notSeen';
import type { SeenRow } from '../lib/seen';
import { usePulse } from '../state';

/** Spec 084 D11b: known senders missing from the snapshot (withKnown over the _seen read). Reads again when the
 *  snapshot refreshes; a read younger than CENSUS_TTL_S is reused (in memory), so a refresh costs no search. Demo: demo.seenRows. */
export function useNotSeen(nowS: number): { rows: NotSeenRow[]; error?: string; reload: () => void } {
  const { entities, settings, demo, updatedAt } = usePulse();
  const [seen, setSeen] = useState<SeenRow[]>([]);
  const [error, setError] = useState<string>();
  const stamp = updatedAt ? updatedAt.getTime() : 0;
  useEffect(() => {
    let live = true;
    if (demo) { // demo.ts stays out of the live bundle (state.tsx imports it the same way)
      void import('../lib/demo').then((d) => { if (live) { setSeen(d.seenRows()); setError(undefined); } });
      return () => { live = false; };
    }
    void readSeen(settings, { search: runSearch }).then((r) => {
      if (!live) return;
      setSeen(r.rows); setError(r.error);
    });
    return () => { live = false; };
  }, [demo, settings, stamp]);
  // Retire overrides, read again after a write (reload): the retired rows leave the list through applyOverride.
  const [overrides, setOverrides] = useState<Override[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (demo) return;
    let live = true;
    void loadOverrides().then((o) => { if (live) setOverrides(Array.isArray(o) ? o : []); }).catch(() => undefined);
    return () => { live = false; };
  }, [demo, tick]);
  const rows = useMemo(() => {
    const all = notSeenRows(entities, seen, nowS);
    return overrides.filter((o) => o.action === 'retire')
      .reduce((acc, o) => applyOverride(acc as unknown as Row[], o, settings.learning, nowS * 1000) as unknown as NotSeenRow[], all);
  }, [entities, seen, demo, nowS, overrides, settings.learning]);
  return { rows, error, reload: () => setTick((n) => n + 1) };
}
