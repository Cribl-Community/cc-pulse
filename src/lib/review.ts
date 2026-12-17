// Spec 043 §4 and §6: the model behind the "What this deploy changes" Drawer and the deploy confirmation lines. Pure:
// type imports only, so it never loads api.ts (scripts/test-review.mjs bundles it on its own).
import type { Step } from './deploy';
import type { GroupPackEdit } from './deploy';
import { lineDiff, type DiffLine, type DriftField, type DriftRow, type DriftStatus, type ObjKind } from './drift';
import { compareVersions, RELEASES, type Release } from './releases';
import { LOAD_LABEL } from './cadence';
import type { PendingRow } from './settingsDiff';

export type { GroupPackEdit };
export type BackupCounts = { saved: number; notifications: number; lookups: number };

export type ReviewInput = {
  /** pendingChanges(deployed, current); null when no deployments/search record exists. */
  pending: PendingRow[] | null;
  /** classify(...) rows; null when not computed. */
  drift: DriftRow[] | null;
  /** The deployed Pulse version (deployments/*), null when unknown. */
  from: string | null;
  /** This Pulse version (APP_VERSION). */
  to: string;
  /** The load being deployed, for the `off` rows (a LOAD_LABEL value). */
  loadLabel?: string;
  /** The installed pack version per group (null: no pack). */
  packs?: { group: string; pack: string | null }[];
  /** The pack version this Pulse ships. */
  packTo?: string;
  /** The users' pack edits on the groups (deploy.ts groupPackEdits). */
  edits?: GroupPackEdit[];
  releases?: Release[];
};

export type ReviewRow = {
  id: string; kind: ObjKind; status: DriftStatus; where: string; what: string; why: string;
  fields: DriftField[];
  /** Side-by-side line diffs for a query or a message template. */
  diffs: { name: string; rows: SideRow[] }[];
};
export type ReviewModel = {
  title: string;
  settings: PendingRow[];
  upgrade: { title: string; summary: string; rows: ReviewRow[]; packLines: string[] } | null;
  edited: ReviewRow[];
  packEdits: GroupPackEdit[];
  /** `same` rows: not listed, counted. */
  unchanged: number;
};

export const REVIEW_TITLE = 'What this deploy changes';
export const OVERWRITE = 'Overwrite (backup kept)';
export const KEEP_MINE = 'Keep mine';
export const KEPT_TEXT = 'kept, not upgraded';

const KIND_LABEL: Record<ObjKind, string> = { saved: 'Saved search', notification: 'Notification', lookup: 'Lookup' };
const UPGRADE_STATUSES: DriftStatus[] = ['upgrade', 'new', 'off', 'unknown'];
const EDITED_STATUSES: DriftStatus[] = ['edited', 'edited+upgrade'];
/** The fields shown as a line diff: a saved search's query and a notification's message template. */
const DIFFED = new Set(['query', 'message', 'csv']);

/** Line diff laid out side by side: unchanged lines on both sides, a removed run next to the added run that replaces it. */
export type SideCell = { op: DiffLine['op']; line: string } | null;
export type SideRow = { left: SideCell; right: SideCell };
export function sideBySide(diff: DiffLine[]): SideRow[] {
  const out: SideRow[] = [];
  let i = 0;
  while (i < diff.length) {
    if (diff[i].op === ' ') { out.push({ left: diff[i], right: diff[i] }); i++; continue; }
    const del: DiffLine[] = [], add: DiffLine[] = [];
    while (i < diff.length && diff[i].op !== ' ') { (diff[i].op === '-' ? del : add).push(diff[i]); i++; }
    for (let k = 0; k < Math.max(del.length, add.length); k++) out.push({ left: del[k] ?? null, right: add[k] ?? null });
  }
  return out;
}

const fieldsText = (fields: DriftField[]) => fields.map((f) => f.name).join(', ');

const inRange = (rel: Release[], from: string | null, to: string) =>
  rel.filter((r) => (!from || compareVersions(r.version, from) > 0) && compareVersions(r.version, to) <= 0)
    .sort((a, b) => compareVersions(a.version, b.version));

function whyOf(r: DriftRow, i: ReviewInput, rel: Release[]): string {
  const from = i.from ?? 'an earlier Pulse';
  const why = inRange(rel, i.from, i.to).flatMap((x) => x.changes).filter((c) => c.id === r.id).map((c) => c.what).join(' ');
  switch (r.status) {
    case 'upgrade': return `Changed by Pulse ${from} → ${i.to}${why ? `: ${why}` : ''}`;
    case 'new': return `New in ${i.to}`;
    case 'off': return `Turned off by the ${i.loadLabel ?? 'chosen'} load (kept, schedule off)`;
    case 'unknown': return "Different from this version (Pulse can't tell who changed it)";
    case 'edited': return 'Edited in Cribl since Pulse wrote it';
    case 'edited+upgrade': return 'Edited in Cribl, and changed by the upgrade';
    case 'missing': return 'Deleted in Cribl — the deploy writes it again';
    default: return '';
  }
}

function rowOf(r: DriftRow, i: ReviewInput, rel: Release[]): ReviewRow {
  const what = r.status === 'new' ? `${r.id}: written` : r.status === 'off' ? `${r.id}: schedule off`
    : r.fields.length ? `${r.id}: ${fieldsText(r.fields)} changed` : r.id;
  return {
    id: r.id, kind: r.kind, status: r.status, where: KIND_LABEL[r.kind], what, why: whyOf(r, i, rel), fields: r.fields,
    diffs: r.fields.filter((f) => DIFFED.has(f.name)).map((f) => ({ name: f.name, rows: sideBySide(lineDiff(f.now, f.after)) })),
  };
}

/** `pack 1.2.0 → 1.3.0 on 04-2025, 05-2025`, one line per installed version that is not the shipped one. */
export function packLines(packs: { group: string; pack: string | null }[], to: string): string[] {
  const by = new Map<string, string[]>();
  for (const p of packs) if (p.pack && p.pack !== to) by.set(p.pack, [...(by.get(p.pack) ?? []), p.group]);
  return [...by].sort((a, b) => compareVersions(a[0], b[0])).map(([v, gs]) => `pack ${v} → ${to} on ${gs.join(', ')}`);
}

/** The Drawer's sections; an empty one is null or [] and is hidden. */
export function reviewModel(i: ReviewInput): ReviewModel {
  const rel = i.releases ?? RELEASES;
  const drift = i.drift ?? [];
  const range = i.from && compareVersions(i.to, i.from) > 0 ? inRange(rel, i.from, i.to) : [];
  const rows = drift.filter((r) => UPGRADE_STATUSES.includes(r.status)).map((r) => rowOf(r, i, rel));
  const packs = packLines(i.packs ?? [], i.packTo ?? '');
  const lines = packs.length ? [...packs, ...range.flatMap((r) => r.changes).filter((c) => c.where === 'pack').map((c) => c.what)] : [];
  const upgrade = rows.length || lines.length
    ? { title: `From the upgrade ${i.from ?? 'an earlier Pulse'} → ${i.to}`, summary: range.map((r) => r.summary).join(' '), rows, packLines: lines }
    : null;
  return {
    title: REVIEW_TITLE,
    settings: i.pending ?? [],
    upgrade,
    edited: drift.filter((r) => EDITED_STATUSES.includes(r.status)).map((r) => rowOf(r, i, rel)),
    packEdits: i.edits ?? [],
    unchanged: drift.filter((r) => r.status === 'same').length,
  };
}

/** Rows the Drawer would list (the Review changes count). */
export const reviewCount = (m: ReviewModel): number =>
  m.settings.length + (m.upgrade ? m.upgrade.rows.length + m.upgrade.packLines.length : 0) + m.edited.length + m.packEdits.length;

/** A pack edit's value as one cell (strings as-is, the rest as JSON). */
export const valueText = (v: unknown): string => (typeof v === 'string' ? v : v === undefined ? '—' : JSON.stringify(v, null, 2));

/** The plan step an Edited row's Keep mine drops (saved search: its own step; lookups: the lookup step). */
const LOOKUP_STEP: Record<string, string> = { 'pulse_overrides.csv': 'lookup', 'pulse_assets.csv': 'assets', 'pulse_names.csv': 'names', 'pulse_maintenance.csv': 'maint' };
export const keepStepId = (r: { kind: ObjKind; id: string }): string => (r.kind === 'lookup' ? LOOKUP_STEP[r.id] ?? r.id : r.id);

/**
 * Keep mine (§4): the fleet plan without the Search steps that alertsPlan(…, { keep }) leaves out. `full` is
 * alertsPlan's step ids without keep, `kept` with it; their difference is dropped from the Search lane (search/<id>),
 * and from the needs of the steps that stay. When `kept` is the alertsPlan(…, { keep }) steps themselves (not only
 * their ids), each Search step that stays runs the kept plan's code, so a kept notification, which has no step of its
 * own, is not written either (all of them, so the manifest step sees every write of the same run).
 */
export function withKept<L extends { id: string; steps: Step[] }, P extends { lanes: L[]; steps: Step[] }>(plan: P, full: string[],
  kept: readonly (string | Step)[]): P {
  const steps = kept.filter((k): k is Step => typeof k !== 'string');
  const keep = new Set(kept.map((k) => (typeof k === 'string' ? k : k.id)));
  const gone = new Set(full.filter((id) => !keep.has(id)).map((id) => `search/${id}`));
  const runs = new Map(steps.map((s) => [`search/${s.id}`, s.run]));
  if (!gone.size && !runs.size) return plan;
  const fix = (steps: Step[]) => steps.filter((s) => !gone.has(s.id))
    .map((s) => (s.needs?.some((n) => gone.has(n)) ? { ...s, needs: s.needs.filter((n) => !gone.has(n)) } : s))
    .map((s) => (runs.has(s.id) ? { ...s, run: runs.get(s.id)! } : s));
  const lanes = plan.lanes.map((l) => (l.id === 'search' ? { ...l, steps: fix(l.steps) } : l));
  return { ...plan, lanes, steps: lanes.flatMap((l) => l.steps) };
}

/**
 * No backup, no write (§7, AC3) on Setup's Deploy everything. fleetPlan sets every Search step's needs to
 * ['shared/dataset'], which drops the needs alertsPlan gave it (withBackup's 'backup' among them); fleetPlan.ts is
 * locked by check-039/040/041, so the page puts them back here. `search` is the alertsPlan the lane was built from:
 * each search/<id> step keeps shared/dataset and gets its own needs, prefixed search/. And whatever `search` says,
 * every Search step but search/backup needs search/backup when the lane has one, so runAll and retryLane skip every
 * Search write while the backup has not finished.
 */
export function withSearchNeeds<L extends { id: string; steps: Step[] }, P extends { lanes: L[]; steps: Step[] }>(
  plan: P, search: readonly { id: string; needs?: string[] }[] = [],
): P {
  const lane = plan.lanes.find((l) => l.id === 'search');
  if (!lane || !lane.steps.length) return plan;
  const own = new Map(search.map((s) => [`search/${s.id}`, (s.needs ?? []).map((n) => `search/${n}`)]));
  const backup = lane.steps.some((s) => s.id === 'search/backup') ? ['search/backup'] : [];
  const fix = (s: Step): Step => {
    const add = [...(own.get(s.id) ?? []), ...(s.id === 'search/backup' ? [] : backup)].filter((n) => n !== s.id);
    return add.length ? { ...s, needs: [...new Set([...(s.needs ?? []), ...add])] } : s;
  };
  const lanes = plan.lanes.map((l) => (l.id === 'search' ? { ...l, steps: l.steps.map(fix) } : l));
  return { ...plan, lanes, steps: lanes.flatMap((l) => l.steps) };
}

/* ── the confirmation (§4, §6) ── */

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const backupLine = (c: BackupCounts): string =>
  `Before writing, Pulse saves a backup of ${plural(c.saved, 'saved search', 'saved searches')}, ${plural(c.notifications, 'notification', 'notifications')} and ${plural(c.lookups, 'lookup', 'lookups')} (Setup → ⋯ → Backups).`;
export function commitLine(prev: { group: string; commit?: string | null }[]): string {
  const known = prev.filter((p) => p.commit);
  const what = !known.length ? 'not read' : prev.length === 1 && known.length === 1 ? String(known[0].commit)
    : known.map((p) => `${p.group} ${p.commit}`).join(', ');
  return `Stream keeps each group's commit history (commit before this deploy: ${what}).`;
}
const DAILY = 'once a day'; // running text keeps this wording; the label is "Once a day" (spec 081 D1)
export const RESUME_LINE = `When incident alerting resumes, assets missing now (seen in the last 24 h) are alerted once, and incidents still open from before Pulse ran ${DAILY} resolve or expire.`;
export const incidentsLine = (n: number): string | null => (n > 0
  ? `${plural(n, 'open incident is', 'open incidents are')} paused: no resolved notification is sent while Pulse runs ${DAILY}, and PagerDuty incidents stay open until you switch back or resolve them there.`
  : null);

/** The rows of the latest pulse_ledger_asset / pulse_ledger_source run whose event is opened, open or reminder. */
export const OPEN_INCIDENTS_QUERY = `dataset="$vt_results" | where jobName in ("pulse_ledger_asset", "pulse_ledger_source") | eventstats mx = max(computed_at) by jobName | where computed_at == mx
| where event in ("opened", "open", "reminder")
| summarize n = count()`;
export const openCount = (rows: { n?: unknown }[]): number => { const n = Number(rows[0]?.n); return Number.isFinite(n) && n > 0 ? n : 0; };

/** Once a day → any other period resumes 5-minute alerting; any other period → Once a day pauses it. */
export const resumes = (installed: string | null | undefined, target: string) => (installed === 'daily' || installed === 'mixed') && target !== 'daily';
export const pauses = (installed: string | null | undefined, target: string) => !!installed && installed !== 'daily' && target === 'daily';

export type ConfirmInput = {
  search: boolean;
  counts: BackupCounts | null;
  groups: { group: string; commit?: string | null }[];
  installed: string | null | undefined;
  target: string;
  open: number;
};
/** The lines above the confirmation's warning, in order (an empty part is left out). */
export function confirmNotes(c: ConfirmInput): string[] {
  const out: string[] = [];
  if (c.search && c.counts) out.push(backupLine(c.counts));
  if (c.groups.length) out.push(commitLine(c.groups));
  if (c.search && resumes(c.installed, c.target)) out.push(RESUME_LINE);
  const inc = c.search && pauses(c.installed, c.target) ? incidentsLine(c.open) : null;
  if (inc) out.push(inc);
  return out;
}

/** The confirmation's "What changes" cells: `Every 5 minutes (experimental) → Every 15 minutes`, `pulse_state: query changed (Pulse 0.2.13)`. */
export function changeRows(m: ReviewModel, keep: ReadonlySet<string>, to: string): { where: string; text: string }[] {
  const rows: { where: string; text: string }[] = m.settings.map((r) => ({ where: r.label || r.area, text: `${r.now} → ${r.after}` }));
  for (const r of [...(m.upgrade?.rows ?? []), ...m.edited]) {
    if (keep.has(r.id)) { rows.push({ where: 'Cribl Search', text: `${r.id}: ${KEPT_TEXT}` }); continue; }
    const what = r.status === 'new' ? 'new' : r.status === 'off' ? 'schedule off' : r.fields.length ? `${fieldsText(r.fields)} changed` : 'written again';
    rows.push({ where: 'Cribl Search', text: `${r.id}: ${what} (Pulse ${to})` });
  }
  return rows;
}

/* ── demo (npm run dev outside Cribl): every section filled, nothing read ── */

export function demoReviewInput(to: string, packTo: string): ReviewInput {
  const q = (s: string) => s.trim().split('\n').map((l) => l.trim()).join('\n');
  return {
    from: '0.2.11', to, loadLabel: LOAD_LABEL.fast, packTo,
    pending: [{ area: 'Refresh period', label: 'Refresh period', now: LOAD_LABEL.standard, after: LOAD_LABEL.fast },
      { area: 'Route', label: 'Route r2', now: '—', after: 'added · criticality = high → pulse_pd (PagerDuty)' }],
    drift: [
      { kind: 'saved', id: 'pulse_state', status: 'upgrade', fields: [{ name: 'query', now: q(`
        dataset="pulse_metrics" | where _time > now() - 86400
        | summarize last_seen = max(_time) by worker_group, input, asset
        | extend state = iff(now() - last_seen > 900, "missing", "ok")`), after: q(`
        dataset="pulse_metrics" | where _time > now() - 86400
        | summarize last_seen = max(_time), events = count() by worker_group, input, asset
        | extend state = iff(now() - last_seen > tolerance_s, "missing", "ok")`) }] },
      { kind: 'saved', id: 'pulse_source_digest', status: 'new', fields: [] },
      { kind: 'saved', id: 'pulse_alert_missing', status: 'edited', fields: [{ name: 'query', now: q(`
        dataset="$vt_results" | where jobName == "pulse_ledger_asset"
        | where event in ("opened", "resolved")
        | where team == "noc"`), after: q(`
        dataset="$vt_results" | where jobName == "pulse_ledger_asset"
        | where event in ("opened", "resolved")`) }, { name: 'schedule.cronSchedule', now: '*/10 * * * *', after: '2-59/5 * * * *' }] },
      { kind: 'saved', id: 'pulse_ledger_asset', status: 'same', fields: [] },
    ],
    packs: [{ group: '04-2025', pack: '1.2.0' }, { group: 'prod-eu', pack: packTo }],
    edits: [{ group: '04-2025', file: 'default/vars.yml', path: 'PULSE_SOURCE_LABEL.value', shipped: "'(source)'", onGroup: "'(whole source)'" }],
  };
}
export const DEMO_COUNTS: BackupCounts = { saved: 9, notifications: 6, lookups: 3 };
