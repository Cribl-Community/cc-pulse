import { useState } from 'react';
import { Modal, Text } from '@capra/core';
import { setOverrides } from '../lib/deploy';
import { RETIRE_BODY, retireOverrides, retireTitle } from '../lib/retire';
import { usePulse } from '../state';

export type RetireSender = { input: string; asset: string; last_seen: number };

/** Spec 087: confirm, then retire. Nothing is written until Confirm; in demo mode nothing is written at all. */
export function RetireModal({ senders, names, isOpen, onClose, onDone }: {
  senders: RetireSender[]; names?: string[]; isOpen: boolean; onClose: () => void; onDone?: (ok: boolean) => void;
}) {
  const { demo, applyOverride } = usePulse();
  const [err, setErr] = useState<string>();
  const confirm = async () => {
    // D14: a retired sender leaves the fleet rows (Sender page, Senders table, Overview counts) at once, not at the
    // next pulse_state run. applyOverride drops the retire rows; in demo mode only the rows on screen change.
    if (demo) { retireOverrides(senders, 'Retired.').forEach((o) => applyOverride(o)); onClose(); onDone?.(true); return; }
    try {
      let user = '';
      try { user = (await window.getCriblUser?.())?.username ?? ''; } catch { /* no user */ }
      const list = retireOverrides(senders, `Retired by ${user}.`);
      await setOverrides(list);
      list.forEach((o) => applyOverride(o));
      setErr(undefined); onClose(); onDone?.(true);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); onDone?.(false); }
  };
  return (
    <Modal isOpen={isOpen} title={retireTitle(senders.length)} confirmButtonText="Retire" onClose={onClose} onConfirm={() => void confirm()}>
      {names && names.length > 0 && <Text>{names.join(', ')}</Text>}
      <Text>{RETIRE_BODY}</Text>
      {err && <Text color="subtle">{err}</Text>}
    </Modal>
  );
}
