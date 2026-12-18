// Spec 044 §4: the fetch side of the health check. Builds a HealthInput from GET requests only.
// A 403 becomes { forbidden: <path> } and any other failure { error }; nothing here throws.
import { api, items, ApiError, type Input } from './api';
import type { SearchLoad } from './cadence';
import type { HealthInput, Slot } from './health';
import { APP_VERSION } from './appVersion';
import { loadSearchManifest } from './deploy';
import { desiredNotifications, outdatedCount, searchDrift } from './outdated';
import type { AppSettings } from './settings';

const SEARCH = '/m/default_search';
export const JOBS_LIMIT = 100;
export const JOBS_MAX_PAGES = 5;

/** error: the job's failure text, when the jobs response carries one (same fields the diagnostics bundle reads). */
type Job = {
  correlationId: string; status: string; timeCreated: number; error?: string;
  /** Spec 078: for the Search runs table. Missing fields stay undefined (the field names are best guesses). */
  id?: string; timeStarted?: number; timeCompleted?: number; cpuS?: number; rowsIn?: number;
};
const numOf = (...v: unknown[]): number | undefined => { for (const x of v) { if (typeof x === 'number' && Number.isFinite(x)) return x; } return undefined; };

/** The first non-empty error string a search job row carries: error, errorMessage, stats.error, statusMessage. */
export function jobError(j: Record<string, unknown>): string | undefined {
  const stats = j.stats && typeof j.stats === 'object' ? (j.stats as Record<string, unknown>) : {};
  const err = [j.error, j.errorMessage, stats.error, j.statusMessage].find((x) => typeof x === 'string' && x);
  return typeof err === 'string' ? err : undefined;
}
/** Spec 086 review fix: only the fields the QuickConnect check reads. A source config holds auth blocks, TLS settings,
 *  brokers and buckets, and HealthInput goes into the diagnostics bundle (health.json) as it is. */
export function inputForHealth(i: Record<string, unknown>): Input {
  const out: Input = { id: String(i.id ?? ''), type: String(i.type ?? '') };
  if (i.disabled === true) out.disabled = true;
  if (typeof i.sendToRoutes === 'boolean') out.sendToRoutes = i.sendToRoutes;
  if (Array.isArray(i.connections)) {
    out.connections = i.connections.map((c) => {
      const x = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
      return { ...(typeof x.output === 'string' ? { output: x.output } : {}), ...(typeof x.pipeline === 'string' ? { pipeline: x.pipeline } : {}) };
    });
  }
  return out;
}

/** A GET reader: `api` by default; the diagnostics bundle (spec 061) passes a memoized one so shared reads go out once. */
export type Get = <T = unknown>(path: string) => Promise<T>;

export async function slot<T>(path: string, read: () => Promise<T>): Promise<Slot<T>> {
  try { return { data: await read() }; }
  catch (e) {
    if (e instanceof ApiError && e.status === 403) return { forbidden: path };
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export const scheduledJobsPath = (page: number) => `${SEARCH}/search/jobs?type=scheduled&limit=${JOBS_LIMIT}&offset=${page * JOBS_LIMIT}`;

/** Scheduled search jobs, one GET per page; only pulse_* jobs are kept. */
export async function listScheduledJobs(get: Get = api): Promise<Job[]> {
  const out: Job[] = [];
  for (let page = 0; page < JOBS_MAX_PAGES; page++) {
    const r = await get<{ items?: Record<string, unknown>[] }>(scheduledJobsPath(page));
    const rows = items(r);
    for (const j of rows) {
      const cid = String(j.correlationId ?? '');
      if (!cid.startsWith('pulse_')) continue;
      const error = jobError(j);
      const cm = (j.cpuMetrics && typeof j.cpuMetrics === 'object' ? j.cpuMetrics : {}) as Record<string, unknown>;
      const tm = (j.totalMetrics && typeof j.totalMetrics === 'object' ? j.totalMetrics : {}) as Record<string, unknown>;
      const extra = {
        ...(typeof j.id === 'string' ? { id: j.id } : {}),
        ...(numOf(j.timeStarted) !== undefined ? { timeStarted: numOf(j.timeStarted) } : {}),
        ...(numOf(j.timeCompleted) !== undefined ? { timeCompleted: numOf(j.timeCompleted) } : {}),
        ...(numOf(j.cpuSeconds, j.cpuTime, cm.totalCPUSeconds) !== undefined ? { cpuS: numOf(j.cpuSeconds, j.cpuTime, cm.totalCPUSeconds) } : {}),
        ...(numOf(j.eventsIn, j.rowsIn, tm.eventsIn) !== undefined ? { rowsIn: numOf(j.eventsIn, j.rowsIn, tm.eventsIn) } : {}),
      };
      out.push({ correlationId: cid, status: String(j.status ?? ''), timeCreated: Number(j.timeCreated ?? 0), ...(error ? { error } : {}), ...extra });
    }
    if (rows.length < JOBS_LIMIT) break;
  }
  return out;
}

export type HealthLoaderArgs = {
  nowMs: number;
  groups: { id: string; deployed: boolean }[];
  bundledPackVersion?: string;
  /** Installed pack version per group (Setup's fleet data), null = not installed. */
  packs?: Record<string, string | null>;
  snapshot?: HealthInput['snapshot'];
  load?: SearchLoad;
  /** Spec 078: the sender census by source, for search:fleet-size. */
  census?: HealthInput['census'];
  /** When that census was counted (census/latest `at`, epoch ms): past CENSUS_TTL_S, no fleet-size row. */
  censusAt?: number;
  /** The rows behind that census (the fanout). */
  censusRows?: HealthInput['censusRows'];
  /** settings.rollCall: the hour the hourly digest and the daily roll call are scheduled at. */
  rollCall?: { hour: number; tz: string };
  rollupMode?: boolean;
  /** Spec 063 D3: the warm-up end (epoch ms), for alerts.paused. */
  rollupReadyAtMs?: number;
  targets?: string[];
  routeTargets?: string[];
  /** settings.notify.email (spec 058): counts as an alert channel. */
  email?: string;
  /** Spec 059: the settings and the incident link the plan builds with, for the search.version check. Absent = no check. */
  settings?: AppSettings;
  link?: { origin?: string; base?: string };
};

/**
 * The health check's groups: the watched ones, i.e. the worker groups Pulse has a deployment record for.
 * A group never deployed to is left out, so it shows no route or destination Problem (spec 044 §4: per watched group).
 */
export function watchedHealthGroups(groupIds: readonly string[], deployments: readonly { group?: string }[] | null | undefined): { id: string; deployed: boolean }[] {
  const done = new Set((deployments ?? []).map((d) => d.group));
  return groupIds.filter((id) => done.has(id)).map((id) => ({ id, deployed: true }));
}

/** The entities on screen (usePulse's fleet) and where they came from: the snapshot the Overview reads. */
export type SnapshotSource = {
  fleet: readonly { group: string; input: string; asset: string; key_src?: string; last_seen: number }[];
  stateSource: 'snapshot' | 'live' | 'stale';
  stateReason?: string;
  rollupVerdict?: { use: boolean };
  /** Spec 063: pulse_state's own rollup_ok (rollupView); when set it wins over the verdict, which checks the newest bucket only. */
  rollupOk?: boolean;
};

/** Spec 063: what a page knows about the rollup (usePulse), for the health check, the rollup-ready nudge and the
 *  Overview's pause line. No request. */
export type RollupState = {
  /** effectiveRollup(settings): 'off' on the daily load. */
  setting: 'auto' | 'off';
  /** Whether the deployed pulse_state reads the rollup (undefined until the snapshot read lands). */
  stateReadsRollup?: boolean;
  /** rollup_ok of the latest pulse_state run, when it reads the rollup. */
  stateRollupOk?: boolean;
  verdict?: { use: boolean };
  readyAtS?: number; ready?: boolean;
};
export type RollupView = { rollupMode: boolean; rollupOk?: boolean; rollupReadyAtMs?: number; paused: boolean; deployedMode?: 'rollup' | 'raw' };
/**
 * Spec 063: the deployed mode is what pulse_state reads (the setting until that is known). In rollup mode "ok" is
 * pulse_state's rollup_ok (its latest run, else the verdict and the readiness: a current rollup that is not a
 * lookback old is not ok); otherwise the verdict as before. `paused` = rollup mode with rollup_ok false.
 */
export function rollupView(r: RollupState): RollupView {
  const rollupMode = r.stateReadsRollup ?? r.setting !== 'off';
  const byVerdict = r.verdict ? r.verdict.use : undefined;
  const rollupOk = r.stateReadsRollup === true
    ? r.stateRollupOk ?? (byVerdict === undefined ? undefined : byVerdict && r.ready !== false)
    : byVerdict;
  return {
    rollupMode, rollupOk, paused: r.stateReadsRollup === true && rollupOk === false,
    ...(r.readyAtS !== undefined ? { rollupReadyAtMs: r.readyAtS * 1000 } : {}),
    ...(r.stateReadsRollup !== undefined ? { deployedMode: r.stateReadsRollup ? 'rollup' as const : 'raw' as const } : {}),
  };
}

/**
 * The health check's `snapshot`, built from the rows the Overview already shows (no request).
 * undefined = no snapshot yet: the first read has not landed, or pulse_state was rejected for a reason other than
 * 'empty' (missing, disabled, stale…; search.saved / search.state say why). An 'empty' pulse_state is a snapshot
 * with no heartbeat, so lake.fresh can answer "no heartbeat although groups are deployed".
 */
export function healthSnapshot(a: SnapshotSource): HealthInput['snapshot'] {
  const rollupOk = a.rollupOk !== undefined ? a.rollupOk : a.rollupVerdict ? a.rollupVerdict.use : undefined;
  if (a.stateSource === 'live' && a.stateReason === 'empty' && a.fleet.length === 0) return { newestHeartbeatMs: null, rollupOk, sources: [] };
  if (a.stateSource === 'live' && (a.stateReason || a.fleet.length === 0)) return undefined;
  let newest = 0;
  const by = new Map<string, { asset: string; key_src?: string }[]>();
  for (const e of a.fleet) {
    if (e.last_seen > newest) newest = e.last_seen;
    const name = `${e.group} / ${e.input}`;
    if (!by.has(name)) by.set(name, []);
    if (e.asset) by.get(name)!.push({ asset: e.asset, key_src: e.key_src });
  }
  return { newestHeartbeatMs: newest > 0 ? newest * 1000 : null, rollupOk, sources: [...by].map(([name, assets]) => ({ name, assets })) };
}

export async function loadHealthInput(a: HealthLoaderArgs, get: Get = api): Promise<HealthInput> {
  // Routes and destinations are read for watched (deployed) groups only; healthChecks answers the rest itself.
  const ids = a.groups.filter((g) => g.deployed).map((g) => g.id);
  const [inputSlots, routeSlots, destSlots, datasets, rawSaved, jobs, rawTargets, searchDeploy, rawNotes] = await Promise.all([
    // Spec 086: the same GET /m/<g>/system/inputs the diagnostics reader already makes (it is memoized there).
    Promise.all(ids.map((g) => slot(`/m/${g}/system/inputs`, async () => items<Record<string, unknown>>(await get(`/m/${g}/system/inputs`)).map(inputForHealth)))),
    Promise.all(ids.map((g) => slot(`/m/${g}/routes/default`, async () =>
      (items<{ routes?: { id: string; disabled?: boolean; final?: boolean }[] }>(await get(`/m/${g}/routes/default`))[0]?.routes ?? [])))),
    Promise.all(ids.map((g) => slot(`/m/${g}/system/outputs/pulse_lake`, async () => {
      try {
        // A cribl_lake output keeps its dataset in `destPath` (deploy.ts ensureDestination writes it there).
        const o = items<{ destPath?: string }>(await get(`/m/${g}/system/outputs/pulse_lake`))[0];
        return o ? { dataset: o.destPath } : null;
      } catch (e) { if (e instanceof ApiError && e.status === 404) return null; throw e; }
    }))),
    slot('/products/lake/lakes/default/datasets', async () => items<{ id: string }>(await get('/products/lake/lakes/default/datasets')).map((d) => d.id)),
    slot(`${SEARCH}/search/saved`, async () => items<{ id: string; schedule?: { enabled?: boolean; cronSchedule?: string } }>(await get(`${SEARCH}/search/saved`))),
    slot(`${SEARCH}/search/jobs`, () => listScheduledJobs(get)),
    slot('/notification-targets', async () => items<{ id: string; type?: string }>(await get('/notification-targets'))),
    // Spec 059: the Search deployment record and the notifications, only when the caller asks for search.version.
    a.settings ? slot('app KV deployments/search', loadSearchManifest) : Promise.resolve(undefined),
    a.settings ? slot(`${SEARCH}/notifications`, async () => items<{ id: string }>(await get(`${SEARCH}/notifications`))) : Promise.resolve(undefined),
  ]);
  const saved: HealthInput['saved'] = 'data' in rawSaved
    ? { data: rawSaved.data.map((x) => ({ id: x.id, enabled: !!x.schedule?.enabled, cron: x.schedule?.cronSchedule ?? '' })) } : rawSaved;
  const existing: HealthInput['existingTargets'] = 'data' in rawTargets ? { data: rawTargets.data.map((t) => t.id) } : rawTargets;
  // Spec 059 D3: the drift of the saved searches (the derived route searches included) and the notifications, as the
  // review rows count it. Lookups are left out here (they need the KV sources); a failed read is "not checked".
  let searchOutdated: HealthInput['searchOutdated'];
  if (a.settings && searchDeploy && 'data' in searchDeploy) {
    if (!('data' in rawSaved)) searchOutdated = rawSaved;
    else if (!('data' in rawTargets)) searchOutdated = rawTargets;
    else {
      const targetTypes = Object.fromEntries(rawTargets.data.map((t) => [t.id, String(t.type ?? '')]));
      const notes = rawNotes && 'data' in rawNotes ? rawNotes.data : null;
      const m = searchDeploy.data;
      searchOutdated = { data: outdatedCount(searchDrift(a.settings, { saved: rawSaved.data, notifications: notes, lookups: null }, m, {
        notifications: notes ? desiredNotifications(a.settings, m, targetTypes, a.link) : null, lookups: null, derived: { targetTypes, link: a.link } })) };
    }
  }
  const routes: NonNullable<HealthInput['routes']> = {};
  const dests: NonNullable<HealthInput['dests']> = {};
  const inputs: NonNullable<HealthInput['inputs']> = {};
  ids.forEach((g, i) => { routes[g] = routeSlots[i]; dests[g] = destSlots[i]; inputs[g] = inputSlots[i]; });
  return {
    nowMs: a.nowMs, groups: a.groups, bundledPackVersion: a.bundledPackVersion,
    packs: a.packs ? { data: a.packs } : undefined,
    routes, dests, inputs, datasets, rollupMode: a.rollupMode, ...(a.rollupReadyAtMs !== undefined ? { rollupReadyAtMs: a.rollupReadyAtMs } : {}), snapshot: a.snapshot, load: a.load, ...(a.census ? { census: a.census, ...(a.censusAt !== undefined ? { censusAt: a.censusAt } : {}) } : {}), rollCall: a.rollCall,
    saved, jobs, targets: a.targets, routeTargets: a.routeTargets, email: a.email, existingTargets: existing,
    ...(searchDeploy ? { searchDeploy: 'data' in searchDeploy ? { data: searchDeploy.data ? { app: searchDeploy.data.app, at: searchDeploy.data.at,
      // Spec 062 D4: a record written after a failed step says where it stopped.
      ...(searchDeploy.data.partial ? { partial: true, failedAt: searchDeploy.data.failedAt, failedMsg: searchDeploy.data.failedMsg } : {}) } : null } : searchDeploy,
      appVersion: APP_VERSION, searchOutdated } : {}),
  };
}
