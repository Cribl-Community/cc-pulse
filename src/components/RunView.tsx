/* Spec 062 D1: the run view. One Capra Table per lane (#, Step, Status, Duration, Result), following the Tables page
   template; a failed row's error (for an ApiError: method, path, HTTP status and the first 2 KB of the body) opens in a
   Collapse under its lane's table. Before a run every status is waiting. Live runs pass onRetry / onSkip, so a failed
   row offers Retry from here and Skip; a kept run (runs/last) is read-only. */
import { useEffect, useState } from 'react';
import { Button, Collapse, IconButton, Menu, Table, Tag, Text, type TagColor } from '@capra/core';
import { EllipsisVertical } from '@capra/icons';
import { cols, rowsOf, vis } from '../lib/table';
import { durationText, errorText, prettyBody, runOutcome, type RunLog, type RunLogStep, type RunStatus } from '../lib/runLog';

const TONE: Record<RunStatus, TagColor> = { waiting: 'default', running: 'info', done: 'success', failed: 'danger', skipped: 'warning', 'not run': 'default', kept: 'info' };
const COLS = ['n', 'title', 'status', 'duration', 'result', 'actions'];

const domId = (kind: 'row' | 'err', id: string) => `run-${kind}-${id.replace(/[^A-Za-z0-9_-]/g, '_')}`;
const pretty = prettyBody;

function ErrorDetail({ step }: { step: RunLogStep }) {
  const e = step.err;
  return (
    <div className="stack-sm">
      {(e?.method || e?.path) && <Text variant="body-sm-normal">{`Request: ${[e?.method, e?.path].filter(Boolean).join(' ')}`}</Text>}
      {typeof e?.status === 'number' && <Text variant="body-sm-normal">{`HTTP status: ${e.status}`}</Text>}
      <Text variant="body-sm-normal">{`Error: ${e?.message ?? step.msg ?? 'failed'}`}</Text>
      {step.startedAt && <Text variant="body-sm-normal" color="subtle">{`Started ${step.startedAt.slice(0, 19).replace('T', ' ')} UTC${typeof step.ms === 'number' ? ` · took ${durationText(step.ms)}` : ''}`}</Text>}
      {e?.body && <>
        <Text variant="body-sm-semibold">Response body (first 2 KB)</Text>
        <pre className="run-err-body">{pretty(e.body)}</pre>
      </>}
      <div className="row"><Button size="sm" variant="secondary" onClick={() => { void navigator.clipboard?.writeText(errorText(step)); }}>Copy the error</Button></div>
    </div>
  );
}

type Row = RunLogStep & { n: number; duration: string; result: string };

export function RunView({ log, lanes = [], focus, busy = false, onRetry, onSkip }: {
  log: RunLog;
  /** Lane titles, in order; a lane of the log missing here is listed under its id. */
  lanes?: { id: string; title: string }[];
  /** A step id to scroll to, its error open (the card's "failed at … — details" link). */
  focus?: string;
  /** A run or a retry is in progress: Retry from here and Skip wait. */
  busy?: boolean;
  onRetry?: (stepId: string) => void;
  onSkip?: (stepId: string) => void;
}) {
  // Opened or closed by the user; the focused step's error is open until it is closed.
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const isOpen = (id: string) => toggled.get(id) ?? id === focus;
  const toggle = (id: string, on: boolean) => setToggled((cur) => new Map(cur).set(id, on));
  useEffect(() => {
    if (!focus) return;
    const t = setTimeout(() => document.getElementById(domId('row', focus))?.scrollIntoView({ block: 'center' }), 0);
    return () => clearTimeout(t);
  }, [focus]);

  const order = [...lanes.map((l) => l.id), ...log.steps.map((x) => x.lane)].filter((id, i, a) => a.indexOf(id) === i);
  const groups = order.map((id) => ({ id, title: lanes.find((l) => l.id === id)?.title || log.lanes?.find((l) => l.id === id)?.title || id || 'Plan',
    rows: log.steps.filter((x) => x.lane === id).map((x, i): Row => ({ ...x, n: i + 1, duration: durationText(x.ms), result: x.err?.message ?? x.msg ?? '' })) }))
    .filter((g) => g.rows.length > 0);
  const ran = log.steps.some((x) => x.status !== 'waiting');
  const started = Number.isFinite(Date.parse(log.startedAt)) ? `${new Date(Date.parse(log.startedAt)).toISOString().slice(0, 19).replace('T', ' ')} UTC` : '';
  const live = !!onRetry || !!onSkip;

  return (
    <div className="stack">
      <Text variant="body-sm-normal" color="subtle">{ran
        ? `${log.trigger ? `${log.trigger} · ` : ''}started ${started} · Pulse ${log.app} · ${runOutcome(log)}`
        : `${log.steps.length} steps, every one waiting: nothing runs until you deploy.`}</Text>
      {groups.map((g) => (
        <div key={g.id || 'plan'} className="stack-sm">
          <Text as="h3" variant="heading-xs">{g.title}</Text>
          <Table density="compact" appearance="flat" aria-label={`Steps: ${g.title}`} items={rowsOf(g.rows, ['n', 'title', 'status', 'actions'])}
            visibleColumns={vis(COLS)} columns={cols([
              { id: 'n', label: '#' },
              { id: 'title', label: 'Step', render: (_v: string, r: Row) => <span id={domId('row', r.id)}><Text variant="body-sm-normal">{r.title}</Text></span> },
              { id: 'status', label: 'Status', render: (_v: string, r: Row) => <Tag size="sm" color={TONE[r.status]}>{r.optional && r.status === 'skipped' ? 'skipped (optional)' : r.status}</Tag> },
              { id: 'duration', label: 'Duration' },
              { id: 'result', label: 'Result', render: (_v: string, r: Row) => <Text variant="body-sm-normal" color={r.status === 'failed' ? 'attention' : undefined}>{r.result}</Text> },
              { id: 'actions', label: '', render: (_v: string, r: Row) => (r.status !== 'failed' ? null : (
                <div className="row">
                  {live && onRetry && <Button size="sm" variant="secondary" disabled={busy} onClick={() => onRetry(r.id)}>Retry from here</Button>}
                  <Menu trigger={<IconButton icon={EllipsisVertical} aria-label={`More actions for step ${r.n}`} variant="tertiary" size="sm" />}>
                    <Menu.Item as="button" label="Show the error" onPress={() => { toggle(r.id, true); setTimeout(() => document.getElementById(domId('err', r.id))?.scrollIntoView({ block: 'nearest' }), 0); }} />
                    {live && onSkip && <Menu.Item as="button" label="Skip" disabled={busy} onPress={() => onSkip(r.id)} />}
                  </Menu>
                </div>)) },
            ])} />
          {g.rows.filter((r) => r.status === 'failed' || (r.err && r.status === 'skipped')).map((r) => (
            <div key={`${r.id}-err`} id={domId('err', r.id)}>
              <Collapse title={`Step ${r.n} ${r.status === 'failed' ? 'failed' : 'was skipped after an error'}: ${r.title}`}
                isExpanded={isOpen(r.id)} onExpandedChange={(on) => toggle(r.id, on)}>
                <ErrorDetail step={r} />
              </Collapse>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
