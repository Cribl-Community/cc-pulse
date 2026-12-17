// Spec 030 §1: pure reference for the incident ledger lifecycle. No IO, no clock: `nowS` is passed in.

import { CLASS_KEYS, classOf, isLong, normalizeClasses, rulesFor } from './classRules';
import type { ClassKey, ClassRules } from './classRules';

export type LedgerKind = 'asset' | 'source';

export interface LedgerEntity {
  worker_group: string;
  input: string;
  asset: string;
  state: string;
  raw_state: string;
  eligible: boolean;
  last_seen: number;
  criticality: string;
  team: string;
}

/** `held` (spec 049): a new incident inside its sender's quiet period. It is in the ledger but never sent. */
export type LedgerEvent = 'opened' | 'open' | 'reminder' | 'resolved' | 'expired' | 'held';

export interface LedgerRow {
  worker_group: string;
  input: string;
  asset: string;
  incident_id: string;
  opened_at: number;
  last_seen_at_open: number;
  notified_at: number;
  event: LedgerEvent;
  criticality: string;
  team: string;
}

export interface LedgerOpts {
  remindH: number;
  kind: LedgerKind;
  /** Keys `${incident_id}|${event}` of the alert search's last run. Omitted: every previous event counts as delivered. */
  delivered?: string[];
  /** Spec 049: quiet period per sender, in seconds. 0 / undefined = off. Asset kind only. */
  quietS?: number;
  /** Spec 079: per-class rules (alert, wait, quiet period, reminders). Omitted: the legacy globals above. */
  classes?: Record<ClassKey, Partial<ClassRules>> | Record<string, Partial<ClassRules>>;
  /** Spec 049: the previous run's `lastOpened` (the time of each sender's latest `opened`). */
  lastOpened?: LastOpened[];
}

/** Spec 049: when a sender's latest `opened` was sent (its `notified_at`). */
export interface LastOpened {
  worker_group: string;
  input: string;
  asset: string;
  last_opened_at: number;
}

const keyOf = (kind: LedgerKind, r: { worker_group: string; input: string; asset: string }): string =>
  [r.worker_group, r.input, kind === 'asset' ? r.asset : ''].join('\u0001');

const incidentId = (kind: LedgerKind, e: { worker_group: string; input: string; asset: string }, openedAt: number): string =>
  `pulse:${kind}:${e.worker_group}:${e.input}:${kind === 'asset' ? e.asset : ''}:${openedAt}`;

const QUIET = new Set(['acked', 'muted', 'maintenance']);

function newRow(kind: LedgerKind, e: LedgerEntity, nowS: number, event: LedgerEvent): LedgerRow {
  const asset = kind === 'asset' ? e.asset : '';
  return {
    worker_group: e.worker_group,
    input: e.input,
    asset,
    incident_id: incidentId(kind, { ...e, asset }, nowS),
    opened_at: nowS,
    last_seen_at_open: e.last_seen,
    notified_at: nowS,
    event,
    criticality: e.criticality,
    team: e.team,
  };
}

const isMissing = (e: LedgerEntity): boolean => e.raw_state !== 'ok' && e.raw_state !== 'late';

export function step(prevLedger: LedgerRow[], entities: LedgerEntity[], nowS: number, opts: LedgerOpts): { ledger: LedgerRow[]; events: LedgerRow[]; lastOpened?: LastOpened[] } {
  const { kind } = opts;
  // Spec 079: per-class rules. Without `classes`, the legacy globals apply to every sender, unchanged.
  const cls = opts.classes ? normalizeClasses(opts.classes, { GRACE_S: 0, quietM: 0, remindH: opts.remindH }) : undefined;
  const critOfRow = (c: string): string => (cls ? classOf(c) : c);
  const rulesOf = (c: string): { alert: boolean; long: boolean; quietS: number; remindH: number } => {
    if (!cls) return { alert: true, long: false, quietS: kind === 'asset' ? Math.max(0, opts.quietS ?? 0) : 0, remindH: opts.remindH };
    const r = rulesFor(cls, c);
    return { alert: r.alert, long: r.long, quietS: kind === 'asset' ? r.quietM * 60 : 0, remindH: r.remindH };
  };
  const mayOpen = (c: string): boolean => { const r = rulesOf(c); return r.alert && !r.long; };
  const mayRemind = mayOpen;
  // Spec 049: the quiet period is on for the asset ledger only. Off, no `lastOpened` key is returned.
  const quietS = kind !== 'asset' ? 0 : cls
    ? CLASS_KEYS.reduce((m, k) => (cls[k].alert && !isLong(cls[k].waitS) ? Math.max(m, cls[k].quietM * 60) : m), 0)
    : Math.max(0, opts.quietS ?? 0);
  const last = new Map<string, LastOpened>();
  if (quietS > 0) for (const x of opts.lastOpened ?? []) last.set(keyOf(kind, x), x);
  const quiet = (k: string, c: string): boolean => {
    const x = last.get(k);
    return x !== undefined && nowS - x.last_opened_at < rulesOf(c).quietS;
  };
  const delivered = opts.delivered === undefined ? undefined : new Set(opts.delivered);
  const ents = new Map<string, LedgerEntity>();
  for (const e of entities) ents.set(keyOf(kind, e), e);

  const ledger: LedgerRow[] = [];
  const events: LedgerRow[] = [];
  const openKeys = new Set<string>();

  for (const prev of prevLedger) {
    if (prev.event === 'held') {
      // Spec 049 D1: a held incident was never sent, so it is never pending and never resolves or expires. Back or gone:
      // dropped with no message. Still missing: opened once eligible and out of the quiet period, held otherwise.
      const k = keyOf(kind, prev);
      const e = ents.get(k);
      if (!e || !isMissing(e)) continue;
      const row: LedgerRow = e.eligible && mayOpen(e.criticality) && !quiet(k, e.criticality) ?{ ...prev, event: 'opened', notified_at: nowS } : prev;
      openKeys.add(k);
      ledger.push(row);
      if (row.event === 'opened') events.push(row);
      continue;
    }
    const pending = delivered !== undefined && prev.event !== 'open' && !delivered.has(`${prev.incident_id}|${prev.event}`);
    if (!pending && (prev.event === 'resolved' || prev.event === 'expired')) continue;
    const k = keyOf(kind, prev);
    const e = ents.get(k);
    let row: LedgerRow;
    if (pending && (prev.event === 'resolved' || prev.event === 'expired')) {
      // Re-emitted as-is until delivered; the entity key stays reserved so it is not reopened in the same run.
      row = prev;
    } else if (pending && prev.event === 'opened') {
      if (e && isMissing(e)) row = prev;
      else {
        // Never notified, so it never resolves: dropped silently (the entity may open anew below).
        continue;
      }
    } else if (pending && prev.event === 'reminder') {
      row = !e ? { ...prev, event: 'expired' } : isMissing(e) ? prev : { ...prev, event: 'resolved' };
    } else if (!e) {
      row = { ...prev, event: 'expired' };
    } else if (!isMissing(e)) {
      row = { ...prev, event: 'resolved' };
    } else if (rulesOf(e.criticality).remindH > 0 && mayRemind(e.criticality) && nowS - prev.notified_at >= rulesOf(e.criticality).remindH * 3600 && !QUIET.has(e.state)) {
      row = { ...prev, event: 'reminder', notified_at: nowS };
    } else {
      row = { ...prev, event: 'open' };
    }
    openKeys.add(k);
    ledger.push(row);
    if (row.event !== 'open') events.push(row);
  }

  for (const e of entities) {
    const k = keyOf(kind, e);
    if (openKeys.has(k)) continue;
    openKeys.add(k);
    if (!(isMissing(e) && e.eligible && mayOpen(e.criticality))) continue;
    const row = newRow(kind, { ...e, criticality: critOfRow(e.criticality) }, nowS, quietS > 0 && quiet(k, e.criticality) ? 'held' : 'opened');
    ledger.push(row);
    if (row.event === 'opened') events.push(row);
  }

  if (quietS === 0) return { ledger, events };
  // lastOpened out: an `opened` row sets its sender's time to its notified_at; the other senders keep theirs. Only the
  // senders still in the snapshot and still inside the quiet period are kept.
  const out = new Map(last);
  for (const r of ledger) if (r.event === 'opened') out.set(keyOf(kind, r), { worker_group: r.worker_group, input: r.input, asset: r.asset, last_opened_at: r.notified_at });
  const lastOpened = [...out.entries()].filter(([k, x]) => ents.has(k) && nowS - x.last_opened_at < quietS).map(([, x]) => x);
  return { ledger, events, lastOpened };
}

/** Ledger for an install: already-missing eligible entities are written as `open`, with no event. */
export function seed(entities: LedgerEntity[], nowS: number, kind: LedgerKind = 'asset'): LedgerRow[] {
  const seen = new Set<string>();
  const out: LedgerRow[] = [];
  for (const e of entities) {
    const k = keyOf(kind, e);
    if (seen.has(k) || !(isMissing(e) && e.eligible)) continue;
    seen.add(k);
    out.push(newRow(kind, e, nowS, 'open'));
  }
  return out;
}
