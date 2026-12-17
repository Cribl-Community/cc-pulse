import { useCallback, useEffect, useMemo, useState } from 'react';
import { bySource, type CensusRow, type SourceCensus } from '../lib/census';
import { runCensus } from '../lib/censusRun';
import { slotted } from '../lib/kql';
import { usePulse } from '../state';

export type UseCensus = { rows: CensusRow[]; sources: SourceCensus[]; at?: number; loading: boolean; error?: string; refresh: () => void };
export type UseCensusOpts = {
  /** A change re-runs the census without force: a census/latest younger than CENSUS_TTL_S is reused, an older one is
   *  counted again (Settings → Health's Check again). */
  reloadKey?: number;
  /** true = do not run (nothing deployed yet). */
  skip?: boolean;
};

/** The sender census (spec 078 D1). Runs once when a caller mounts it, on a reloadKey change, and again on refresh(): no timer. */
export function useCensus(opts: UseCensusOpts = {}): UseCensus {
  const { reloadKey = 0, skip = false } = opts;
  const pulse = usePulse() as ReturnType<typeof usePulse> | undefined; // undefined outside the provider (render tests)
  const dataset = pulse?.settings?.dataset ?? 'pulse_metrics';
  const slot = pulse?.settings ? slotted(pulse.settings) : false;
  const [rows, setRows] = useState<CensusRow[]>([]);
  const [at, setAt] = useState<number | undefined>();
  const [loading, setLoading] = useState(!skip);
  const [error, setError] = useState<string | undefined>();
  const [tick, setTick] = useState(0);
  const [force, setForce] = useState(false);
  // Spec 083 T6: a switch onto (or off) a slotted period counts again on the new grid (a tick, as a reload does).
  const [slotSeen, setSlotSeen] = useState(slot);
  if (slotSeen !== slot) { setSlotSeen(slot); setTick((n) => n + 1); }
  useEffect(() => {
    if (skip) { setLoading(false); return; }
    let live = true;
    setLoading(true);
    runCensus(dataset, { force, slot }).then((r) => {
      if (!live) return;
      setRows(r.rows); setAt(r.at); setError(r.error); setLoading(false);
    });
    return () => { live = false; };
  }, [dataset, tick, force, reloadKey, skip]);
  const refresh = useCallback(() => { setForce(true); setTick((n) => n + 1); }, []);
  const sources = useMemo(() => bySource(rows), [rows]);
  return { rows, sources, at, loading, error, refresh };
}
