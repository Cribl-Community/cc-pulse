import { useEffect, useMemo, useState } from 'react';
import { runSearch } from '../lib/api';
import { notSeenRows, readSeen, type NotSeenRow } from '../lib/notSeen';
import type { SeenRow } from '../lib/seen';
import { usePulse } from '../state';

/** Spec 084 D11b: known senders missing from the snapshot (withKnown over the _seen read). Reads again when the
 *  snapshot refreshes; a read younger than CENSUS_TTL_S is reused (in memory), so a refresh costs no search. Demo: demo.seenRows. */
export function useNotSeen(nowS: number): { rows: NotSeenRow[]; error?: string } {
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
  const rows = useMemo(() => notSeenRows(entities, seen, nowS), [entities, seen, demo, nowS]);
  return { rows, error };
}
