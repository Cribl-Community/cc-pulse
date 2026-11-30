// Spec 043 §9: "Replace edits and upgrade the pack…" from a group row's ⋯ menu. The confirmation lists the edits and
// says they are lost; the merge export is saved in a backup slot before the pack is replaced.
import { useState } from 'react';
import { Modal, Text } from '@capra/core';
import { replacePackPlan } from '../lib/backup';
import type { GroupPackEdit } from '../lib/deploy';
import { PACK_VERSION } from '../lib/deploy';
import { runSteps, type PlanState } from '../lib/plan';
import { valueText } from '../lib/review';
import { RunStatus } from './BackupsDrawer';

export function ReplaceEdits({ group, edits, demo, searchLoad, onClose, onDone }: {
  group: string; edits: GroupPackEdit[]; demo: boolean; searchLoad?: unknown; onClose: () => void; onDone?: () => void;
}) {
  const [steps] = useState(() => replacePackPlan(group, { searchLoad }));
  const [status, setStatus] = useState<PlanState>({});
  const [running, setRunning] = useState(false);
  const started = Object.keys(status).length > 0;
  const done = started && steps.every((s) => status[s.id]?.s === 'done');
  const go = async () => {
    if (demo) { onClose(); return; }
    setRunning(true);
    try { const r = await runSteps(steps, 0, {}, setStatus); if (r.failedAt < 0) onDone?.(); } finally { setRunning(false); }
  };
  return (
    <Modal isOpen title={`Replace edits and upgrade the pack on ${group}?`} size="lg"
      confirmButtonText={started ? 'Close' : 'Replace edits and upgrade'} cancelButtonText={started ? null : 'Cancel'}
      onConfirm={() => (started ? onClose() : void go())} onClose={onClose}>
      <div className="stack-sm">
        {!started && <>
          <Text>{`These ${edits.length} edit${edits.length === 1 ? '' : 's'} on ${group} are lost when the pack is upgraded to ${PACK_VERSION}:`}</Text>
          <ul>{edits.map((e, i) => <li key={i}>{`${e.file} · ${e.path}: ${valueText(e.onGroup)} (shipped: ${valueText(e.shipped)})`}</li>)}</ul>
          <Text variant="body-sm-normal" color="subtle">Before the upgrade, the pack as it is now is saved in a backup slot (Setup {'→'} Backups); Restore imports it again.</Text>
        </>}
        {running && <Text color="subtle">Working…</Text>}
        <RunStatus steps={steps} status={status} />
        {done && <Text>Done: the pack on the group is the shipped one, committed and deployed to its workers.</Text>}
      </div>
    </Modal>
  );
}
