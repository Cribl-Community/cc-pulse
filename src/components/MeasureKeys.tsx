import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Checkbox, Modal, Text } from '@capra/core';
import { measurePlan } from '../lib/deploy';
import { MEASURE_KEYS, MEASURE_TEXT, measureGroupsLine } from '../lib/measureKeys';
import { measureKeysPath } from '../lib/nav';

/**
 * Spec 080 D7: Measure keys (5 min) for an existing install. The confirmation names the groups and says what changes;
 * on confirm it runs measurePlan (the two pack-var PATCHes, then commit/deploy per group), and the results open the
 * Sender keys table filtered to those groups. Never runs on its own: only from the Measure keys button.
 */
export function MeasureKeysModal({ groups, initial, demo, onClose }: { groups: string[]; initial?: string[]; demo: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [picked, setPicked] = useState<string[]>(() => (initial?.length ? initial.filter((g) => groups.includes(g)) : groups));
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState('');
  const [err, setErr] = useState('');
  const chosen = groups.filter((g) => picked.includes(g));
  const flip = (g: string) => setPicked((cur) => (cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g]));

  const run = async () => {
    if (!chosen.length) return;
    setErr('');
    if (demo) { navigate(measureKeysPath(chosen)); return; }
    setBusy(true);
    let step = '';
    try {
      for (const st of measurePlan(chosen)) { step = st.title; setAt(step); await st.run(); }
      setBusy(false);
      navigate(measureKeysPath(chosen));
    } catch (e) {
      setBusy(false);
      setErr(`${step ? `${step}: ` : ''}${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const footer = <>
    <Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
    <Button variant="primary" pending={busy} disabled={busy || !chosen.length} onClick={() => { void run(); }}>{err ? 'Try again' : 'Measure keys'}</Button>
  </>;
  return (
    <Modal isOpen size="md" title={`${MEASURE_KEYS}?`} onClose={() => { if (!busy) onClose(); }} footer={footer}>
      <div className="stack">
        {groups.length > 1 && <div className="stack-sm" role="group" aria-label="Worker groups">
          <Text variant="body-sm-semibold">Worker groups</Text>
          {groups.map((g) => <Checkbox key={g} checked={picked.includes(g)} disabled={busy} onChange={() => flip(g)}>{g}</Checkbox>)}
        </div>}
        <Text>{measureGroupsLine(chosen)}</Text>
        <Alert appearance="warning">{MEASURE_TEXT}</Alert>
        <Text variant="body-sm-normal" color="subtle">The results open in the Sender keys table, one row per source with the senders each key gives.</Text>
        {demo && <Alert appearance="info" title="Demo">The demo has no Cribl behind it, so nothing is changed: you go straight to the table.</Alert>}
        {busy && at && <Text variant="body-sm-normal" color="subtle">{`Running: ${at}`}</Text>}
        {err && <Alert appearance="danger" title="Measure keys did not start">{err}</Alert>}
      </div>
    </Modal>
  );
}
