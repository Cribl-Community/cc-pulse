// Spec 043 §7/§9: the Backups Drawer (Setup → ⋯ on the Search card → Backups…) and the confirmed runs behind it.
// Restore… and Replace edits… only start after a confirmation that names what is written. No DELETE, no browser storage.
import { useState } from 'react';
import { Alert, Button, Drawer, Modal, Table, Text } from '@capra/core';
import { holdsText, loadBackupIndex, restorePlan, restoreQuestion, whenText, type BackupIndexEntry } from '../lib/backup';
import type { Step } from '../lib/deploy';
import { runSteps, type PlanState } from '../lib/plan';
import { cols, rowsOf, vis } from '../lib/table';
import { LOAD_LABEL } from '../lib/deployStatus';
import { normalizeLoad } from '../lib/cadence';
import { useMountedLoad } from './useMountedLoad';

const COLS = ['when', 'version', 'load', 'holds', 'restore'] as const;

/** Sample slots shown in demo, which reads and writes nothing. */
const DEMO_BACKUPS: BackupIndexEntry[] = [
  { slot: 0, at: '2026-11-24T10:42:00Z', n: 2, app: '1.2.0', load: 'standard', counts: { saved: 7, notifications: 12, lookups: 3 } },
  { slot: 1, at: '2026-11-20T09:15:00Z', n: 1, app: '1.1.0', load: 'economy', counts: { saved: 6, notifications: 12, lookups: 3 } },
];

/** The steps of a confirmed run, one line each, with its outcome. */
export function RunStatus({ steps, status }: { steps: Step[]; status: PlanState }) {
  if (!Object.keys(status).length) return null;
  return (
    <div className="stack-sm" aria-label="Progress">
      {steps.map((st) => {
        const x = status[st.id];
        return <Text key={st.id} variant="body-sm-normal" color={x?.s === 'failed' ? 'attention' : 'subtle'}>{`${st.title}: ${x?.s ?? 'pending'}${x?.msg ? ` · ${x.msg}` : ''}`}</Text>;
      })}
    </div>
  );
}

export function BackupsDrawer({ demo, searchLoad, onClose, onDone }: { demo: boolean; searchLoad?: unknown; onClose: () => void; onDone?: () => void }) {
  const [list, setList] = useState<BackupIndexEntry[] | null>(demo ? DEMO_BACKUPS : null);
  const [ask, setAsk] = useState<BackupIndexEntry | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [status, setStatus] = useState<PlanState>({});
  const [running, setRunning] = useState(false);
  useMountedLoad((alive) => { if (!demo) void loadBackupIndex().then((i) => { if (alive()) setList(i); }, () => { if (alive()) setList([]); }); });

  const go = async () => {
    const e = ask; setAsk(null);
    if (!e || demo) return;
    const plan = restorePlan(e.slot, { searchLoad, pack: e.pack ? { group: e.pack.group } : false });
    setSteps(plan); setStatus({}); setRunning(true);
    try { const r = await runSteps(plan, 0, {}, setStatus); if (r.failedAt < 0) onDone?.(); } finally { setRunning(false); }
  };
  const rows = [...(list ?? [])].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return (
    <Drawer isOpen title="Backups" onClose={onClose} width={860}>
      <div className="stack">
        <Text variant="body-sm-normal" color="subtle">Pulse saves what a Search deploy is about to overwrite in 5 rotating slots. The oldest is replaced; nothing is deleted. Restoring never touches Stream, except a slot that holds a pack.</Text>
        {demo && <Alert appearance="info" title="Demo data">Restore does nothing in demo.</Alert>}
        {list === null ? <Text color="subtle">Reading the backups…</Text>
          : rows.length === 0 ? <Text color="subtle">No backups yet. The first Search deploy saves one.</Text>
          : <Table density="compact" appearance="flat" aria-label="Backups"
            items={rowsOf(rows.map((e) => ({ id: String(e.slot), when: whenText(e.at), version: `Pulse ${e.app}`,
              load: LOAD_LABEL[normalizeLoad(e.load)], holds: holdsText(e), restore: 'Restore…', e })), [...COLS])}
            visibleColumns={vis([...COLS])}
            columns={cols([{ id: 'when', label: 'When' }, { id: 'version', label: 'Pulse version' }, { id: 'load', label: 'Load' }, { id: 'holds', label: 'Holds' },
              { id: 'restore', label: '', render: (_v: string, r: { e: BackupIndexEntry }) => (
                <Button size="sm" variant="secondary" disabled={running} onClick={() => setAsk(r.e)}>{'Restore…'}</Button>) }])} />}
        <RunStatus steps={steps} status={status} />
      </div>
      <Modal isOpen={!!ask} title="Restore this backup?" confirmButtonText="Restore" cancelButtonText="Cancel"
        onConfirm={() => void go()} onClose={() => setAsk(null)}>
        {ask && <div className="stack-sm">
          <Text>{restoreQuestion(ask)}</Text>
          <Text variant="body-sm-normal" color="subtle">The first step saves the current state in a backup slot, so this can be undone.</Text>
        </div>}
      </Modal>
    </Drawer>
  );
}
