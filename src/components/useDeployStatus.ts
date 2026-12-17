// Spec 043 §1/§5: reads what is deployed (GET only: deployments/search, the saved searches, the group list, and with
// the saved searches the notifications, their targets, the lookups' CSV and the KV they are built from) once on
// mount, and again each time the page bumps `reads` (after a run, a restore, Refresh), and derives the version line,
// the mixed-load pair, the upgrade banner and §3's drift of every kind Pulse writes. Never writes, never on a timer.
import { useEffect, useMemo, useState } from 'react';
import { api, items, listGroups } from '../lib/api';
import { listTargets } from '../lib/channelsApi';
import { loadClusters, loadInventory, loadRules } from '../lib/inventory';
import { loadWindows } from '../lib/maintenance';
import { APP_VERSION } from '../lib/appVersion';
import { installedLoad, type InstalledLoad } from '../lib/cadence';
import { LOOKUP_IDS, type BackupCounts } from '../lib/backup';
import type { DriftRow } from '../lib/drift';
import type { PendingRow } from '../lib/settingsDiff';
import { PACK_VERSION, listSaved, loadOverrides, loadSearchManifest, savedStatusOf, type SearchDeployment } from '../lib/deploy';
import { deployedFrom, mixedLoads, readsNewColumns, upgradeBanner, versionLine, waitingCount, type Banner } from '../lib/deployStatus';
import { compareVersions } from '../lib/releases';
import { hostMode, hostOrigin } from '../lib/host';
import { desiredLookups, desiredNotifications, searchDrift, type LookupSources } from '../lib/outdated';
import { pendingChanges } from '../lib/settingsDiff';
import type { AppSettings } from '../lib/settings';

/** Spec 043 §4/§6: what the review Drawer and the confirmation read (from the same GETs, nothing more). */
export type ReviewData = {
  pending: PendingRow[] | null; drift: DriftRow[] | null; from: string | null; installed: InstalledLoad | null;
  /** What the backup step would hold: the Pulse saved searches in Cribl, the notifications the last deploy recorded, the lookups. */
  counts: BackupCounts;
};
export type DeployStatus = { line: string; waiting: number; mixed: [string, string] | null; banner: Banner | null; readsNew: boolean; review: ReviewData;
  /** Spec 063: the rollup mode deployments/search records; undefined = no record (a first install) or no mode in it. */
  recordedMode?: 'rollup' | 'raw' };
type Rec = { group?: string; pack?: unknown; app?: unknown };
type Opts = {
  settings: AppSettings;
  /** deployments/<group> records (state). */
  records?: Rec[];
  /** The groups with their installed pack version, when the page has read them (Setup); else the group list is read. */
  groups?: { id: string; pack?: string | null }[] | null;
  /** Read the saved searches too (the version line and the mixed-load alert need them; the banner does not). */
  saved?: boolean;
  /** Bump to read again (after a run, a restore, or on Refresh). The first value reads on mount. */
  reads?: number;
};

/** The notifications, notification targets, lookups (raw CSV) and the KV the lookups are built from. Each part is
 *  null when its read failed, so that kind gets no drift rows rather than wrong ones. */
export type ExtraRead = { notifications: { id: string }[] | null; targetTypes: Record<string, string> | null;
  lookups: Record<string, string> | null; sources: LookupSources | null };

export async function readExtra(): Promise<ExtraRead> {
  const SEARCH = '/m/default_search';
  const [notifications, targetTypes, lookups, sources] = await Promise.all([
    api<{ items?: { id: string }[] }>(`${SEARCH}/notifications`).then((r) => items(r), () => null),
    listTargets().then((ts) => Object.fromEntries(ts.map((t) => [t.id, t.type])) as Record<string, string>, () => null),
    (async () => {
      const have = new Set(items<{ id: string }>(await api(`${SEARCH}/system/lookups`)).map((l) => l.id));
      const out: Record<string, string> = {};
      for (const id of LOOKUP_IDS.filter((x) => have.has(x))) {
        const csv = await api<unknown>(`${SEARCH}/system/lookups/${id}/content?raw=1`);
        out[id] = typeof csv === 'string' ? csv : JSON.stringify(csv);
      }
      return out;
    })().catch(() => null),
    Promise.all([loadOverrides(), loadInventory(), loadClusters(), loadRules(), loadWindows()])
      .then(([overrides, inventory, clusters, rules, windows]): LookupSources => ({ overrides, inventory, clusters, rules, windows }), () => null),
  ]);
  return { notifications, targetTypes, lookups, sources };
}

/** Spec 043 §3: the drift of the saved searches, and of the notifications and lookups when they were read. */
export function driftOf(settings: AppSettings, all: { id: string }[], m: SearchDeployment | null, extra: ExtraRead | null, nowMs = Date.now()): DriftRow[] {
  const link = { origin: hostOrigin(), base: typeof window !== 'undefined' ? window.CRIBL_BASE_PATH : undefined };
  return searchDrift(settings, { saved: all, notifications: extra?.notifications ?? null, lookups: extra?.lookups ?? null }, m, {
    notifications: extra?.targetTypes ? desiredNotifications(settings, m, extra.targetTypes, link) : null,
    lookups: extra?.sources ? desiredLookups(extra.sources, nowMs) : null,
    // Spec 059 D2: the route / default / slot searches too, built with the same target types and link as the plan.
    derived: extra?.targetTypes ? { targetTypes: extra.targetTypes, link } : null,
  });
}

export type StatusRead = { manifest: SearchDeployment | null; all: { id: string; [k: string]: unknown }[]; groupIds: string[]; extra: ExtraRead | null };

/** One read of what is deployed (GET only): deployments/search, and the saved searches, the group list and the extra
 *  reads when asked for. A failed part reads as empty, so the line shows what is known. */
export async function readDeployStatus({ saved, groups, demo = false }: { saved: boolean; groups: boolean; demo?: boolean }): Promise<StatusRead> {
  // Demo (spec 081 F6): no request; the searches the last demo deploy installed (none before one).
  if (demo) return (await import('../lib/demo')).demoStatusRead();
  const [manifest, all, gs, extra] = await Promise.all([
    loadSearchManifest().catch(() => null),
    saved ? listSaved().catch(() => []) : Promise.resolve([]),
    groups ? listGroups().catch(() => [] as { id: string }[]) : Promise.resolve([] as { id: string }[]),
    saved ? readExtra() : Promise.resolve(null),
  ]);
  return { manifest, all, groupIds: gs.map((g) => g.id), extra };
}

/** Spec 083 D6 (review R2): the review read before one group's Accuracy change from Settings (GET only), as switchReview
 *  takes it. Unlike readDeployStatus a failed part throws: an unread drift must not read as "nothing edited". */
export async function readSwitchReview(settings: AppSettings): Promise<{ deployed: boolean; drift: DriftRow[] }> {
  const m = await loadSearchManifest();
  if (!m) return { deployed: false, drift: [] };
  const [all, extra] = await Promise.all([listSaved(), readExtra()]);
  if (!extra.notifications || !extra.targetTypes || !extra.lookups || !extra.sources) throw new Error('the notifications or lookups could not be read');
  return { deployed: true, drift: driftOf(settings, all, m, extra) };
}

/**
 * `reads` counts the page's deliberate re-reads: a page bumps it after a run (Setup's onDone, a restore, Replace edits)
 * and on Refresh, so the version line, the mixed-load alert, the upgrade banner and the review rows follow what is now
 * deployed. Each change of `reads` reads again (not on a timer); the last status stays on screen until the new read
 * lands, and a read overtaken by a newer one (or by unmount) is dropped.
 */
export function useDeployStatus({ settings, records, groups, saved = true, reads = 0 }: Opts): DeployStatus | null {
  const [demo] = useState(() => hostMode() === 'demo');
  const [read, setRead] = useState<StatusRead | null>(
    () => (demo ? { manifest: null, all: [], groupIds: [], extra: null } : null));
  const readGroups = groups === undefined;
  useEffect(() => {
    let on = true; // demo: nothing is requested, only the last demo deploy is read back
    void readDeployStatus({ saved, groups: readGroups, demo }).then((r) => { if (on) setRead(r); });
    return () => { on = false; };
  }, [demo, saved, readGroups, reads]);
  return useMemo(() => {
    if (!read) return null;
    const recs = (records ?? []).filter((r) => r && typeof r === 'object');
    const packOf = (id: string) => { const p = recs.find((r) => r.group === id)?.pack; return typeof p === 'string' ? p : null; };
    const rows = groups ?? read.groupIds.map((id) => ({ id, pack: packOf(id) }));
    const status = savedStatusOf(settings, read.all);
    const load = installedLoad(status);
    const m = read.manifest;
    const drift = m ? driftOf(settings, read.all, m, read.extra) : null;
    const pending = m ? pendingChanges(m, settings) : null;
    const waiting = waitingCount(pending, drift);
    // Spec 062 D4: a partial record's own version is not deployed yet; the upgrade starts from the last complete one.
    const from = deployedFrom([m?.partial ? m.prevApp : m?.app, ...recs.map((r) => r.app)]);
    const packs = recs.map((r) => r.pack).filter((p): p is string => typeof p === 'string').sort(compareVersions);
    return {
      line: versionLine({ app: APP_VERSION, groups: rows, manifest: m, installed: load, anyInstalled: status.some((x) => x.exists), waiting }),
      waiting,
      mixed: load === 'mixed' ? mixedLoads(status) : null,
      // The search side follows the Search record (not the groups'), and a clean drift means nothing waits there.
      banner: upgradeBanner(APP_VERSION, from, packs[0] ?? null, PACK_VERSION,
        { searchFrom: m ? (m.partial ? m.prevApp ?? null : m.app) : from, searchClean: drift !== null && waiting === 0 }),
      readsNew: readsNewColumns(m ? (m.partial ? m.prevApp ?? from : m.app) : from, APP_VERSION),
      ...(m?.rollupMode === 'rollup' || m?.rollupMode === 'raw' ? { recordedMode: m.rollupMode } : {}),
      review: {
        pending, drift, from, installed: load,
        counts: {
          saved: read.all.filter((x) => typeof x.id === 'string' && x.id.startsWith('pulse_')).length,
          notifications: (m?.objects ?? []).filter((o) => o.kind === 'notification').length,
          lookups: LOOKUP_IDS.length,
        },
      },
    };
  }, [read, records, groups, settings]);
}
