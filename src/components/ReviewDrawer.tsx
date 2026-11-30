// Spec 043 §4: the "What this deploy changes" Drawer. Read-only: Keep mine only changes page state (Setup drops that
// object's step from the plan), nothing is stored or written from here.
import { Collapse, Drawer, Table, Text, ToggleButtonGroup } from '@capra/core';
import { KEEP_MINE, KEPT_TEXT, OVERWRITE, valueText, type ReviewModel, type ReviewRow, type SideCell, type SideRow } from '../lib/review';
import { cols, rowsOf, vis } from '../lib/table';

const SETTING_COLS = ['what', 'now', 'after'] as const;
const UPGRADE_COLS = ['where', 'what', 'why'] as const;
const FIELD_COLS = ['field', 'now', 'after'] as const;
const PACK_COLS = ['setting', 'shipped', 'onGroup'] as const;

const cellClass = (c: SideCell) => (!c ? 'diff-cell diff-empty' : c.op === '+' ? 'diff-cell diff-add' : c.op === '-' ? 'diff-cell diff-del' : 'diff-cell');

/** A side-by-side line diff: Now on the left (removed lines danger), After on the right (added lines success). */
export function LineDiff({ name, rows }: { name: string; rows: SideRow[] }) {
  return (
    <div className="diff" role="table" aria-label={`${name}: now and after`}>
      <div className="diff-row" role="row">
        <Text variant="body-sm-semibold" color="subtle">Now (deployed)</Text>
        <Text variant="body-sm-semibold" color="subtle">After</Text>
      </div>
      {rows.map((r, i) => (
        <div key={i} className="diff-row" role="row">
          <span role="cell" className={cellClass(r.left)}>{r.left ? `${r.left.op} ${r.left.line}` : ''}</span>
          <span role="cell" className={cellClass(r.right)}>{r.right ? `${r.right.op} ${r.right.line}` : ''}</span>
        </div>
      ))}
    </div>
  );
}

/** A row's details: the field table (Field | Now | After), then a line diff per query or template. */
function RowDetail({ row }: { row: ReviewRow }) {
  if (!row.fields.length) return <Text variant="body-sm-normal" color="subtle">{row.why}</Text>;
  return (
    <div className="stack-sm">
      <Table density="compact" appearance="flat" aria-label={`${row.id} fields`}
        items={rowsOf(row.fields.map((f, i) => ({ id: i, field: f.name, now: f.now, after: f.after })), [...FIELD_COLS])}
        visibleColumns={vis([...FIELD_COLS])}
        columns={cols([{ id: 'field', label: 'Field' }, { id: 'now', label: 'Now' }, { id: 'after', label: 'After' }])} />
      {row.diffs.map((d) => <LineDiff key={d.name} name={`${row.id} ${d.name}`} rows={d.rows} />)}
    </div>
  );
}

export function ReviewDrawer({ open, model, keep, onKeep, onClose }: {
  open: boolean;
  model: ReviewModel;
  /** Ids of the Edited rows set to Keep mine (page state). */
  keep: ReadonlySet<string>;
  onKeep: (id: string, keep: boolean) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  const { settings, upgrade, edited, packEdits } = model;
  const empty = !settings.length && !upgrade && !edited.length && !packEdits.length;
  const groups = [...new Set(packEdits.map((e) => e.group))];
  return (
    <Drawer isOpen title={model.title} onClose={onClose} width={860}>
      <div className="stack">
        {empty && <Text color="subtle">Nothing waits: what is in Cribl matches this version and your settings.</Text>}
        {settings.length > 0 && (
          <section className="stack-sm" aria-label="Your setting changes">
            <Text variant="heading-sm">Your setting changes</Text>
            <Table density="compact" appearance="flat" aria-label="Your setting changes"
              items={rowsOf(settings.map((r, i) => ({ id: i, what: r.label || r.area, now: r.now, after: r.after })), [...SETTING_COLS])}
              visibleColumns={vis([...SETTING_COLS])}
              columns={cols([{ id: 'what', label: 'What' }, { id: 'now', label: 'Now (deployed)' }, { id: 'after', label: 'After' }])} />
          </section>
        )}
        {upgrade && (
          <section className="stack-sm" aria-label={upgrade.title}>
            <Text variant="heading-sm">{upgrade.title}</Text>
            {upgrade.summary && <Text variant="body-sm-normal">{upgrade.summary}</Text>}
            {upgrade.rows.length > 0 && (
              <Table density="compact" appearance="flat" aria-label="Changed by the upgrade"
                items={rowsOf(upgrade.rows.map((r, i) => ({ id: i, where: r.where, what: r.what, why: r.why })), [...UPGRADE_COLS])}
                visibleColumns={vis([...UPGRADE_COLS])}
                columns={cols([{ id: 'where', label: 'Where' }, { id: 'what', label: 'What' }, { id: 'why', label: 'Why' }])} />
            )}
            {upgrade.rows.filter((r) => r.fields.length).map((r) => (
              <Collapse key={r.id} title={`${r.id}: ${r.fields.map((f) => f.name).join(', ')}`}>
                <RowDetail row={r} />
              </Collapse>
            ))}
            {upgrade.packLines.map((l) => <Text key={l} variant="body-sm-normal">{l}</Text>)}
          </section>
        )}
        {edited.length > 0 && (
          <section className="stack-sm" aria-label="Edited in Cribl">
            <Text variant="heading-sm">Edited in Cribl</Text>
            {edited.map((r) => {
              const kept = keep.has(r.id);
              return (
                <Collapse key={r.id} title={`${r.where} ${r.id}: ${kept ? KEPT_TEXT : r.why}`}
                  headerTrailingContentSlot={(
                    <ToggleButtonGroup size="sm" aria-label={`${r.id}: overwrite or keep`} selectedKeys={[kept ? 'keep' : 'overwrite']}
                      onSelectionChange={(keys) => { const k = [...keys][0]; if (k === 'keep' || k === 'overwrite') onKeep(r.id, k === 'keep'); }}
                      items={[{ key: 'overwrite', text: OVERWRITE }, { key: 'keep', text: KEEP_MINE }]} />
                  )}>
                  <RowDetail row={r} />
                </Collapse>
              );
            })}
          </section>
        )}
        {packEdits.length > 0 && (
          <section className="stack-sm" aria-label="Edited on worker groups">
            <Text variant="heading-sm">Edited on worker groups</Text>
            <Text variant="body-sm-normal" color="subtle">The deploy keeps an edited pack on its group (not upgraded) and still sets Pulse's own variables.</Text>
            {groups.map((g) => {
              const list = packEdits.filter((e) => e.group === g);
              return (
                <div key={g} className="stack-sm">
                  <Text variant="body-sm-semibold">{g}</Text>
                  <Table density="compact" appearance="flat" aria-label={`Pack edits on ${g}`}
                    items={rowsOf(list.map((e, i) => ({ id: i, setting: `${e.file} · ${e.path}`, shipped: valueText(e.shipped), onGroup: valueText(e.onGroup) })), [...PACK_COLS])}
                    visibleColumns={vis([...PACK_COLS])}
                    columns={cols([{ id: 'setting', label: 'File · Setting' }, { id: 'shipped', label: 'Shipped' }, { id: 'onGroup', label: 'On the group' }])} />
                </div>
              );
            })}
          </section>
        )}
        {model.unchanged > 0 && <Text variant="body-sm-normal" color="subtle">{`${model.unchanged} unchanged`}</Text>}
      </div>
    </Drawer>
  );
}
