import { useEffect, useState } from 'react';
import type { CensusRow } from '../lib/census';
import { runCensus } from '../lib/censusRun';

/** Spec 081 D10: the census over the Listen window, run when `on` turns true. Read-only: it saves nothing. */
export function useListenCensus(on: boolean, dataset: string, win: { startS: number; endS: number } | null, slot = false): CensusRow[] | null {
  const [rows, setRows] = useState<CensusRow[] | null>(null);
  const startS = win?.startS;
  const endS = win?.endS;
  useEffect(() => {
    if (!on) return;
    let live = true;
    const w = startS !== undefined && endS !== undefined ? { startS, endS } : undefined;
    void runCensus(dataset, { window: w, slot }).then((r) => { if (live) setRows(r.rows); });
    return () => { live = false; };
  }, [on, dataset, startS, endS, slot]);
  return rows;
}
