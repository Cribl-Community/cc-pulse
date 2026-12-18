import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, Modal, Table, Tag, Text, Toast } from '@capra/core';
import { quickConnectText } from '../lib/quickConnect';
import { measurePlan } from '../lib/deploy';
import { measureKeysPath } from '../lib/nav';
import type { NewItem } from '../lib/novelty';
import { cols, rowsOf, vis } from '../lib/table';
import { fmtDur } from '../lib/model';
import { Section, assetPath, srcName } from './ui';

export const NEW_SINCE_TITLE = 'New since last acknowledged';
/** D9: the one-source confirmation. */
export const MEASURE_ONE_TEXT = 'Workers send extra rows for this source for 5 minutes. Nothing else changes.';
const COLUMNS = ['What', 'Name', 'Source', 'Worker group', 'Last heard', 'Found by', 'Actions'];

const WHAT: Record<NewItem['kind'], string> = { source: 'Source', sender: 'Sender', burst: 'Senders', 'over-cap': 'Senders' };
export const overCapText = (input: string) => `Too many names to track on ${srcName(input)}. This usually means names change: check Sender names.`;
export const burstText = (count: number, input: string) => `${count} new senders on ${srcName(input)}, names may be changing`;
const nameOf = (i: NewItem) => (i.kind === 'source' ? srcName(i.input) : i.kind === 'sender' ? i.asset : i.kind === 'burst' ? burstText(i.count, i.input) : overCapText(i.input));
const ackLabel = (i: NewItem) => (i.kind === 'burst' ? `Acknowledge all ${i.count}` : 'Acknowledge');
const itemKey = (i: NewItem) => `${i.kind}|${i.group}|${i.input}|${i.kind === 'sender' ? i.asset : ''}`;

/** Measure keys for ONE source: measurePlan inputs = [that source], then Sender keys filtered on it. */
function MeasureOne({ group, input, demo, onClose }: { group: string; input: string; demo: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async () => {
    setErr('');
    if (demo) { navigate(measureKeysPath([group], input)); return; }
    setBusy(true);
    let step = '';
    try {
      for (const st of measurePlan([group], { inputs: [input] })) { step = st.title; await st.run(); }
      setBusy(false);
      navigate(measureKeysPath([group], input));
    } catch (e) {
      setBusy(false);
      setErr(`${step ? `${step}: ` : ''}${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const footer = <>
    <Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
    <Button variant="primary" pending={busy} disabled={busy} onClick={() => { void run(); }}>{err ? 'Try again' : 'Measure keys'}</Button>
  </>;
  return (
    <Modal isOpen size="md" title={`Measure keys on ${srcName(input)}?`} onClose={() => { if (!busy) onClose(); }} footer={footer}>
      <div className="stack">
        <Text>{`Pulse sets the probe variables on worker group ${group} for the source ${input} only, then commits and deploys it.`}</Text>
        <Alert appearance="warning">{MEASURE_ONE_TEXT}</Alert>
        <Text variant="body-sm-normal" color="subtle">The results open in the Sender keys table, filtered on this source.</Text>
        {demo && <Alert appearance="info" title="Demo">The demo has no Cribl behind it, so nothing is changed: you go straight to the table.</Alert>}
        {err && <Alert appearance="danger" title="Measure keys did not start">{err}</Alert>}
      </div>
    </Modal>
  );
}

/** Spec 082 D9: the Overview Section. Rendered only when there is at least one item. */
export function NewSince({ items, acknowledge, undo, demo, nowS, inputOf }: {
  items: NewItem[]; acknowledge: (picked: NewItem[]) => Promise<void>; undo: () => Promise<void>; demo: boolean; nowS: number;
  /** The sender page needs the entity's own input id (with :udp), not the source key. */
  inputOf: (i: Extract<NewItem, { kind: 'sender' }>) => string;
}) {
  const navigate = useNavigate();
  const [measure, setMeasure] = useState<{ group: string; input: string }>();
  const [confirmAll, setConfirmAll] = useState(false);
  const [err, setErr] = useState('');
  if (!items.length && !confirmAll) return null;

  const ack = async (picked: NewItem[]) => {
    setErr('');
    try {
      await acknowledge(picked);
      Toast.info(picked.length === 1 ? `${nameOf(picked[0]).slice(0, 80)} acknowledged` : `${picked.length} items acknowledged`, {
        duration: 10_000, action: { label: 'Undo', onClick: () => { void undo(); } },
      });
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const watch = (group: string) => navigate(`/settings/setup?view=stream&sourcesOf=${encodeURIComponent(group)}`);
  const measureBtn = (i: NewItem) => <Button size="sm" variant="secondary" onClick={() => setMeasure({ group: i.group, input: i.input })}>Measure keys</Button>;
  const ackBtn = (i: NewItem) => <Button size="sm" variant="tertiary" onClick={() => { void ack([i]); }}>{ackLabel(i)}</Button>;

  const actions = (i: NewItem) => {
    if (i.kind === 'source') return <div className="row">{measureBtn(i)}{!i.watched && i.reason === 'quickconnect' && <Text variant="body-sm-normal" color="subtle">{quickConnectText([])}</Text>}{!i.watched && i.reason !== 'quickconnect' && <Button size="sm" variant="secondary" onClick={() => watch(i.group)}>Watch it</Button>}{ackBtn(i)}</div>;
    if (i.kind === 'sender') return <div className="row"><Link className="lk" to={assetPath({ asset: i.asset, input: inputOf(i), group: i.group })}>Open</Link>{ackBtn(i)}</div>;
    if (i.kind === 'burst') return <div className="row">{measureBtn(i)}<Link className="lk" to={`/sender-names?source=${encodeURIComponent(`${i.group}|${i.input}`)}`}>Sender names</Link>{ackBtn(i)}</div>;
    return <div className="row">{ackBtn(i)}</div>;
  };
  const rows = items.map((i) => ({
    id: itemKey(i), item: i, what: WHAT[i.kind], name: nameOf(i), source: srcName(i.input), group: i.group,
    last: i.kind === 'source' || i.kind === 'sender' ? i.lastSeenS : 0, found: i.kind === 'source' ? i.keySrc ?? '' : i.kind === 'sender' ? i.keySrc : '',
  }));
  const dash = <Text color="subtle">—</Text>;
  const ids = ['what', 'name', 'source', 'group', 'last', 'found', 'actions'];

  return (<>
    <Section span={12} title={NEW_SINCE_TITLE} description="sources and senders Pulse has not seen before; they stay until someone acknowledges them"
      action={<Button size="sm" variant="secondary" onClick={() => setConfirmAll(true)}>Acknowledge all</Button>}>
      {err && <Alert appearance="danger" title="Could not acknowledge">{err}</Alert>}
      <Table density="compact" appearance="flat" items={rowsOf(rows, ids)} visibleColumns={vis(ids)}
        columns={cols([
          { id: 'what', label: COLUMNS[0], render: (_, r) => <span className="row"><Tag size="sm" color="default">{r.what}</Tag>{r.item.kind === 'source' && !r.item.watched && <Tag size="sm" color="warning">Not watched</Tag>}</span> },
          { id: 'name', label: COLUMNS[1], render: (_, r) => <Text variant="body-sm-normal">{r.name}</Text> },
          { id: 'source', label: COLUMNS[2], render: (_, r) => <span title={r.item.input}>{r.source}</span> },
          { id: 'group', label: COLUMNS[3] },
          { id: 'last', label: COLUMNS[4], render: (_, r) => (r.last ? `${fmtDur(Math.max(0, nowS - r.last))} ago` : dash) },
          { id: 'found', label: COLUMNS[5], render: (_, r) => r.found || dash },
          { id: 'actions', label: COLUMNS[6], render: (_, r) => actions(r.item) }])} />
    </Section>
    {measure && <MeasureOne group={measure.group} input={measure.input} demo={demo} onClose={() => setMeasure(undefined)} />}
    <Modal isOpen={confirmAll} title={`Acknowledge all ${items.length} new item${items.length === 1 ? '' : 's'}?`} confirmButtonText="Acknowledge all"
      onConfirm={() => { setConfirmAll(false); void ack(items); }} onClose={() => setConfirmAll(false)}>
      <Text>{`Pulse adds ${items.length} new item${items.length === 1 ? '' : 's'} to the sources and senders it already knows, so they stop showing here. You can undo it for 10 seconds.`}</Text>
    </Modal>
  </>);
}
