import { useEffect, useState, type ReactNode } from 'react';
import { Button, Drawer, EmptyState, Skeleton, Table, Tag, Text } from '@capra/core';
import { runSearch, type Row } from '../lib/api';
import { keyHint, sampleNamesQuery, type SourceCensus } from '../lib/census';
import { cols, rowsOf, vis } from '../lib/table';
import { srcName } from './ui';
import { useCensus } from './useCensus';
import { usePulse } from '../state';

/** The "Found by" cell: the main rule (most senders), plus "+N more" when several rules matched. */
export function foundBy(s: SourceCensus): string {
  const main = [...s.srcs].sort((a, b) => b.senders - a.senders)[0]?.asset_src ?? 'unknown';
  return s.srcs.length > 1 ? `${main} +${s.srcs.length - 1} more` : main;
}

const mainSrc = (s: SourceCensus) => [...s.srcs].sort((a, b) => b.senders - a.senders)[0]?.asset_src ?? '';

/** Spec 078 D5: one row per Cribl source, counted from the last hour of heartbeats. Sorted by senders, descending. */
export type CensusLabels = { sample: string; choose: string; changing: string };
export const CENSUS_LABELS: CensusLabels = { sample: 'Sample names', choose: 'Choose key', changing: 'Changing' };

/** Spec 080 D7: a Changing row links to Measure keys (5 min) for its group, when the page offers it (`onMeasure`). */
export function CensusTable({ sources, onSample, onChoose, onMeasure, labels = CENSUS_LABELS }: { sources: SourceCensus[]; onSample: (s: SourceCensus) => void; onChoose: (s: SourceCensus) => void; onMeasure?: (s: SourceCensus) => void; labels?: CensusLabels }) {
  const sorted = [...sources].sort((a, b) => b.senders - a.senders).map((s) => ({ ...s, id: `${s.worker_group}|${s.input}` }));
  const ids = ['input', 'group', 'senders', 'how', 'names', 'act'];
  return (
    <Table aria-label="Senders per Cribl source" density="compact" appearance="flat" items={rowsOf(sorted, ids)} visibleColumns={vis(ids)}
      columns={cols([
        { id: 'input', label: 'Source', render: (_, s: SourceCensus) => srcName(s.input) },
        { id: 'group', label: 'Worker group', render: (_, s: SourceCensus) => s.worker_group },
        { id: 'senders', label: 'Senders (about)', render: (_, s: SourceCensus) => <span className="num">{s.senders.toLocaleString('en-US')}</span> },
        { id: 'how', label: 'Found by', render: (_, s: SourceCensus) => <span className="why-cell">{foundBy(s)}</span> },
        { id: 'names', label: 'Names', render: (_, s: SourceCensus) => (s.suspect
          ? <div className="row wrap"><Tag size="sm" color="warning">{labels.changing}</Tag>
            {onMeasure && <Button size="sm" variant="tertiary" onClick={() => onMeasure(s)}>Measure keys</Button>}</div>
          : <Text color="subtle">Steady</Text>) },
        { id: 'act', label: '', render: (_, s: SourceCensus) => (
          <div className="row wrap">
            <Button size="sm" variant="tertiary" onClick={() => onSample(s)}>{labels.sample}</Button>
            <Button size="sm" variant="secondary" onClick={() => onChoose(s)}>{labels.choose}</Button>
          </div>) },
      ])} />
  );
}

/** D6: up to 20 names seen in the last hour for one source, and a hint on the rule that found them. */
export function SampleNamesDrawer({ source, onClose, onChoose }: { source: SourceCensus; onClose: () => void; onChoose: (s: SourceCensus) => void }) {
  const pulse = usePulse() as ReturnType<typeof usePulse> | undefined;
  const dataset = pulse?.settings?.dataset ?? 'pulse_metrics';
  const [rows, setRows] = useState<Row[] | undefined>();
  const [error, setError] = useState<string | undefined>();
  useEffect(() => {
    let live = true;
    setRows(undefined); setError(undefined);
    runSearch(sampleNamesQuery(dataset, source.input), '-1h', 'now', 120_000, 20)
      .then((r) => { if (live) setRows(r.slice(0, 20)); })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : 'The search failed'); });
    return () => { live = false; };
  }, [dataset, source.input]);
  let body: ReactNode;
  if (error) body = <Text>{`Sample names did not load: ${error}`}</Text>;
  else if (!rows) body = <Skeleton />;
  else if (!rows.length) body = <EmptyState title="No names in the last hour" description="This source sent no heartbeats." size="md" />;
  else {
    const ids = ['asset', 'asset_src', 'heartbeats'];
    body = <Table aria-label="Sample names" density="compact" appearance="flat" items={rowsOf(rows.map((r, i) => ({ ...r, id: `${i}:${String(r.asset ?? '')}` })), ids)} visibleColumns={vis(ids)}
      columns={cols([
        { id: 'asset', label: 'Sender name', render: (_, r: Row) => String(r.asset ?? '') },
        { id: 'asset_src', label: 'Found by', render: (_, r: Row) => String(r.asset_src ?? '') },
        { id: 'heartbeats', label: 'Heartbeats', render: (_, r: Row) => String(r.heartbeats ?? '') },
      ])} />;
  }
  return (
    <Drawer isOpen onClose={onClose} title={`Sample names · ${srcName(source.input)}`} width={520}
      footer={<div className="row"><Button variant="secondary" onClick={onClose}>Close</Button><Button variant="primary" onClick={() => onChoose(source)}>Choose key</Button></div>}>
      <div className="stack">
        <Text variant="body-xs-normal" color="subtle">Last hour, up to 20 names</Text>
        {body}
        <Text>{keyHint(mainSrc(source))}</Text>
      </div>
    </Drawer>
  );
}

/** The census rows shown in a snapshot gap. Mounted only in a gap, so the census search runs only then. */
export function CensusRowsSection({ onChoose, onMeasure, labels = CENSUS_LABELS }: { onChoose: (s: SourceCensus) => void; onMeasure?: (s: SourceCensus) => void; labels?: CensusLabels }) {
  const { sources, loading, error } = useCensus();
  const [sample, setSample] = useState<SourceCensus | undefined>();
  if (loading) return <Skeleton />;
  if (!sources.length) return <EmptyState title="No senders counted" description={error ?? 'No heartbeats in the last hour.'} size="md" />;
  return <>
    <CensusTable sources={sources} onSample={setSample} onChoose={onChoose} onMeasure={onMeasure} labels={labels} />
    {sample && <SampleNamesDrawer source={sample} onClose={() => setSample(undefined)} onChoose={(s) => { setSample(undefined); onChoose(s); }} />}
  </>;
}
