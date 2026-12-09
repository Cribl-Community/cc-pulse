import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, Modal, Text } from '@capra/core';
import { usePulse } from '../state';
import { runSearch } from '../lib/api';
import { keyCountQuery, lookbackSeconds } from '../lib/kql';
import { setOverrides } from '../lib/deploy';
import { describeRule } from '../lib/identity';
import { formatClock, formatTs } from '../lib/timefmt';
import { SETTLE_S, afterCountText, splitAtChange, countSummary, keyChangeStatus, oldNames, oldNameOverrides, type KeyChange, type KeyRow, type RollCallAt } from '../lib/keyChange';
import type { SearchLoad } from '../lib/cadence';
import type { Tz } from '../lib/timefmt';

const APPEARANCE = { waiting: 'info', late: 'warning', counted: 'success' } as const;

export type KeyChangeNoticeProps = {
  /** When the counts on screen were computed (epoch s): the snapshot's computed_at, or a Compute now. */
  change: KeyChange; sourceName: string; stateAsOf?: number; load: SearchLoad; rollCall?: RollCallAt; tz: Tz;
  shownN: number; group: string; onOpen?: () => void;
  /** Called after a successful Retire, so the page keeps this notice (and its "N names retired") on screen. */
  onRetired?: () => void;
  /** Called with the Count now rows, so the sources table can show them until Pulse's own count catches up. */
  onCounted?: (rows: KeyRow[]) => void;
  /** Count now rows saved before a reload; they seed the rows. */
  savedRows?: KeyRow[];
};

/** Spec 074: what a sender key change means for the count, and a Count now that never runs by itself.
 *  The result stays in memory (never KV). */
export function KeyChangeNotice({ change, sourceName, stateAsOf, load, rollCall, tz, shownN, group, onOpen, onRetired, onCounted, savedRows }: KeyChangeNoticeProps) {
  const { settings, demo, fleet, applyOverride } = usePulse();
  const [open, setOpen] = useState(false);
  const [ticked, setTicked] = useState<string[]>([]);
  const [writing, setWriting] = useState(false);
  const [writeError, setWriteError] = useState<string | undefined>();
  const [retired, setRetired] = useState<number | undefined>();
  // Retired here: a name only Count now saw is not a row applyOverride can mark muted.
  const [retiredNames, setRetiredNames] = useState<string[]>([]);
  const [rows, setRows] = useState<KeyRow[] | undefined>(savedRows);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const nowS = Math.floor(Date.now() / 1000);
  const status = keyChangeStatus({ change, stateAsOf, load, rollCall, nowS, tz });
  // Before the change settles, every worker may not run the new key yet and countSummary would say 0: Count now waits.
  const settledS = change.atS + SETTLE_S;
  const [, setTick] = useState(0);
  useEffect(() => {
    const wait = settledS * 1000 - Date.now();
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setTick((n) => n + 1), wait + 500);
    return () => clearTimeout(t);
  }, [settledS]);
  const settled = nowS >= settledS;

  const countNow = async () => {
    setBusy(true); setError(undefined);
    try {
      if (demo) {
        const d = await import('../lib/demo');
        const got = d.keyCount(change.input) as KeyRow[];
        setRows(got); onCounted?.(got);
      } else {
        const earliest = `-${Math.max(60, nowS - change.atS + 60)}s`;
        const r = await runSearch(keyCountQuery(settings, group, change.input, change.atS), earliest, 'now');
        const got = r.map((x) => ({ asset: String(x.asset), key_src: String(x.key_src ?? ''), last_seen: Number(x.last_seen) }));
        setRows(got); onCounted?.(got);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // D5: the names that stopped at the change (snapshot rows of this source plus any Count now rows).
  const mine = fleet.filter((e) => e.group === group && e.input === change.input);
  const snapshot: KeyRow[] = mine.map((e) => ({ asset: e.asset, key_src: e.key_src, last_seen: e.last_seen }));
  // A name already muted (retired here, or by hand) is not offered again.
  const muted = new Set(mine.filter((e) => e.state === 'muted').map((e) => e.asset));
  const old = oldNames(snapshot, change, nowS, rows).filter((o) => !muted.has(o.asset) && !retiredNames.includes(o.asset));
  const lookbackForSplit = lookbackSeconds(settings.learning.LOOKBACK);
  const countedSplit = status.phase === 'counted' ? splitAtChange(snapshot, change, lookbackForSplit, nowS) : undefined;
  const sure = old.filter((o) => o.ticked).length;
  const lookbackS = lookbackSeconds(settings.learning.LOOKBACK);
  // A snapshot from before the change can hold a last_seen up to a period older than the name's last heartbeat, which
  // comes at most SETTLE_S after the change: the mute runs from there, so it never ends while the name is still listed.
  const muteFrom = (o: KeyRow) => ({ ...o, last_seen: Math.max(Number(o.last_seen), settledS) });
  const untilS = Math.max(0, ...old.map((o) => muteFrom(o).last_seen)) + lookbackS + 3600;
  // The mute ends a day or more from now: the date matters, not only the clock.
  const untilText = formatTs(untilS, tz).slice(0, 16);
  const windowText = settings.learning.LOOKBACK.replace(/^-/, '').replace(/^(\d+)\s*([a-z]+)$/i, '$1 $2');

  const openModal = () => { setTicked(old.filter((o) => o.ticked).map((o) => o.asset)); setWriteError(undefined); setOpen(true); };
  const flip = (a: string) => setTicked((t) => (t.includes(a) ? t.filter((x) => x !== a) : [...t, a]));
  const confirm = async () => {
    setWriting(true); setWriteError(undefined);
    try {
      const list = oldNameOverrides(old.filter((o) => ticked.includes(o.asset)).map(muteFrom), change, lookbackS);
      if (!demo) await setOverrides(list); // demo: the rows on screen only, like the other demo writes
      list.forEach((o) => applyOverride(o));
      setRetired(list.length); setRetiredNames((cur) => [...cur, ...list.map((o) => o.asset)]); setOpen(false); onRetired?.();
    } catch (e) {
      setWriteError(e instanceof Error ? e.message : String(e));
    } finally {
      setWriting(false);
    }
  };

  return (
    <Alert appearance={APPEARANCE[status.phase]} title={sourceName}>
      <Text>{status.text}</Text>
      <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
        <Button variant="secondary" onClick={countNow} disabled={busy || !settled}>{busy ? 'Counting…' : 'Count now'}</Button>
        {!settled && <Text variant="body-xs-normal" color="subtle">{`Count now is available from ${formatClock(settledS, tz)}, once every worker runs the new key.`}</Text>}
        {onOpen && <Button variant="secondary" onClick={onOpen}>Open</Button>}
      </div>
      {error && <Alert appearance="danger">{error}</Alert>}
      {(rows || countedSplit) && <div><Text>{countedSplit ? afterCountText(countedSplit, change, tz) : countSummary(rows ?? [], shownN, change, tz)}</Text></div>}
      {/* Only names found by a rule outside the new key are sure to stop; the others may just send rarely, so they
          are offered unticked in the modal but not announced. */}
      {sure > 0 && (
        <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
          <Text>{sure === 1 ? '1 old name stops at the change. It will show as missing.' : `${sure} old names stop at the change. They will show as missing.`}</Text>
          <Button variant="secondary" onClick={openModal}>Retire old names…</Button>
        </div>
      )}
      {retired !== undefined && <div><Text>{retired === 1 ? '1 name retired' : `${retired} names retired`}</Text></div>}
      {open && (
        <Modal isOpen size="md" title="Retire old names?" onClose={() => setOpen(false)} footer={
          <>
            <Button variant="secondary" disabled={writing} onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" disabled={writing || ticked.length === 0} onClick={() => { void confirm(); }}>{writing ? 'Retiring…' : 'Retire'}</Button>
          </>
        }>
          <div className="stack">
            {writeError && <Alert appearance="danger">{writeError}</Alert>}
            {old.map((o) => (
              <Checkbox key={o.asset} checked={ticked.includes(o.asset)} disabled={writing} onChange={() => flip(o.asset)}>
                {`${o.asset} · last seen ${formatClock(Number(o.last_seen), tz)} · found by ${describeRule(o.key_src)}`}
              </Checkbox>
            ))}
            <Text>{`Pulse mutes these names until they leave the ${windowText} window (until ${untilText}), so they don't alert or count as expected. This rewrites the Search lookup pulse_overrides.csv.`}</Text>
          </div>
        </Modal>
      )}
    </Alert>
  );
}
