import { useEffect, useState } from 'react';
import { dismissNudge, loadGuidance } from '../lib/guidanceKv';

/** Spec 044 §3: "Keep in-product only" is the add-channel dismissal (key '1') in app KV ui/guidance. Not read in demo. */
export function useKeepInProduct(demo: boolean): [boolean, () => Promise<void>] {
  const [kept, setKept] = useState(false);
  useEffect(() => {
    if (demo) return;
    let live = true;
    void loadGuidance().then((d) => { if (live && d['add-channel']?.key === '1') setKept(true); }, () => undefined);
    return () => { live = false; };
  }, [demo]);
  const keep = async () => {
    try { if (!demo) await dismissNudge('add-channel', '1'); setKept(true); } catch { /* the tile stays open; try again */ }
  };
  return [kept, keep];
}
