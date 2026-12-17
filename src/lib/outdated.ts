// Spec 043 §1: the Search card's "<k> searches outdated" counts classify's upgrade, edited and missing rows
// (not the 038 `extra && exists` count, which only saw another load's searches). Pure.
import { ROLL_CALL_MESSAGE, rollCallNotifySearch, savedSearches } from './kql';
import { classify, hashOf, type DriftObject, type DriftRow, type DriftStatus, type SearchManifest } from './drift';
import { derivedBuilders, overridesTable, savedBodyFor, type Override } from './deploy';
import { inventoryTable, namesTable, type ClassRule, type Clusters, type Inventory } from './inventory';
import { windowsTable, type Window } from './maintenance';
import { lookupCsv } from './lookupCsv';
import { defaultSearchId, defaultTargetOrder, isRouteNotification, notificationsFor, rollCallNotifications, routeSearchId, routesFor, routingMode,
  searchKind, vtSearches, type NotificationBody } from './routes';
import { defaultEvents, type AppSettings } from './settings';

/** The statuses the outdated tag counts. `edited+upgrade` is both edited and upgraded, so it counts too. */
export const OUTDATED_STATUSES: readonly DriftStatus[] = ['upgrade', 'edited', 'edited+upgrade', 'missing'];

type Manifest = SearchManifest & { settings?: Partial<AppSettings>; rollupMode?: 'rollup' | 'raw'; enabled?: boolean };

/** The schedules switch the last deploy ran with: the recorded `enabled`. A record written before it was recorded
 *  has none, so the hashes decide: schedules off when more recorded saved-search hashes match the off bodies than
 *  the on ones (on otherwise, and with no record). */
export function deployedEnabled(s: AppSettings, manifest: Manifest | null): boolean {
  if (!manifest) return true;
  if (typeof manifest.enabled === 'boolean') return manifest.enabled;
  const hashes = new Map((manifest.objects ?? []).filter((o) => o?.kind === 'saved').map((o) => [o.id, o.hash]));
  if (!hashes.size) return true;
  const matches = (enabled: boolean) => bodies(s, manifest, enabled).filter((o) => !o.off && hashes.get(o.id) === hashOf('saved', o.body)).length;
  return matches(false) > matches(true) ? false : true;
}

function bodies(s: AppSettings, manifest: Manifest | null, enabled: boolean): DriftObject[] {
  const base: AppSettings = { ...s, ...(manifest?.settings ?? {}) } as AppSettings;
  const rollup = manifest ? (manifest.rollupMode === 'rollup' ? 'auto' : 'off') : base.rollup;
  return savedSearches({ ...base, rollup }).map((d) => ({ kind: 'saved' as const, id: d.id, body: savedBodyFor(base, d, enabled), ...(d.enabled === false ? { off: true } : {}) }));
}

/** The saved searches this version writes for the settings the last deploy was built from (the current settings
 *  when there is no record), in the rollup mode and with the schedules switch (`enabled`) it recorded. Settings
 *  changes since then are pendingChanges' job. */
export function desiredSaved(s: AppSettings, manifest: Manifest | null): DriftObject[] {
  return bodies(s, manifest, deployedEnabled(s, manifest));
}

/** What the drift check needs to build the derived searches exactly as the plan does (spec 059 D2): the targets' types
 *  (they pick each notification's format, and since 057 its template columns pick the route search's head) and the
 *  incident link's origin and base path. */
export type DerivedInputs = { targetTypes: Record<string, string>; link?: { origin?: string; base?: string } };

/** classify() over the saved searches: desired (this version), installed (listSaved), the manifest's saved rows. With
 *  `derived`, the route / default / slot / firing searches are in it too (spec 059 D2); without it they are left out,
 *  as before 059. */
export function savedDrift(s: AppSettings, installed: { id: string }[], manifest: Manifest | null, derived?: DerivedInputs): DriftRow[] {
  const mine: DriftObject[] = installed.filter((x) => typeof x?.id === 'string').map((x) => ({ kind: 'saved', id: x.id, body: x }));
  const want = [...desiredSaved(s, manifest), ...(derived ? desiredDerived(s, manifest, derived.targetTypes, derived.link) : [])];
  const m = manifest ? { ...manifest, objects: (manifest.objects ?? []).filter((o) => o.kind === 'saved') } : null;
  return classify(want, mine, m);
}

/**
 * Spec 059 D2: the derived saved searches alertsPlan writes for the settings the last deploy was built from (the route
 * searches, the default route search, their slot and firing copies), with the bodies savedBodyFor gives them, so a
 * version that only changes those (057) reads as `upgrade`. A route search the settings no longer produce is disabled
 * by the deploy, never written again, so it is not listed. Pure.
 */
export function desiredDerived(s: AppSettings, manifest: Manifest | null, targetTypes: Record<string, string>,
  link: { origin?: string; base?: string } = {}): DriftObject[] {
  if (routingMode !== 'vt_results') return [];
  const base = deployedBase(s, manifest);
  const enabled = deployedEnabled(s, manifest);
  const routes = base.notify?.routes ?? [];
  const evs = defaultEvents(base);
  const { routeSearches, defaultSearches } = derivedBuilders(base);
  const out = new Map<string, DriftObject>();
  for (const d of savedSearches(base)) {
    // Spec 077: the daily period's roll call notifies from its reader, written in the roll-call step.
    if (d.id === 'pulse_roll_call' && d.enabled !== false) {
      const x = rollCallNotifySearch(base);
      out.set(x.id, { kind: 'saved', id: x.id, body: savedBodyFor(base, x, enabled) });
      continue;
    }
    if (d.enabled === false || !d.notify || d.id === 'pulse_roll_call') continue;
    const all = notificationsFor(d, routes, { targets: base.notify.targets, email: base.notify.email, events: evs }, { targetTypes, origin: link.origin, base: link.base });
    const defs = [...defaultSearches(d, all.filter((n) => !n.id.startsWith(`${d.id}_route_`))).searches,
      ...routesFor(d.id, routes).flatMap((r) => routeSearches(d, r, all.filter((n) => isRouteNotification(n.id, d.id, r.id))).searches)];
    for (const x of defs) out.set(x.id, { kind: 'saved', id: x.id, body: savedBodyFor(base, x, enabled) });
  }
  return [...out.values()];
}

/** The settings and rollup mode the last deploy built from (the current settings when there is no record). */
function deployedBase(s: AppSettings, manifest: Manifest | null): AppSettings {
  const base: AppSettings = { ...s, ...(manifest?.settings ?? {}) } as AppSettings;
  const rollup = manifest ? (manifest.rollupMode === 'rollup' ? 'auto' : 'off') : base.rollup;
  return { ...base, rollup } as AppSettings;
}

/**
 * The notifications alertsPlan writes for the settings the last deploy was built from, the same way its steps build
 * them: each notifying search's default notifications and its routes' (vt_results: moved onto their route searches),
 * and the roll call's on the daily period. `targetTypes`: id → type of the notification targets (listTargets), which picks
 * the message format and the id; `link`: the incident link's origin and base path (Setup's planLink). Pure.
 */
export function desiredNotifications(s: AppSettings, manifest: Manifest | null, targetTypes: Record<string, string>,
  link: { origin?: string; base?: string } = {}): DriftObject[] {
  const base = deployedBase(s, manifest);
  const routes = base.notify?.routes ?? [];
  const evs = defaultEvents(base);
  const targets = defaultTargetOrder(base.notify?.targets ?? [], base.notify?.email);
  const vt = routingMode === 'vt_results';
  const notes = (d: { id: string; desc: string }) =>
    notificationsFor(d, routes, { targets: base.notify.targets, email: base.notify.email, events: evs }, { targetTypes, origin: link.origin, base: link.base });
  const out: NotificationBody[] = [];
  for (const d of savedSearches(base)) {
    if (d.enabled === false) continue;
    if (d.id === 'pulse_roll_call') {
      out.push(...rollCallNotifications(targets, { email: base.notify?.email, allClear: !!base.rollCall?.allClear, message: ROLL_CALL_MESSAGE }));
      continue;
    }
    if (!d.notify) continue;
    const all = notes(d);
    const defaults = all.filter((n) => !n.id.startsWith(`${d.id}_route_`));
    out.push(...(vt ? vtSearches(d.id, defaultSearchId(searchKind(d.id)), defaults).notes : defaults));
    for (const r of routesFor(d.id, routes)) {
      const ns = all.filter((n) => isRouteNotification(n.id, d.id, r.id));
      out.push(...(vt ? vtSearches(d.id, routeSearchId(r.id, searchKind(d.id)), ns).notes : ns));
    }
  }
  const byId = new Map(out.map((n) => [n.id, n])); // a later write of the same id wins, as in the plan
  return [...byId.values()].map((n) => ({ kind: 'notification' as const, id: n.id, body: n }));
}

/** What the lookup steps would publish now, from app KV (the lookups are built from it at deploy time). */
export type LookupSources = { overrides: Override[]; inventory: Inventory; clusters: Clusters; rules: ClassRule[]; windows: Window[] };
/** The CSV text of each Pulse lookup, as lookupSteps uploads it at `nowMs`. Pure. */
export function desiredLookups(src: LookupSources, nowMs = Date.now()): DriftObject[] {
  const csv = (t: { header: string[]; rows: unknown[][] }) => lookupCsv(t.header, t.rows);
  return [
    { kind: 'lookup', id: 'pulse_overrides.csv', body: csv(overridesTable(src.overrides ?? [], nowMs)) },
    { kind: 'lookup', id: 'pulse_assets.csv', body: csv(inventoryTable(src.inventory ?? {}, src.clusters ?? {}, src.rules ?? [])) },
    { kind: 'lookup', id: 'pulse_names.csv', body: csv(namesTable(src.inventory ?? {})) },
    { kind: 'lookup', id: 'pulse_maintenance.csv', body: csv(windowsTable(src.windows ?? [], Math.floor(nowMs / 1000))) },
  ];
}

/** What is in Cribl Search now. A kind whose read failed is null: it gets no rows (never "Deleted in Cribl"). */
export type InstalledSearch = {
  saved: { id: string }[];
  notifications: { id: string }[] | null;
  /** id → the raw CSV (content?raw=1) of each Pulse lookup that exists. */
  lookups: Record<string, string> | null;
};
/** What this version would write, for the notifications and lookups: null when it could not be read (targets, KV). */
export type DesiredExtra = { notifications: DriftObject[] | null; lookups: DriftObject[] | null; derived?: DerivedInputs | null };

/**
 * Spec 043 §3: classify() over every kind Pulse writes: the saved searches (savedDrift), the notifications and the
 * lookups. A notification or lookup edited in Cribl reads `edited`, one this version writes differently `upgrade`.
 * For the notifications and lookups the manifest rows count only when this version writes that object (a notification
 * the settings no longer produce is disabled by the deploy, never written again, so it is not "missing").
 */
export function searchDrift(s: AppSettings, installed: InstalledSearch, manifest: Manifest | null, desired: DesiredExtra): DriftRow[] {
  const rows = savedDrift(s, installed.saved, manifest, desired.derived ?? undefined);
  const more = (kind: 'notification' | 'lookup', want: DriftObject[] | null, have: DriftObject[] | null) => {
    if (!want || !have) return [];
    const ids = new Set(want.map((o) => o.id));
    const m = manifest ? { ...manifest, objects: (manifest.objects ?? []).filter((o) => o?.kind === kind && ids.has(o.id)) } : null;
    return classify(want, have, m);
  };
  const notes = installed.notifications
    ? installed.notifications.filter((x) => typeof x?.id === 'string' && x.id.startsWith('pulse_')).map((x) => ({ kind: 'notification' as const, id: x.id, body: x }))
    : null;
  const lookups = installed.lookups ? Object.entries(installed.lookups).map(([id, csv]) => ({ kind: 'lookup' as const, id, body: csv })) : null;
  return [...rows, ...more('notification', desired.notifications, notes), ...more('lookup', desired.lookups, lookups)];
}

export const outdatedCount =(rows: DriftRow[]): number => rows.filter((r) => OUTDATED_STATUSES.includes(r.status)).length;
