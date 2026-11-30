import { useCallback, useEffect, useMemo, useState } from 'react';
import { nudges, type GuidanceInput, type Nudge } from '../lib/guidance';
import { hostMode } from '../lib/host';
import { sourceIdentity } from '../lib/identity';
import { dismissNudge, loadGuidance, type Dismissals } from '../lib/guidanceKv';

/** One row per watched source, with its identity health (sourceIdentity per source). */
export function guideSources(fleet: readonly { group: string; input: string; asset: string; key_src?: string }[]) {
  return [...new Set(fleet.map((e) => `${e.group}|${e.input}`))].map((k) => {
    const l = fleet.filter((e) => `${e.group}|${e.input}` === k && e.asset);
    return { group: l[0]?.group ?? k.split('|')[0], input: l[0]?.input ?? k.split('|')[1], health: sourceIdentity(l.map((e) => ({ asset: e.asset, key_src: e.key_src }))).health };
  });
}

/**
 * Spec 044 §2: the clock for the nudges' "Deployed N min ago". It has no timer of its own and starts no query: it
 * moves to now whenever one of `refreshedBy` changes (the page's refresh cycle, a deploy) or `bump()` is called (the
 * page's Refresh button / the nudge's Refresh action).
 */
export function useGuideClock(refreshedBy: readonly unknown[]): [number, () => void] {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { setNow(Date.now()); }, refreshedBy); // eslint-disable-line
  const bump = useCallback(() => setNow(Date.now()), []);
  return [now, bump];
}

/** Loads the KV dismissals once (not in demo, which reads nothing) and returns the nudges for the page's own data. */
export function useNextSteps(input: Omit<GuidanceInput, 'dismissed'>) {
  const demo = hostMode() === 'demo';
  const [dismissed, setDismissed] = useState<Dismissals>({});
  useEffect(() => { if (demo) return; let live = true; void loadGuidance().then((d) => { if (live) setDismissed(d); }); return () => { live = false; }; }, [demo]);
  const list = useMemo(() => nudges({ ...input, dismissed }), [input, dismissed]);
  return { list, onDismiss: async (n: Nudge) => {
    if (demo) { setDismissed((d) => ({ ...d, [n.id]: { at: '', key: n.key } })); return; }
    setDismissed(await dismissNudge(n.id, n.key));
  } };
}
