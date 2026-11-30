// Spec 043 §1 and §5: what is deployed (the version line), two loads running, the upgrade banner. Pure text builders;
// useDeployStatus reads the inputs (GET only). Nothing here writes.
import { installedLoad, LOAD_LABEL as CADENCE_LABEL, normalizeLoad, type InstalledLoad } from './cadence';
import { RELEASES, changesBetween, compareVersions, type ReleaseChange } from './releases';
import type { DriftRow, DriftStatus } from './drift';

/** cadence.ts's LOAD_LABEL plus `mixed` (two loads running). */
export const LOAD_LABEL: Record<string, string> = { ...CADENCE_LABEL, mixed: 'two loads' };
const loadLabel = (l: unknown) => LOAD_LABEL[String(l)] ?? CADENCE_LABEL[normalizeLoad(l)];

/** `2026-11-24` for an ISO time, '' when it can't be read. */
export const fmtDay = (at?: unknown): string => (typeof at === 'string' && Number.isFinite(Date.parse(at)) ? new Date(at).toISOString().slice(0, 10) : '');

/** The Search card's line-2 tail: `deployed by Pulse 0.2.13 · 2026-11-24`. */
export const deployedLine = (by: string, at?: string): string => `deployed by ${by}${fmtDay(at) ? ` · ${fmtDay(at)}` : ''}`;

/** `pack 1.3.0 on 4 of 5 groups (1 on 1.2.0)`: the most common version first, the others in brackets. */
export function packPart(groups: { pack?: string | null }[]): string {
  const by = new Map<string, number>();
  for (const g of groups) if (g.pack) by.set(g.pack, (by.get(g.pack) ?? 0) + 1);
  if (!by.size) return 'pack not deployed';
  const [[v, n], ...rest] = [...by].sort((a, b) => b[1] - a[1] || compareVersions(b[0], a[0]));
  const m = groups.length;
  return `pack ${v} on ${n} of ${m} ${m === 1 ? 'group' : 'groups'}${rest.length ? ` (${rest.map(([x, k]) => `${k} on ${x}`).join(', ')})` : ''}`;
}

export type SearchSide = { manifest: { app?: unknown; at?: unknown; load?: unknown; partial?: unknown; failedAt?: unknown } | null; installed: InstalledLoad | null; anyInstalled: boolean };

/** `Search: Every 15 minutes, by Pulse 0.2.13 on 2026-11-24` · `…, by an earlier Pulse` · `Search: not deployed`. */
export function searchPart({ manifest, installed, anyInstalled }: SearchSide): string {
  if (manifest) {
    const by = typeof manifest.app === 'string' && manifest.app ? `Pulse ${manifest.app}` : 'an earlier Pulse';
    const day = fmtDay(manifest.at);
    // Spec 062 D4: a deploy that stopped on a failed step says so.
    const stopped = manifest.partial === true ? ` (incomplete: failed at ${typeof manifest.failedAt === 'string' && manifest.failedAt ? manifest.failedAt : 'a step'})` : '';
    return `Search: ${loadLabel(manifest.load)}, by ${by}${day ? ` on ${day}` : ''}${stopped}`;
  }
  if (anyInstalled) return `Search: ${installed ? `${loadLabel(installed)}, ` : ''}by an earlier Pulse`;
  return 'Search: not deployed';
}

/** What waits for a deploy, from the drift rows: the upgrade's changes, edits in Cribl, deleted and new objects. */
const WAITING: readonly DriftStatus[] = ['upgrade', 'edited', 'edited+upgrade', 'missing', 'new', 'off'];
/** Pending setting changes + drift rows that a deploy changes. 0 without a record (Pulse can't tell). */
export const waitingCount = (pending: unknown[] | null, drift: DriftRow[] | null): number =>
  (pending?.length ?? 0) + (drift ?? []).filter((r) => WAITING.includes(r.status)).length;

export type VersionInput = SearchSide & { app: string; groups: { pack?: string | null }[]; waiting: number };

/** `Running Pulse <app> · deployed: pack <v> on <n> of <m> groups · Search: … · <k> changes waiting`. */
export function versionLine(v: VersionInput): string {
  const tail = v.waiting > 0 ? ` · ${v.waiting} ${v.waiting === 1 ? 'change' : 'changes'} waiting` : '';
  return `Running Pulse ${v.app} · deployed: ${packPart(v.groups)} · ${searchPart(v)}${tail}`;
}

/** The two loads running when installedLoad is 'mixed': once a day (the roll call) and pulse_state's load. */
export function mixedLoads(status: { id: string; cron: string }[]): [string, string] {
  const st = status.find((x) => x.id === 'pulse_state');
  const other = st ? installedLoad([{ id: 'pulse_state', enabled: true, exists: true, cron: st.cron }]) : null;
  return [CADENCE_LABEL.daily, CADENCE_LABEL[other && other !== 'mixed' && other !== 'daily' ? other : 'standard']];
}

/** The deployed version an upgrade starts from: the lowest of deployments/search.app and the group records' app. */
export function deployedFrom(versions: unknown[]): string | null {
  const v = versions.filter((x): x is string => typeof x === 'string' && /^\d+(\.\d+)*$/.test(x));
  return v.length ? v.sort(compareVersions)[0] : null;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const listOf = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** What an upgrade changes, counted from the release notes (changes with an action only). */
export function upgradeCounts(changes: ReleaseChange[]) {
  const live = changes.filter((c) => c.action !== 'none');
  const ids = (where: ReleaseChange['where']) => new Set(live.filter((c) => c.where === where).map((c) => c.id ?? c.what)).size;
  return { searches: ids('search'), lookups: ids('lookup'), pack: live.some((c) => c.where === 'pack'), any: live.length > 0 };
}

export type Banner = { to: string; from: string; text: string };

/** §5: the upgrade banner, or null when this version is not newer or the releases in (from, to] only carry
 *  `action: 'none'` changes. `packFrom`/`packTo`: the lowest deployed pack version and this version's pack. */
/**
 * `opts.searchFrom`: the version the Search record was written by. Saved searches and lookups follow it, not the worker
 * groups' records: on 2026-11-29 the groups said 0.2.12 and Search 0.2.16, and the banner promised 0.2.13–0.2.14's
 * 8 searches that Review changes could not find. `opts.searchClean`: the drift found nothing waiting, so no search or
 * lookup part. The pack part needs a pack older than the bundled one (`packFrom` < `packTo`).
 */
export function upgradeBanner(to: string, from: string | null, packFrom: string | null, packTo: string,
  opts: { searchFrom?: string | null; searchClean?: boolean } = {}): Banner | null {
  if (!from || compareVersions(to, from) <= 0) return null;
  const sFrom = opts.searchFrom !== undefined ? opts.searchFrom : from;
  const s = sFrom && compareVersions(to, sFrom) > 0 && !opts.searchClean ? upgradeCounts(changesBetween(sFrom, to)) : { searches: 0, lookups: 0, pack: false, any: false };
  const p = upgradeCounts(changesBetween(from, to));
  const pack = p.pack && (packFrom == null || compareVersions(packFrom, packTo) < 0);
  if (!s.searches && !s.lookups && !pack) return null;
  const parts = [...(s.searches || s.lookups ? [plural(s.searches, 'saved search', 'saved searches'), plural(s.lookups, 'lookup', 'lookups')] : []),
    ...(pack ? [`the pack (${packFrom ?? 'not deployed'} → ${packTo})`] : [])];
  const shown = s.searches || s.lookups ? (sFrom ?? from) : from;
  return { to, from: shown, text: `Pulse was upgraded to ${to} (deployed: ${shown}). This upgrade changes ${listOf(parts)}. Nothing changes in Cribl until you deploy.` };
}

/** §3: a release in (from, to] with readsOld: false — this UI cannot read what the deployed searches produce. */
export const readsNewColumns = (from: string | null, to: string): boolean =>
  !!from && RELEASES.some((r) => !r.readsOld && compareVersions(r.version, from) > 0 && compareVersions(r.version, to) <= 0);

/** Review changes (§4): the drawer comes later; Setup listens for this event, other pages route there with this state. */
export const REVIEW_EVENT = 'pulse:open-review';
export const REVIEW_STATE = { openReview: true } as const;
export function openReview(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(REVIEW_EVENT));
}
