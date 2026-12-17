/* Spec 082 D7/D10: loads the known/* store, seeds and absorbs renames on load (planLoad), exposes the new items,
 * acknowledge and a 10 s Undo. Writes only known/* keys, through knownStore's re-read merge. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveKnown, saveUndo } from '../lib/knownStore';
import { findNew, type ConfiguredSource, type NewItem } from '../lib/novelty';
import { applyUndo, planAck, undoRemoval, type AckPlan, type Ent, type Known } from '../lib/noveltyLoad';
import { knownChanged, onKnownChanged, readNovelty } from '../lib/noveltyRefresh';

type EntRow = { worker_group?: unknown; group?: unknown; input?: unknown; asset?: unknown; last_seen?: unknown; key_src?: unknown };

const toEnt = (r: EntRow) => ({
  group: String(r.group ?? r.worker_group ?? ''), input: String(r.input ?? ''), asset: String(r.asset ?? ''),
  last_seen: Number(r.last_seen ?? 0), key_src: String(r.key_src ?? ''),
});

async function userName(): Promise<string> {
  try { return window.getCriblUser ? (await window.getCriblUser())?.username ?? '' : ''; } catch { return ''; }
}

export function useNovelty(entityRows: readonly EntRow[], groups: readonly string[], demo = false) {
  const [known, setKnown] = useState<Known | undefined>();
  const [configured, setConfigured] = useState<ConfiguredSource[]>([]);
  const [changed, setChanged] = useState<Record<string, number>>({});
  const [ready, setReady] = useState(false);
  const ack = useRef<{ plan: AckPlan; atS: number } | undefined>(undefined);
  const [canUndo, setCanUndo] = useState(false);
  const ents = useMemo(() => entityRows.map(toEnt), [entityRows]);
  const groupKey = groups.join('\u0000');
  // Bumped by Pulse's own known/* writes outside this hook (a key applied in Sender keys, the final Deploy).
  const [written, setWritten] = useState(0);
  useEffect(() => onKnownChanged(() => setWritten((n) => n + 1)), []);
  // Bumped by every acknowledge / Undo: a read that started before one is stale and is read again.
  const gen = useRef(0);
  const busy = useRef(false);
  const again = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const latest = useRef({ groups, ents });
  latest.current = { groups, ents };

  useEffect(() => {
    let live = true;
    if (!demo) return;
    // Demo: the known sets live in memory only. No KV read, no KV write. Loaded once, so an acknowledge stays.
    void import('../lib/demo').then((d) => { if (live) { setKnown(d.noveltyKnown()); setConfigured([]); setReady(true); } });
    return () => { live = false; };
  }, [demo]);

  // Spec 082 D7/D9: the whole state is read again on every refresh of the entities (a new array per refresh), on a
  // group change and after Pulse's own known/* writes: configured sources (cached for CONFIG_TTL_S), key changes,
  // the known sets (other users' acknowledgements), with the seed and rename absorption written on the way.
  // One read at a time; a refresh during a read reads once more when it ends.
  useEffect(() => {
    if (demo || !groups.length || !ents.length) return;
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    void (async () => {
      try {
        do {
          again.current = false;
          const g0 = gen.current;
          const cur = latest.current;
          if (!cur.groups.length || !cur.ents.length) break;
          try {
            const s = await readNovelty(cur.groups, cur.ents, Math.floor(Date.now() / 1000));
            if (!alive.current) return;
            if (gen.current !== g0) { again.current = true; continue; }
            setConfigured(s.configured); setChanged(s.changed); setKnown(s.known); setReady(true);
          } catch { /* a failed read keeps what is shown and writes nothing */ }
        } while (again.current && alive.current);
      } finally { busy.current = false; }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, groupKey, ents, written]);

  const items: NewItem[] = useMemo(
    () => (ready && known ? findNew(ents, configured, known.sources, known.senders, changed, Math.floor(Date.now() / 1000)) : []),
    [ready, known, ents, configured, changed],
  );

  const acknowledge = useCallback(async function acknowledge(picked: NewItem[]) {
    if (!known) return;
    const nowS = Math.floor(Date.now() / 1000);
    const plan = planAck(picked, known, ents as Ent[], await userName(), nowS);
    if (!plan) return;
    gen.current++;
    if (!demo) await saveKnown({ sources: plan.write.sources!, senders: plan.write.senders });
    gen.current++; // a read that ran during the save may have missed it
    ack.current = { plan, atS: nowS };
    setKnown(plan.next);
    setCanUndo(true);
    setTimeout(() => { if (ack.current?.plan === plan) setCanUndo(false); }, 10_000);
  }, [known, ents, demo]);

  const undo = useCallback(async () => {
    const a = ack.current;
    if (!a) return;
    // Only what this acknowledge added is taken out, from each key as re-read right before its PUT (saveUndo):
    // never the in-memory `prev`, which would overwrite other users' acknowledgements, the final Deploy's sources
    // and names a key apply replaced since this tab loaded (T0-2: last write wins).
    const removal = undoRemoval(a.plan, a.atS, Math.floor(Date.now() / 1000));
    ack.current = undefined;
    gen.current++;
    setCanUndo(false);
    if (!removal) return;
    if (!demo) await saveUndo(removal);
    gen.current++;
    setKnown((k) => (k ? applyUndo(k, removal) : k));
    if (!demo) knownChanged(); // read the store again, with whatever else changed since
  }, [demo]);

  return { items, acknowledge, undo, canUndo };
}
