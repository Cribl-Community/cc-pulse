import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Drawer, Modal, SelectField, Text, TextArea, TextField } from '@capra/core';
import { runSearch } from '../lib/api';
import { CRIT, saveAssetInfo, type AssetInfo, type Criticality } from '../lib/inventory';
import { retiredQuery } from '../lib/kql';
import { knownSeen, nameConflict, stampLastInput } from '../lib/senderNames';
import { usePulse } from '../state';

const CRIT_ITEMS = ([1, 2, 3, 4] as Criticality[]).map((c) => ({ id: String(c), label: CRIT[c].long,
  description: ['Revenue, security or safety impact — page someone', 'Important; fix within hours', 'Normal business hours', 'Lab, test, best effort'][c - 1] }));

const MAX_DISPLAY_NAME = 80;

/** Edit the slow-changing facts about an asset (owner, criticality…). Saved to app KV + lookup pulse_assets.csv. */
export function AssetInfoDrawer({ asset, isOpen, onClose, quiet = [] }: {
  asset: string; isOpen: boolean; onClose: () => void;
  /** Gone-quiet rows already loaded on the Senders page (asset, input). */
  quiet?: { asset: string; input: string }[];
}) {
  const { demo, rawInventory: inventory, setInventory, clusters, rules, entities, settings } = usePulse();
  const [loadedQuiet, setLoadedQuiet] = useState<{ asset: string; input: string }[]>([]);
  useEffect(() => {
    if (!isOpen || demo || !settings) return;
    const ac = new AbortController();
    runSearch(retiredQuery(settings), '-7d', 'now', 180_000, 2000, { signal: ac.signal })
      .then((rows) => {
        if (ac.signal.aborted) return;
        setLoadedQuiet(rows.flatMap((r) => {
          const a = String(r.asset ?? '').trim();
          const input = String(r.input ?? '').trim();
          return a && input ? [{ asset: a, input }] : [];
        }));
      })
      .catch(() => { if (!ac.signal.aborted) setLoadedQuiet([]); });
    const stop = () => ac.abort();
    return stop;
  }, [isOpen, demo, settings]);
  const seen = useMemo(() => knownSeen(
    entities.map((x) => ({ asset: String(x.asset), input: String(x.input) })),
    [...quiet, ...loadedQuiet],
    inventory,
  ), [entities, quiet, loadedQuiet, inventory]);
  const [f, setF] = useState<AssetInfo>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [nameErr, setNameErr] = useState<string>();
  const [pending, setPending] = useState<AssetInfo>();
  useEffect(() => { if (isOpen) { setF(inventory[asset] ?? {}); setErr(undefined); setNameErr(undefined); setPending(undefined); } }, [isOpen, asset]); // eslint-disable-line
  const teams = [...new Set(Object.values(inventory).map((i) => i.team).filter(Boolean))].sort() as string[];
  const set = (k: keyof AssetInfo) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const validateName = (name?: string) => {
    const t = (name ?? '').trim();
    if (!t) return undefined;
    if (t.includes(',')) return 'Display names cannot contain a comma.';
    if (t.length > MAX_DISPLAY_NAME) return 'Display names are limited to 80 characters.';
    return nameConflict(inventory, seen, asset, t) ?? undefined;
  };

  const trimmedName = (name?: string) => (name ?? '').trim();
  const nameChanged = () => trimmedName(inventory[asset]?.name) !== trimmedName(f.name);

  async function applySave(info: AssetInfo) {
    const nErr = validateName(info.name);
    if (nErr) { setNameErr(nErr); return; }
    setBusy(true); setErr(undefined);
    try {
      if (demo) {
        const cleaned = { ...info };
        if (cleaned.name !== undefined) {
          const n = cleaned.name.trim();
          if (!n) delete cleaned.name;
          else cleaned.name = n;
        }
        const stamped = stampLastInput(cleaned, asset, seen);
        setInventory({ ...inventory, [asset]: { ...stamped, updatedAt: new Date().toISOString() } });
        onClose();
      } else {
        const r = await saveAssetInfo(inventory, asset, stampLastInput(info, asset, seen), { clusters, rules, seen }); setInventory(r.inv);
        if (r.lookupError) setErr(`Saved in Pulse, but the Search lookups pulse_names.csv and pulse_assets.csv were not updated (alerts may not show your changes yet): ${r.lookupError}`);
        else onClose();
      }
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  function trySave() {
    const nErr = validateName(f.name);
    if (nErr) { setNameErr(nErr); return; }
    setNameErr(undefined);
    if (!demo && nameChanged()) { setPending(f); return; }
    void applySave(f);
  }

  return (
    <>
    <Drawer isOpen={isOpen} onClose={onClose} title={`Sender info · ${asset}`} width={480}
      footer={<div className="row"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="primary" pending={busy} onClick={() => trySave()}>Save</Button></div>}>
      <div className="stack">
        <Text color="subtle">Facts that rarely change. They rank the Overview, appear on every page and are added to alert messages ("Pulse [P1 · Payments] …").</Text>
        <SelectField label="Criticality" placeholder="Not classified" items={CRIT_ITEMS} value={f.criticality ? String(f.criticality) : null}
          onChange={(v) => setF((p) => ({ ...p, criticality: v ? (Number(v) as Criticality) : undefined }))} />
        <div className="row2">
          <TextField label="Owning team" value={f.team ?? ''} onChange={set('team')} helperText={teams.length ? `Existing: ${teams.slice(0, 6).join(', ')}` : undefined} />
          <TextField label="Display name" value={f.name ?? ''} onChange={(v) => { setF((p) => ({ ...p, name: v })); setNameErr(undefined); }}
            helperText={nameErr ?? 'Shown in alerts and across the app. Up to 80 characters. A comma is not allowed.'} />
        </div>
        <TextField label="Contact / on-call" value={f.contact ?? ''} onChange={set('contact')} placeholder="#team-oncall, team@example.com" />
        <div className="row2"><TextField label="Environment" value={f.environment ?? ''} onChange={set('environment')} placeholder="prod" />
          <TextField label="Location" value={f.location ?? ''} onChange={set('location')} placeholder="Paris DC2" /></div>
        <TextArea label="Description" value={f.description ?? ''} onChange={set('description')} autoSize={{ minRows: 2, maxRows: 5 }} />
        <TextField label="Runbook URL" value={f.runbook ?? ''} onChange={set('runbook')} placeholder="https://…" />
        <TextField label="Tags" value={f.tags ?? ''} onChange={set('tags')} placeholder="pci, k8s" />
        <TextField label="HA cluster" value={f.cluster ?? ''} onChange={set('cluster')} placeholder="fw-par-edge" helperText={Object.keys(clusters).length ? `Existing: ${Object.keys(clusters).slice(0, 5).join(', ')}. A silent member is covered while enough of its cluster sends.` : 'Senders that back each other up. A silent member is covered while enough of its cluster sends.'} />
        {err && <Alert appearance="warning" title="Not fully saved">{err}</Alert>}
        {f.updatedAt && <Text variant="body-xs-normal" color="subtle">Last updated {new Date(f.updatedAt).toLocaleString()}</Text>}
      </div>
    </Drawer>
    <Modal isOpen={!!pending} title="Replace Search lookups?" confirmButtonText="Save" onClose={() => setPending(undefined)}
      onConfirm={() => { const info = pending!; setPending(undefined); void applySave(info); }}>
      <Text>Pulse writes the inventory to app storage and replaces the Search lookups pulse_names.csv and pulse_assets.csv. Existing lookup rows not in this inventory are removed.</Text>
    </Modal>
    </>
  );
}