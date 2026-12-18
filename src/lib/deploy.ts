import { api, items, runSearch, commitGroup, deployGroup, kvGet, kvPut, listDatasets, publishLookup, setPackVar, ApiError, type LakeDataset, type Row } from './api';
import { savedSearches, rollupQuery, lookbackSeconds, ROLL_CALL_MESSAGE, ROLL_CALL_NOTIFY, rollCallNotifySearch } from './kql';
import { recordApiError } from './clientErrors';
import { apiBase } from './host';
import { conflictFiles, editsIn, unpackCrbl, type PackEdit } from './packEdits';
import { cadenceOf, chainStepS, groupPeriod, longRouteKeepLastN, longRouteWindowS, normalizeLoad, routeKeepLastN, routeWindowS } from './cadence';
import { seenDataset, rollupDataset, rollupDatasetOf, rollupMaxLagS, rollupPrimeS, rollupPrimeText, rollupReadiness, rollupSpanOf, rollupVerdict, utcMinute, type RollupVerdict } from './rollup';
import { loadClusters, loadInventory, loadRules, publishInventory, publishNames } from './inventory';
import { pruneOverrides } from './retire';
import { loadWindows, publishWindows } from './maintenance';
import { defaultEvents, loadSettings, saveSettings, validDestination, type AppSettings } from './settings';
import { channelRows, disabledSaved } from './channels';
import { routeFilterFor } from './routeFilter';
import { baseIdOf, defaultSearchId, defaultSearchQuery, defaultTargetOrder, effectiveCondition, isRouteNotification, notificationsFor, oneTargetProblem, routeSearchId,
  routeSearchQuery, rollCallNotifications, routesFor, p4RouteWarningTexts, routingMode, searchKind, shiftCron, staleDefaults, staleNotifications, vtSearches,
  type NotificationBody, type Route } from './routes';
import { listTargets } from './channelsApi';
import { MAX_SPAN_S } from './timescope';
import { APP_VERSION } from './appVersion';
import { hashOf, type ManifestObject, type ObjKind } from './drift';
import { lookupCsv } from './lookupCsv';
import { saveKeyChange } from './keyChange';
import { withBackup } from './backup';
import { bundledPack, stagePack } from './packFile';
import { PROBE_DEFAULT_MIN, PROBE_EXTEND_MIN, PROBE_MAX_MIN, probeRulesFor, probeVars } from './keyProbe';
import { probeInputsFor } from './novelty';
import { chosenSources, markDeployedKnown } from './noveltyKnown';

export { routeFilterFor };
export { listTargets } from './channelsApi';

export const PACK_ID = 'cribl-pulse';
export const PACK_VERSION = '1.6.0';
export const ROUTE_ID = 'pulse_observer';
const SEARCH = '/m/default_search';

/** A confirmable unit of work. Nothing runs until the user applies the plan.
 *  `needs` (spec 016): ids of earlier steps this one depends on. When the user skips a failed step, the steps that
 *  need it are skipped too, instead of running against a half-built config (a route to a destination that isn't there). */
/** `lines`: extra plan lines under the detail, e.g. one per notification the step writes (spec 035). */
/** `skippable`: the step can be skipped while pending or running, and a skip or a failure does not fail the plan
 *  (plan.ts). The text says what skipping it means (spec 043 §6: the rollup backfill). */
/** `always` (spec 062 D4): the step runs even after a failed or skipped step it needs (the Search record, which notes
 *  the failure), and retryLane runs it again whenever the retry ran a step of its lane. Only a needed `gate` step
 *  holds it: the backup (spec 043 §7, no backup, no write). */
export type Step = { id: string; title: string; detail: string; lines?: string[]; volatile?: boolean; needs?: string[]; skippable?: string; always?: true;
  gate?: true; /** keyPlan's remember step: when the deploy finished (epoch s), set once it ran. */ atS?: number; run: () => Promise<string> };

const quote = (s: string) => `'${s.replace(/'/g, "\\'")}'`;

/** Stream's refusal to re-install the version that is already there. The pre-check below normally avoids it; this
 *  covers a pack list that omits `version`. */
const sameVersion = (e: unknown) => e instanceof ApiError && e.status >= 400 && e.status < 500 &&
  /same version|already (installed|exists|at)|up.to.date|nothing to (upgrade|update)/i.test(`${e.message} ${e.body}`);

async function uploadPack(group: string): Promise<string> {
  const installed = items<{ id: string; version?: string }>(await api(`/m/${group}/packs`)).find((p) => p.id === PACK_ID);
  // Spec 016: the same version is not re-uploaded (Stream refuses an upgrade to the installed version). The variables
  // are still set, so a re-deploy keeps doing its job: the worker group name and the asset keys.
  let kept = installed?.version === PACK_VERSION;
  let edits = 0;
  let unreadable: string | undefined;
  if (!kept && installed) {
    try { edits = await editsOnGroup(group); }
    catch (e) { unreadable = e instanceof Error ? e.message : String(e); }
  }
  if (unreadable !== undefined) {
    // Fail closed (spec 043 D7): edits that can't be read may still be there, so the pack is kept, not replaced.
    const n = await setPulseVars(group);
    return `pack ${installed?.version ?? PACK_VERSION} kept: its edits on the group could not be read (${unreadable}), not upgraded` +
      `${n ? `, ${n} sender key rule(s) restored` : ''}. Check that Pulse may read /m/${group}/packs/${PACK_ID}/export, then deploy again.`;
  }
  if (edits > 0) {
    // Spec 043 D7: an edited pack is not replaced; Pulse's own variables are still set and the lane goes on.
    const n = await setPulseVars(group);
    return `pack ${installed?.version ?? PACK_VERSION} kept: edited on the group (${edits} change${edits === 1 ? '' : 's'}), not upgraded${n ? `, ${n} sender key rule(s) restored` : ''}`;
  }
  if (!kept) {
    const up = await stagePack(group, await bundledPack());
    try {
      if (installed) await api(`/m/${group}/packs/${PACK_ID}`, { method: 'PATCH', json: { source: up.source } });
      else await api(`/m/${group}/packs`, { method: 'POST', json: { source: up.source, id: PACK_ID } });
    } catch (e) { if (!installed || !sameVersion(e)) throw e; kept = true; }
  }
  const nKeys = await setPulseVars(group);
  const what = kept ? `pack ${PACK_VERSION} already installed, kept` : `${installed ? 'pack upgraded to' : 'pack installed,'} ${PACK_VERSION}`;
  return `${what}${nKeys ? `, ${nKeys} sender key rule(s) restored` : ''}`;
}

/** Replace on purpose (spec 043 §9): the shipped pack over whatever is on the group, then Pulse's variables again. */
export async function upgradePackOnGroup(group: string): Promise<string> {
  const up = await stagePack(group, await bundledPack());
  await api(`/m/${group}/packs/${PACK_ID}`, { method: 'PATCH', json: { source: up.source } });
  const n = await setPulseVars(group);
  return `pack upgraded to ${PACK_VERSION}, edits replaced${n ? `, ${n} sender key rule(s) restored` : ''}`;
}

/** Sets PULSE_WORKER_GROUP and, from app KV, PULSE_KEYS (an upgrade resets pack variables to the shipped defaults). */
async function setPulseVars(group: string): Promise<number> {
  await setPackVar(group, PACK_ID, 'PULSE_WORKER_GROUP', 'string', quote(group), 'Set by Pulse app');
  const keys = await kvGet<Record<string, string>>(`keys/${group}`, {});
  const n = Object.keys(keys).length;
  if (n) await setPackVar(group, PACK_ID, 'PULSE_KEYS', 'object', JSON.stringify(keys), 'Sender key per source (set by the Pulse app)');
  return n;
}

/** Number of user edits of the installed pack on the group (0 = unedited). merge_safe answers 200 when nothing
 *  conflicts, 409 with the conflicting files otherwise; only those files are compared (default_only vs merge). */
async function editsOnGroup(group: string): Promise<number> {
  return (await groupPackEdits(group)).length;
}

/** Spec 043 §4/§9: the user's edits of the installed pack on a group, each tagged with the group ([] = unedited).
 *  GET only: export?mode=merge_safe, then the default_only and merge exports on a 409. Fails closed: only a 2xx from
 *  merge_safe means "as shipped". Any other status (a 403 when the grant is missing, a 500) and any error while reading
 *  or unpacking the exports throws, so the caller never takes an unreadable pack for an unedited one. */
export async function groupPackEdits(group: string): Promise<GroupPackEdit[]> {
  const base = `${apiBase()}/m/${group}/packs/${PACK_ID}/export`;
  const res = await fetch(`${base}?mode=merge_safe`);
  if (res.ok) return [];
  if (res.status !== 409) throw new Error(`export?mode=merge_safe: ${res.status}`);
  const files = conflictFiles(await res.text());
  const get = async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url.slice(url.lastIndexOf('/') + 1)}: ${r.status}`);
    const what = url.slice(url.lastIndexOf('/') + 1);
    let files: Record<string, string>;
    try { files = await unpackCrbl(await r.arrayBuffer()); }
    catch (e) { throw new Error(`${what}: unreadable export (${e instanceof Error ? e.message : String(e)})`); }
    // A pack export always holds files; none means the answer was not a .crbl (an HTML error page, a truncated body).
    if (!Object.keys(files).length) throw new Error(`${what}: unreadable export (no files)`);
    return files;
  };
  const shipped = await get(`${apiBase()}/m/${group}/packs/${PACK_ID}/export?mode=default_only`);
  const merged = await get(`${apiBase()}/m/${group}/packs/${PACK_ID}/export?mode=merge`);
  return editsIn(shipped, merged, files).map((e) => ({ ...e, group }));
}
export type GroupPackEdit = PackEdit & { group: string };

/** 409 "already exists" from a create call — the object is there, which is what we wanted. */
const alreadyExists = (e: unknown) => e instanceof ApiError && e.status === 409;

/** Spec 015: new Pulse datasets are Parquet, already on Search Dataset Type v2 (the v2 config lives on the Lake
 *  dataset itself as `searchConfig`; this is what the UI writes for a Parquet dataset set to v2). */
const DESCRIPTION = 'Pulse heartbeat metrics (pulse.heartbeat)';
const PARQUET_V2 = { description: DESCRIPTION, metadata: { enableAcceleration: false }, searchVersion: 'v2',
  pathFilters: [{ filter: '**/*.parquet', dataTypeId: 'cribl_lake_parquet', dataPathFormat: 'parquet' }] };

/** A Lake dataset's format; undefined when the dataset doesn't exist (yet). A listed dataset without one is JSON. */
export const formatOf = (datasets: LakeDataset[], id: string) => { const d = datasets.find((x) => x.id === id); return d ? d.format ?? 'json' : undefined; };

/** The destination a Deploy plan writes through when the user picks `dataset` (spec 015). A switch to a dataset of
 *  another format gets its own destination — `<destination>_pq` for Parquet, the plain id back for JSON — because an
 *  existing destination's format is never changed in place (CRIBL-37604). New datasets are created as Parquet. */
export function destinationFor(s: AppSettings, datasets: LakeDataset[], dataset: string) {
  const cur = formatOf(datasets, s.dataset), next = formatOf(datasets, dataset) ?? 'parquet';
  if (dataset === s.dataset || !cur || cur === next) return s.destination;
  const plain = s.destination.replace(/_pq$/, '');
  return next === 'parquet' ? `${plain}_pq` : plain;
}

/** Creates `name` if missing. `format` is the format a new dataset gets: Parquet (Search v2) by default; the rollup
 *  dataset passes the raw dataset's format. */
export async function ensureDataset(name: string, format: string = 'parquet') {
  // Best-effort pre-check: under policiesOnly the list may hide (or refuse) existing datasets.
  const ds = await listDatasets().catch(() => [] as LakeDataset[]);
  const found = ds.find((d) => d.id === name);
  // An existing dataset is never re-formatted in place: CRIBL-37604 leaves files whose extension doesn't match their
  // content after a format change, and Search then fails. Moving to Parquet means a new dataset (see the Deploy page).
  if (found) return `dataset ${name} exists (${found.format ?? 'json'}, kept as is)`;
  const parquet = format === 'parquet';
  try {
    await api('/products/lake/lakes/default/datasets', { method: 'POST', json: {
      id: name, format, retentionPeriodInDays: 30, description: DESCRIPTION, ...(parquet ? { searchConfig: PARQUET_V2 } : {}) } });
  } catch (e) {
    if (alreadyExists(e)) return `dataset ${name} already exists — kept as is`;
    throw e;
  }
  return `dataset ${name} created (${parquet ? 'Parquet, Search v2' : format})`;
}

/** Spec 083 D10: the rollup datasets a deploy ensures: `_5m`, and the refresh period's own when it has a rollup.
 *  Once a day runs no rollup, so it gets no `_1h` (rollupDatasetOf(ds, 'daily') would name one). */
const rollupDatasetNames = (s: AppSettings): string[] => {
  const load = normalizeLoad(s.searchLoad);
  return [...new Set([rollupDataset(s.dataset), ...(load === 'daily' ? [] : [rollupDatasetOf(s.dataset, load)])])];
};

/** Spec 026: the 5-minute rollup dataset follows the raw dataset's format (Parquet for a new install). */
async function ensureRollupDataset(s: AppSettings) {
  const ds = await listDatasets().catch(() => [] as LakeDataset[]);
  const format = formatOf(ds, s.dataset) ?? 'parquet';
  const names = rollupDatasetNames(s);
  const out: string[] = [];
  for (const n of names) out.push(await ensureDataset(n, format));
  return out.join('; ');
}

/** Spec 084 D11a: the `_seen` dataset (the 30-day memory), created like `_5m`: the raw dataset's format, only if missing. */
async function ensureSeenDataset(s: AppSettings) {
  const ds = await listDatasets().catch(() => [] as LakeDataset[]);
  return ensureDataset(seenDataset(s.dataset), formatOf(ds, s.dataset) ?? 'parquet');
}
const seenStep = (s: AppSettings): Step => ({ id: 'dataset-seen', title: `Lake dataset ${seenDataset(s.dataset)}`,
  detail: 'the 30-day memory of senders written by pulse_seen, same format as the raw dataset — created only if missing',
  run: () => ensureSeenDataset(s) });

/** Spec 083 D6: the heartbeat period (seconds) a group writes, as the PULSE_HB_PERIOD_S pack variable. */
const hbPeriodFor = (group: string, s: AppSettings) => groupPeriod(normalizeLoad(s.searchLoad), s.accuracy?.[group]);
const hbPeriodStep = (group: string, s: AppSettings, id: string, needs?: string[]): Step => {
  const p = String(hbPeriodFor(group, s));
  return { id, title: `Heartbeat period on ${group}: ${p} s`, volatile: true, ...(needs ? { needs } : {}),
    detail: `pack variable PULSE_HB_PERIOD_S = ${p} on ${group}`,
    run: async () => {
      await setPackVar(group, PACK_ID, 'PULSE_HB_PERIOD_S', 'number', String(groupPeriod(normalizeLoad(s.searchLoad), s.accuracy?.[group])), 'Heartbeat period in seconds (set by the Pulse app)');
      return `heartbeat period ${p} s`; } };
};

/** Spec 083 D6: change the heartbeat period of each group (write the variable, commit, deploy) and make sure the
 *  rollup dataset of the refresh period exists. Building the plan sends no request. */
export function periodPlan(groups: string[], s: AppSettings): Step[] {
  const load = normalizeLoad(s.searchLoad);
  const rolled = rollupDatasetOf(s.dataset, load);
  return [
    ...(load === 'standard' || load === 'fast' || load === 'daily' ? [] : [{ id: 'dataset-rollup', title: `Lake dataset ${rolled}`,
      detail: `the rollup of this refresh period, same format as the raw dataset — created only if missing`, run: () => ensureRollupDataset(s) } as Step]),
    seenStep(s),
    ...groups.flatMap((g) => [
      hbPeriodStep(g, s, `hb-period-${g}`),
      ...commitSteps(g, 'Pulse: heartbeat period').map((st) => ({ ...st, id: `${st.id}-${g}`,
        needs: st.needs ? st.needs.map((n) => `${n}-${g}`) : [`hb-period-${g}`] })),
      // The record says which period the group runs, so Setup's next deploy does not write it again (periodChanged).
      { id: `record-period-${g}`, title: 'Record the heartbeat period', detail: `app KV deployments/${g}: hbPeriod ${hbPeriodFor(g, s)} s`,
        needs: [`hb-period-${g}`, `deploy-${g}`], run: async () => {
          const rec = await kvGet<Deployment | null>(`deployments/${g}`, null);
          if (!rec || typeof rec !== 'object') return 'no deployment record (the next deploy records it)';
          await kvPut(`deployments/${g}`, { ...rec, hbPeriod: hbPeriodFor(g, s) });
          return `recorded ${hbPeriodFor(g, s)} s`; } } as Step,
    ]),
  ];
}

/** What a Lake destination writes: its own `format` when set, else its dataset's (a destination without `format`
 *  follows its dataset), else JSON. */
export const destFormatOf = (datasets: LakeDataset[], o: { format?: string; destPath?: string }) =>
  o.format ?? formatOf(datasets, o.destPath ?? '') ?? 'json';

async function ensureDestination(group: string, s: AppSettings) {
  // The destination writes in its dataset's format. Spec 016: a Parquet destination carries no `format` field, as the UI
  // creates them — `format: 'parquet'` makes Stream ask for a Parquet schema (500 "A Parquet schema must be selected
  // from the Parquet Settings tab"), which a Lake destination doesn't use. JSON keeps an explicit `format: 'json'`.
  // An existing destination never changes format (CRIBL-37604: leftover staging files are finalized in the new format
  // under the old extension). A move to Parquet uses a new destination id instead.
  if (!validDestination(s.destination))
    throw new Error(`destination id "${s.destination}" can only use letters, digits, _ and - (Stream refuses it). Change it in Settings → Data, for example to pulse_lake.`);
  const datasets = await listDatasets().catch(() => [] as LakeDataset[]);
  const current = items<{ id: string; format?: string; destPath?: string }>(await api(`/m/${group}/system/outputs`)).find((o) => o.id === s.destination);
  const known = formatOf(datasets, s.dataset);
  // Already writing this dataset: the format can't change (a dataset is never re-formatted), so keep the destination's
  // own `format` field as it is — also when the dataset list is unavailable and the format can't be looked up.
  const same = !!current && current.destPath === s.dataset;
  const format = known ?? (same ? current!.format ?? 'its dataset format' : 'parquet');   // a new dataset is Parquet
  const field = same && !known ? current!.format : format === 'parquet' ? undefined : format;
  const body = { id: s.destination, type: 'cribl_lake', destPath: s.dataset, storageLocationId: 'cribl_lake', compress: 'gzip',
    ...(field ? { format: field } : {}), maxFileOpenTimeSec: 60, maxFileIdleTimeSec: 30, maxFileSizeMB: 32, onBackpressure: 'drop',
    description: `Pulse heartbeat metrics → Cribl Lake ${s.dataset} (${known ?? field ?? (same ? 'dataset format' : 'parquet')}, 60s roll)` };
  const was = current && (same ? (current.format && known ? current.format : format) : destFormatOf(datasets, current));
  if (current && was !== format)
    throw new Error(`destination ${s.destination} writes ${was} to ${current.destPath}; it is not switched to ${format} in place (CRIBL-37604). ` +
      `Pick the dataset again on the Deploy page, or set another destination id in Settings (for example ${s.destination.replace(/_pq$/, '')}${format === 'parquet' ? '_pq' : ''}).`);
  const exists = !!current;
  if (!exists) {
    try { await api(`/m/${group}/system/outputs`, { method: 'POST', json: body }); return `destination ${s.destination} created`; }
    catch (e) { if (!alreadyExists(e)) throw e; }
  }
  await api(`/m/${group}/system/outputs/${s.destination}`, { method: 'PATCH', json: body });
  return `destination ${s.destination} updated`;
}

async function upsertRoute(group: string, filter: string, s: AppSettings) {
  const table = items<{ id: string; routes: Row[] }>(await api(`/m/${group}/routes/default`))[0];
  const routes = table.routes.filter((r) => r.id !== ROUTE_ID);
  routes.unshift({ id: ROUTE_ID, name: ROUTE_ID, filter, pipeline: `pack:${PACK_ID}`, output: s.destination,
    final: false, disabled: false, description: 'Pulse observer: clones events into the heartbeat pack' });
  await api(`/m/${group}/routes/default`, { method: 'PATCH', json: { ...table, routes } });
  return 'route pulse_observer at top (final=false)';
}

/** Commit, then deploy, as two steps (spec 016): a failed deploy is retried with the commit already made, instead of
 *  committing again (which has nothing new to commit). Nothing new to commit is not an error: the plan carries on. */
/** `group` can be read at run time (a restored pack's group comes from its backup slot; undefined = nothing to commit).
 *  `needs`: the step(s) whose writes the commit carries (the pack PATCH of a replace or a restore). */
export function commitSteps(group: string | (() => Promise<string | undefined>), message: string, o: { needs?: string[]; label?: string } = {}): Step[] {
  let commit: string | undefined, g: string | undefined;
  const name = o.label ?? (typeof group === 'string' ? group : 'the pack');
  return [
    { id: 'commit', title: 'Commit', detail: `group ${name}: ${message}`, ...(o.needs ? { needs: o.needs } : {}),
      run: async () => {
        g = typeof group === 'string' ? group : await group();
        if (!g) { commit = undefined; return 'nothing new to commit'; }
        commit = await commitGroup(g, message); return commit ? `committed ${commit.slice(0, 8)}` : 'nothing new to commit'; } },
    { id: 'deploy', title: 'Deploy', detail: `push group ${name}'s committed config to its workers`, needs: ['commit'],
      run: async () => { if (!commit || !g) return `nothing new to deploy (if an earlier deploy did not finish, deploy ${g ?? name} in Stream)`;
        await deployGroup(g, commit); return `deployed ${commit.slice(0, 8)}`; } },
  ];
}

/** What app KV deployments/<group> holds. `dataset` and `destination` are recorded since spec 016 (older records
 *  don't have them). `inputs` is empty when every source is watched. */
export type Deployment = { group: string; inputs: string[]; filter: string; at: string; pack: string; dataset?: string; destination?: string;
  /** Spec 043: the Pulse version that wrote the record (absent before 043) and the group's commit before the deploy. */
  app?: string; prevCommit?: string | null;
  /** Spec 083 D6: the PULSE_HB_PERIOD_S the group was last given (absent before the fix of R1: the pack default, 60). */
  hbPeriod?: number };

/** Spec 083 D6: the heartbeat period a deployment record says its group runs. A record without `hbPeriod` runs the
 *  pack's default, 60 s (the only value written before the refresh period had a heartbeat period of its own). */
export const recordedHbPeriod = (prev: Pick<Deployment, 'hbPeriod'> | null | undefined): number =>
  typeof prev?.hbPeriod === 'number' && Number.isFinite(prev.hbPeriod) ? prev.hbPeriod : 60;

/** Spec 083 D6: true when a deployed group's heartbeat period differs from what the settings want now (the refresh
 *  period or the group's accuracy changed since its last deploy), so a re-deploy must write PULSE_HB_PERIOD_S even
 *  when only the route (or nothing) would change otherwise. Never deployed: false (the full plan writes it). */
export function periodChanged(prev: Deployment | null | undefined, s: AppSettings): boolean {
  if (!prev) return false;
  return recordedHbPeriod(prev) !== hbPeriodFor(prev.group, s);
}

/** Spec 043 §1: who deployed a record. A record without `app` was written before 043, by an earlier Pulse. */
export const EARLIER_PULSE = 'an earlier Pulse';
export const deployedBy = (rec: { app?: unknown } | null | undefined): string =>
  typeof rec?.app === 'string' && rec.app ? `Pulse ${rec.app}` : EARLIER_PULSE;

/** The commit a group runs (`configVersion` of GET /master/groups/<id>); undefined when it can't be read. */
export async function groupCommit(group: string): Promise<string | undefined> {
  try {
    const g = items<{ id?: string; configVersion?: unknown }>(await api(`/master/groups/${group}`))[0];
    return typeof g?.configVersion === 'string' && g.configVersion ? g.configVersion : undefined;
  } catch { return undefined; }
}

const routeSteps = (group: string, inputs: string[], s: AppSettings, message: string): Step[] => {
  const filter = routeFilterFor(inputs, s.routeFilter);
  // Read once, before this plan commits or deploys anything (a retry of the route step keeps the first value).
  let prevCommit: string | undefined, prevRead = false;
  return [
    { id: 'route', title: `Route ${ROUTE_ID}`, detail: `top of routing table, final=false, filter: ${filter}`, volatile: true, needs: ['dest'], run: async () => {
      if (!prevRead) { prevCommit = await groupCommit(group); prevRead = true; }
      return upsertRoute(group, filter, s); } },
    ...commitSteps(group, message),
    { id: 'record', title: 'Record deployment', detail: 'app KV deployments/' + group, needs: ['route', 'deploy'], run: async () => {
      const rec: Deployment = { group, inputs, filter, at: new Date().toISOString(), pack: PACK_VERSION, dataset: s.dataset, destination: s.destination,
        app: APP_VERSION, prevCommit: prevCommit ?? null, hbPeriod: hbPeriodFor(group, s) };
      await kvPut(`deployments/${group}`, rec); return 'saved'; } },
  ];
};

const sourcesLabel = (inputs: string[]) => inputs.join(', ') || 'all sources';

/** Spec 080 D11: the listen window, app KV setup/listen. */
export type ListenWindow = { startS: number; endS: number; groups?: string[]; inputs?: string[]; rules?: Record<string, string[]> }; // groups: the Setup guide's listened groups (a reload resumes on them)
export const LISTEN_KEY = 'setup/listen';
export const loadListenWindow = () => kvGet<ListenWindow | null>(LISTEN_KEY, null);
export const saveListenWindow = (w: ListenWindow) => kvPut(LISTEN_KEY, w);

/** The window a later plan (extend, probe a rule) saves on top of: the record now in KV when it is the same window
 *  (same start), so the rules other plans stored there for other groups are kept, else the window in hand. Setup's
 *  in-memory copy can be stale (spec 090 A2/B3: the rules must survive every plan). */
async function currentWindow(w: ListenWindow | null): Promise<ListenWindow | null> {
  const cur = await loadListenWindow().catch(() => null);
  const ok = !!cur && typeof cur.startS === 'number' && typeof cur.endS === 'number';
  if (!w) return ok ? cur : null;
  if (!ok || cur!.startS !== w.startS) return w;
  return { ...w, ...cur!, rules: { ...w.rules, ...cur!.rules } };
}

/** The new end of the listen window: +10 min, never past 60 min from the start. */
export const extendedEndS = (w: ListenWindow): number => Math.min(w.endS + PROBE_EXTEND_MIN * 60, w.startS + PROBE_MAX_MIN * 60);

const readPackVar = async (group: string, id: string): Promise<string | undefined> => {
  try {
    const r = await api<{ items?: { value?: unknown }[]; value?: unknown }>(`/m/${group}/p/${PACK_ID}/lib/vars/${id}`);
    const v = r && Array.isArray(r.items) ? r.items[0]?.value : r?.value;
    return v == null ? undefined : String(v);
  } catch { return undefined; }
};
/** The probe window now open on a group: the pack variables read back, else the setup/listen record. */
async function currentProbe(group: string): Promise<{ untilS: number; inputs: string[] }> {
  const u = await readPackVar(group, 'PULSE_PROBE_UNTIL');
  const i = await readPackVar(group, 'PULSE_PROBE_INPUTS');
  if (u !== undefined && Number.isFinite(Number(u))) {
    let inputs: string[] = [];
    try { const a: unknown = JSON.parse(i ?? '[]'); if (Array.isArray(a)) inputs = a.map(String); } catch { /* none */ }
    return { untilS: Number(u), inputs };
  }
  const w = await loadListenWindow().catch(() => null);
  return w ? { untilS: w.endS, inputs: w.inputs ?? [] } : { untilS: 0, inputs: [] };
}

const probeVarsSteps = (group: string, until: () => number, rules?: () => Promise<string[]>): Step => ({
  id: `probe-vars-${group}`, title: `Probe variables on ${group}`, volatile: true,
  detail: `pack variable PULSE_PROBE_UNTIL${rules ? ' and PULSE_PROBE_RULES' : ''} on ${group}`,
  run: async () => {
    const u = until();
    await setPackVar(group, PACK_ID, 'PULSE_PROBE_UNTIL', 'number', String(u), 'Probe every sender key until this time (set by the Pulse app)');
    if (rules) await setPackVar(group, PACK_ID, 'PULSE_PROBE_RULES', 'array', JSON.stringify(await rules()), 'Sender key rules to probe (set by the Pulse app)');
    return u ? `probing until ${u}` : 'probe off';
  } });

/** Spec 080: the Stream-only Listen plan. Pack, Lake dataset, destination, route, probe variables, commit/deploy: no
 *  saved search, alert or roll call. The Listen step runs before anything is deployed, so the route's output (the Lake
 *  destination) and the dataset that listenQuery reads are created here when missing, as the Deploy plan does; without
 *  them the pulse.keyprobe and heartbeat rows have nowhere to land. The `dataset` step is shared by every group.
 *  `window`: the record to fill and save, when several plans (Setup's Listen, one per group) share one window: each
 *  probe-vars step adds its group's rules to it, so the listen-window step saves every group's rules. */
export function listenPlan(groups: string[], inputs: string[], s: AppSettings, o: { nowS?: number; keys?: Record<string, Record<string, string>>; window?: ListenWindow;
  /** Review fix: rules written in Setup's drawer, by group, probed first (as extendPlan does). */
  extra?: Record<string, string[]> } = {}): Step[] {
  const startS = o.nowS ?? Math.floor(Date.now() / 1000);
  const win: ListenWindow = o.window ?? { startS, endS: startS + PROBE_DEFAULT_MIN * 60 };
  const filter = routeFilterFor(inputs, s.routeFilter);
  const steps: Step[] = [{ id: 'dataset', title: `Lake dataset ${s.dataset}`,
    detail: 'Parquet + Search v2, 30 days — created only if missing (an existing dataset keeps its format)', run: () => ensureDataset(s.dataset) }];
  for (const g of groups) {
    const keysOf = async () => o.keys?.[g] ?? await loadKeys(g);
    steps.push(
      { id: `pack-${g}`, title: `Install / upgrade pack ${PACK_ID} ${PACK_VERSION}`, detail: `group ${g}`, run: () => uploadPack(g) },
      { id: `dest-${g}`, title: `Destination ${s.destination}`, detail: `group ${g}: cribl_lake → ${s.dataset}, 60 s file roll`, needs: ['dataset'], run: () => ensureDestination(g, s) },
      { id: `route-${g}`, title: `Route ${ROUTE_ID}`, detail: `group ${g}: top of routing table, final=false, filter: ${filter}`, volatile: true, needs: [`pack-${g}`, `dest-${g}`], run: () => upsertRoute(g, filter, s) },
      probeVarsSteps(g, () => win.endS, async () => {
        const r = probeRulesFor(await keysOf(), o.extra?.[g] ?? []);
        win.rules = { ...win.rules, [g]: r };
        return r;
      }),
      ...commitSteps(g, `Pulse: listen on ${sourcesLabel(inputs)}`).map((st) => ({ ...st, id: `${st.id}-${g}`, ...(st.needs ? { needs: st.needs.map((n) => `${n}-${g}`) } : {}) })),
    );
  }
  steps.push({ id: 'listen-window', title: 'Remember the listen window', detail: `app KV ${LISTEN_KEY}`, run: async () => { await saveListenWindow(win); return `${win.startS} to ${win.endS}`; } });
  return steps;
}

/** The Setup guide's Listen plan over every ticked group, each with its own sources: one listenPlan per group sharing
 *  the window record `win` (its groups let a reload resume on them). The shared Lake dataset step once at the start,
 *  listenPlan's own listen-window step once at the end, so KV setup/listen gets every group's `rules` (spec 090 A2). */
export function setupListenPlan(targets: { group: string; inputs: string[] }[], s: AppSettings, win: ListenWindow,
  o: { keys?: Record<string, Record<string, string>>; extra?: Record<string, string[]> } = {}): Step[] {
  const all = targets.map((t) => listenPlan([t.group], t.inputs, s, { nowS: win.startS, keys: o.keys, window: win, extra: o.extra }));
  const datasetStep = all[0]?.find((st) => st.id === 'dataset');
  const windowStep = all[0]?.find((st) => st.id === 'listen-window');
  return [...(datasetStep ? [datasetStep] : []), ...all.flatMap((p) => p.filter((st) => st.id !== 'listen-window' && st.id !== 'dataset')), ...(windowStep ? [windowStep] : [])];
}

/** Input ids look like "syslog:in_syslog:tcp"; the pack matches the full id, then "type:id", then "id". */
export const keyIdOf = (input: string) => input.split(':').slice(0, 2).join(':');

export const keyFor = (keys: Record<string, string>, input: string) => keys[input] ?? keys[keyIdOf(input)] ?? keys[input.split(':')[1] ?? ''] ?? 'auto';

/** Spec 080 D7: Measure keys (5 min) on an existing install. The Listen plan's var PATCH (PULSE_PROBE_UNTIL = now + 5 min,
    PULSE_PROBE_RULES) and commit/deploy on each group, and nothing else: no pack, route, saved search or alert. The last
    step records the window (with the groups) in app KV setup/listen, so the Sender keys table reads it. */
export function measurePlan(groups: string[], o: { nowS?: number; keys?: Record<string, Record<string, string>>; inputs?: string[];
  /** Review fix: rules written in Setup's drawer, by group. With them the window records each group's rules. */
  extra?: Record<string, string[]>;
  /** Spec 089: the record to fill and save, when a re-run's Listen shares one window across plans. */
  window?: ListenWindow } = {}): Step[] {
  const startS = o.nowS ?? Math.floor(Date.now() / 1000);
  const win: ListenWindow = o.window ?? { startS, endS: startS + PROBE_DEFAULT_MIN * 60, groups: [...groups], ...(o.inputs ? { inputs: [...o.inputs] } : {}) };
  const steps: Step[] = [];
  for (const g of groups) {
    const keysOf = async () => o.keys?.[g] ?? await loadKeys(g);
    const probeStep: Step = {
      id: `probe-vars-${g}`, title: `Probe variables on ${g}`, volatile: true,
      detail: `pack variables PULSE_PROBE_UNTIL, PULSE_PROBE_INPUTS and PULSE_PROBE_RULES on ${g}`,
      run: async () => {
        const keys = await keysOf();
        let inputs: string[] = [];
        let until = win.endS;
        if (o.inputs) {
          const cur = await currentProbe(g);
          inputs = probeInputsFor(cur, o.inputs, startS);
          if (cur.untilS > startS) until = Math.max(cur.untilS, win.endS);
        }
        const specs = inputs.length ? inputs.map((i) => keyFor(keys, i)) : Object.values(keys);
        const extra = o.extra?.[g] ?? [];
        const v = probeVars(startS, PROBE_DEFAULT_MIN, [...extra, ...specs], inputs);
        if (o.extra) win.rules = { ...win.rules, [g]: v.PULSE_PROBE_RULES };
        await setPackVar(g, PACK_ID, 'PULSE_PROBE_UNTIL', 'number', String(until), 'Probe every sender key until this time (set by the Pulse app)');
        await setPackVar(g, PACK_ID, 'PULSE_PROBE_INPUTS', 'array', JSON.stringify(v.PULSE_PROBE_INPUTS), 'Sources to probe; empty means every source (set by the Pulse app)');
        await setPackVar(g, PACK_ID, 'PULSE_PROBE_RULES', 'array', JSON.stringify(v.PULSE_PROBE_RULES), 'Sender key rules to probe (set by the Pulse app)');
        win.endS = Math.max(win.endS, until);
        if (o.inputs) win.inputs = inputs;
        return `probing until ${until}`;
      } };
    steps.push(
      probeStep,
      ...commitSteps(g, 'Pulse: measure sender keys for 5 min').map((st) => ({ ...st, id: `${st.id}-${g}`, ...(st.needs ? { needs: st.needs.map((n) => `${n}-${g}`) } : {}) })),
    );
  }
  steps.push({ id: 'listen-window', title: 'Remember the measuring window', detail: `app KV ${LISTEN_KEY}`, run: async () => { await saveListenWindow(win); return `${win.startS} to ${win.endS}`; } });
  return steps;
}

/** Spec 089 AC2: the Setup guide's Listen in a re-run. A ticked deployed group gets measurePlan's probe steps only
 *  (probe-vars, commit, deploy: no pack, destination or route); a ticked new group gets setupListenPlan's steps. The
 *  `dataset` step once, only with a new group; one listen-window step last, saving the shared `win` with every
 *  group's rules (drawer rules first). A group not in `targets` gets no step. */
export function rerunListenPlan(targets: { group: string; inputs: string[] }[], deployed: readonly string[], s: AppSettings,
  win: ListenWindow, o: { keys?: Record<string, Record<string, string>>; extra?: Record<string, string[]> } = {}): Step[] {
  const plans = targets.map((t) => deployed.includes(t.group)
    ? measurePlan([t.group], { nowS: win.startS, keys: o.keys, extra: o.extra ?? {}, window: win })
    : setupListenPlan([t], s, win, o));
  const shared = (id: string) => plans.flatMap((p) => p.filter((st) => st.id === id));
  const datasetStep = shared('dataset')[0];
  const windowStep = shared('listen-window').pop();
  const body = plans.flatMap((p) => p.filter((st) => st.id !== 'dataset' && st.id !== 'listen-window'));
  return [...(datasetStep ? [datasetStep] : []), ...body, ...(windowStep ? [windowStep] : [])];
}

/** Spec 080: listen 10 min more. A pack-var PATCH of PULSE_PROBE_UNTIL, then commit/deploy. Only while the window is
 *  open: once it has ended, its end + 10 min may already be past and the probe would stay off, so the step fails
 *  before writing anything and the user starts a new window instead. `nowS` is for tests (default: the clock). */
export function extendPlan(groups: string[], o: { window?: ListenWindow; nowS?: number; extra?: Record<string, string[]>;
  /** Called with the record the last step saved in KV setup/listen (new end and every group's rules). */
  onWindow?: (w: ListenWindow) => void } = {}): Step[] {
  let win: ListenWindow | null = o.window ?? null;
  const rulesOf: Record<string, string[]> = {};
  // Worked out once, on the first write, so every group and the KV record get the same end (a slow deploy that runs
  // past the old end does not fail the last step after the variable was already set).
  let until: number | undefined;
  const next = () => {
    if (until !== undefined) return until;
    if (!win) throw new Error('No listen window is recorded');
    const now = o.nowS ?? Math.floor(Date.now() / 1000);
    if (now >= win.endS) throw new Error(`The listen window ended at ${new Date(win.endS * 1000).toISOString().slice(11, 16)} UTC; start listening again`);
    return (until = extendedEndS(win));
  };
  const steps: Step[] = [];
  for (const g of groups) {
    steps.push({ ...probeVarsSteps(g, next), run: async () => {
      win = win ?? await loadListenWindow();
      const u = next();
      const r = probeRulesFor(await loadKeys(g), o.extra?.[g] ?? []);
      await setPackVar(g, PACK_ID, 'PULSE_PROBE_UNTIL', 'number', String(u), 'Probe every sender key until this time (set by the Pulse app)');
      await setPackVar(g, PACK_ID, 'PULSE_PROBE_RULES', 'array', JSON.stringify(r), 'Sender key rules to probe (set by the Pulse app)');
      rulesOf[g] = r;
      return `probing until ${u}`;
    } });
    steps.push(...commitSteps(g, 'Pulse: listen 10 min more').map((st) => ({ ...st, id: `${st.id}-${g}`, ...(st.needs ? { needs: st.needs.map((n) => `${n}-${g}`) } : {}) })));
  }
  steps.push({ id: 'listen-window', title: 'Remember the listen window', detail: `app KV ${LISTEN_KEY}`, run: async () => {
    win = win ?? await loadListenWindow();
    const endS = next();
    const base = (await currentWindow(win)) ?? win!;
    const w = { ...base, endS, rules: { ...base.rules, ...rulesOf } };
    await saveListenWindow(w); o.onWindow?.(w); return `until ${w.endS}`; } });
  return steps;
}

/** Probe with extra rules while the window is open: writes PULSE_PROBE_RULES, commits, deploys, records the rules. */
export function probeRulePlan(group: string, extra: string[], o: { window?: ListenWindow; nowS?: number;
  /** The clock read when the first step runs (the drawer passes the real one): the plan waits for a confirmation, and a
   *  window that ended meanwhile can't measure anything. Without it there is no run-time check. */
  clock?: () => number;
  /** Called with the record the last step saved in KV setup/listen (this group's new rules, the others kept). */
  onWindow?: (w: ListenWindow) => void } = {}): Step[] {
  const now = o.nowS ?? Math.floor(Date.now() / 1000);
  if (o.window && now >= o.window.endS) return [];
  let rules: string[] = [];
  return [
    { id: `probe-vars-${group}`, title: `Probe rules on ${group}`, volatile: true, detail: `pack variable PULSE_PROBE_RULES on ${group}`,
      run: async () => {
        // Review fix: the user confirms the plan later; a window that ended meanwhile can't measure anything.
        const cur = o.clock ? await currentWindow(o.window ?? null) : null;
        if (cur && o.clock && o.clock() >= cur.endS) throw new Error('The listen window has ended. Listen again to measure this rule.');
        rules = probeRulesFor(await loadKeys(group), extra);
        await setPackVar(group, PACK_ID, 'PULSE_PROBE_RULES', 'array', JSON.stringify(rules), 'Sender key rules to probe (set by the Pulse app)');
        return `${rules.length} rules`;
      } },
    ...commitSteps(group, 'Pulse: probe more sender key rules').map((st) => ({ ...st, id: `${st.id}-${group}`, ...(st.needs ? { needs: st.needs.map((n) => `${n}-${group}`) } : {}) })),
    { id: 'listen-window', title: 'Remember the probe rules', detail: `app KV ${LISTEN_KEY}`, run: async () => {
      const w = await currentWindow(o.window ?? null);
      if (!w) throw new Error('No listen window is recorded');
      const saved = { ...w, rules: { ...w.rules, [group]: rules } };
      await saveListenWindow(saved);
      o.onWindow?.(saved);
      return `${rules.length} rules`;
    } },
  ];
}

/** The saved keys with the chosen ones applied over them (by source input), and the inputs whose rule changed.
 *  Pure. `chosen` holds only what the Sender keys step chose; every other saved rule is kept as it is. */
export function mergeChosenKeys(stored: Record<string, string>, chosen: Record<string, string>): { keys: Record<string, string>; changed: { input: string; spec: string; prev: string }[] } {
  let keys = { ...stored };
  const changed: { input: string; spec: string; prev: string }[] = [];
  for (const [input, spec] of Object.entries(chosen)) {
    const prev = keyFor(keys, input);
    if (prev === (spec || 'auto')) continue;
    keys = nextKeys(keys, input, spec);
    changed.push({ input, spec: spec || 'auto', prev });
  }
  return { keys, changed };
}

/** `final` (spec 080, D6 step 5 of the first-run guide only): the Deploy plan also writes PULSE_KEYS and sets
 *  PULSE_PROBE_UNTIL = 0. `final.keys` are the keys chosen in the Sender keys step; at run time they are merged over
 *  keys/<group> read with loadKeys, so a failed read stops the step instead of writing {} over the saved keys. Each
 *  changed rule is then remembered (spec 076, saveKeyChange), so the counts split at the change. */
export function deployPlan(group: string, inputs: string[], s: AppSettings, final?: { keys: Record<string, string> }): Step[] {
  const changes: { input: string; spec: string; prev: string }[] = [];
  const n = final ? Object.keys(final.keys).length : 0;
  const finalSteps: Step[] = final ? [{ id: 'keys-final', title: 'Sender keys, probe off', volatile: true, needs: ['pack'],
    detail: `pack variables PULSE_KEYS (${n} chosen source rule${n === 1 ? '' : 's'}, over the saved keys) and PULSE_PROBE_UNTIL = 0 on ${group}`,
    run: async () => {
      const stored = await loadKeys(group); // a failed read throws: it is not "no keys"
      const m = mergeChosenKeys(stored, final.keys);
      changes.splice(0, changes.length, ...m.changed);
      await setPackVar(group, PACK_ID, 'PULSE_KEYS', 'object', JSON.stringify(m.keys), 'Sender key per source (set by the Pulse app)');
      await kvPut(`keys/${group}`, m.keys);
      await setPackVar(group, PACK_ID, 'PULSE_PROBE_UNTIL', 'number', '0', 'Probe every sender key until this time (set by the Pulse app)');
      await setPackVar(group, PACK_ID, 'PULSE_PROBE_INPUTS', 'array', '[]', 'Sources to probe; empty means every source (set by the Pulse app)');
      return `keys written (${m.changed.length} changed), probe off`; } }] : [];
  const rememberSteps: Step[] = final ? [{ id: 'keys-remember', title: 'Remember when the keys changed', needs: ['keys-final', 'deploy'],
    detail: `keychanges/${group}: when each chosen key changed, so the page can say when the count updates`,
    run: async () => {
      const atS = Math.floor(Date.now() / 1000);
      try { for (const c of changes) await saveKeyChange(group, { ...c, atS }, atS); } catch { throw new Error('The keys are applied; Pulse could not record when.'); }
      return changes.length ? `recorded ${changes.length} at ${atS}` : 'no key changed'; } },
    // Spec 082 D7 (first install): the chosen sources become known; their senders are seeded at the first state load.
    { id: 'sources-known', title: 'Remember the chosen sources', needs: ['keys-final', 'deploy'],
      detail: `app KV known sources of ${group}: the sources this Deploy watches, so only later ones show as new`,
      run: async () => {
        // Every source (no inputs): the group's watched configured sources too, best effort (a failed listing
        // leaves them to show as new, which the user can acknowledge).
        const all = inputs.length ? [] : await import('./configSources')
          .then((c) => c.loadConfigured([group])).then((l) => l.filter((x) => x.watched).map((x) => x.input), () => [] as string[]);
        const n = await markDeployedKnown(group, chosenSources([...inputs, ...all], final.keys));
        return n ? `${n} source${n === 1 ? '' : 's'} known` : 'no chosen source'; } }] : [];
  return [
    { id: 'pack', title: `Install / upgrade pack ${PACK_ID} ${PACK_VERSION}`, detail: `group ${group}, sets PULSE_WORKER_GROUP='${group}', keeps the sender keys you chose`, run: () => uploadPack(group) },
    hbPeriodStep(group, s, 'hb-period', ['pack']),
    ...finalSteps,
    { id: 'dataset', title: `Lake dataset ${s.dataset}`, detail: 'Parquet + Search v2, 30 days — created only if missing (an existing dataset keeps its format)', run: () => ensureDataset(s.dataset) },
    { id: 'dataset5m', title: `Lake dataset ${rollupDatasetNames(s).join(' and ')}`, detail: `${normalizeLoad(s.searchLoad) === 'daily' ? 'the 5-minute rollup dataset (Once a day runs no rollup of its own)' : 'the rollup datasets (5-minute, and this refresh period\'s)'}, same format as the raw dataset — created only if missing`, run: () => ensureRollupDataset(s) },
    seenStep(s),
    { id: 'dest', title: `Destination ${s.destination}`, detail: `cribl_lake → ${s.dataset}, 60 s file roll`, run: () => ensureDestination(group, s) },
    ...routeSteps(group, inputs, s, `Pulse: deploy to ${sourcesLabel(inputs)}`),
    ...rememberSteps,
  ];
}

/** Spec 016: the sources changed and nothing else did — only the route filter is rewritten (then commit, deploy, record).
 *  The pack, dataset and destination are already there and are not touched. Spec 083 D6: `hbPeriod` (periodChanged)
 *  first writes PULSE_HB_PERIOD_S (step `hb-period`), so a deployed group follows a new refresh period or accuracy. */
export function routePlan(group: string, inputs: string[], s: AppSettings, o: { hbPeriod?: boolean } = {}): Step[] {
  const steps = routeSteps(group, inputs, s, o.hbPeriod ? `Pulse: heartbeat period, watch ${sourcesLabel(inputs)}` : `Pulse: watch ${sourcesLabel(inputs)}`);
  if (!o.hbPeriod) return steps;
  // The commit carries the variable: it waits for it (a failed write is not committed and recorded as done).
  return [hbPeriodStep(group, s, 'hb-period'), ...steps.map((st) => (st.id === 'commit' ? { ...st, needs: ['hb-period', 'route'] } : st))];
}

/** Spec 016: a re-deploy only needs the route when the group already runs this pack version and the previous
 *  deployment wrote to the same dataset through the same destination. An older record without dataset/destination
 *  counts as the current settings (it was made before they were recorded, with the settings Pulse still uses). */
export function routeOnly(prev: Deployment | null | undefined, installed: string | undefined, s: AppSettings, dataset: string, destination: string) {
  if (!prev || installed !== PACK_VERSION || prev.pack !== PACK_VERSION) return false;
  return (prev.dataset ?? s.dataset) === dataset && (prev.destination ?? s.destination) === destination;
}

/** The sources a plan adds and removes, compared with the previous deployment. An empty list means every source. */
export function sourceDelta(prev: string[] | undefined, next: string[]) {
  const was = new Set(prev ?? []), now = new Set(next);
  return { added: next.filter((x) => !was.has(x)), removed: [...was].filter((x) => !now.has(x)), same: !!prev && was.size === now.size && next.every((x) => was.has(x)) };
}

/* ---------- asset keys per source (spec 003): app KV keys/<group> is the master copy, the pack var follows ---------- */
/** Same unwrap as `kvParse` in api.ts. Kept here so a failed key read can throw without a new api export (test fakes of `./api`). */
function parseStoredKeys(text: string): unknown {
  let v: unknown = text;
  for (let i = 0; i < 3 && typeof v === 'string'; i++) { try { v = JSON.parse(v as string); } catch { break; } }
  const obj = v as { items?: { value?: unknown }[] };
  if (obj && Array.isArray(obj.items)) v = obj.items[0]?.value;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { /* raw */ } }
  return v;
}

/** Saved sender keys for one group. A missing key is {}. A failed read throws — it is not "no keys" (`keyFor` would call that `auto`). */
export async function loadKeys(group: string): Promise<Record<string, string>> {
  const key = `keys/${group}`;
  const path = `/kvstore/${key}`;
  let res: Response;
  try {
    res = await fetch(`${apiBase()}${path}`);
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    recordApiError('GET', path, 0, `KV GET kvstore/${key} failed: ${reason.slice(0, 300)}`);
    throw e;
  }
  if (res.status === 404) return {};
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    recordApiError('GET', path, res.status, `KV GET kvstore/${key} failed (${res.status}): ${text.slice(0, 300)}`);
    throw new Error(`Saved sender keys for ${group} did not load (${res.status})`);
  }
  const parsed = parseStoredKeys(await res.text());
  if (parsed == null) return {};
  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    recordApiError('GET', path, res.status, `KV GET kvstore/${key} failed: saved keys were not a map`);
    throw new Error(`Saved sender keys for ${group} did not load`);
  }
  return parsed as Record<string, string>;
}

export function nextKeys(current: Record<string, string>, input: string, spec: string) {
  const next = { ...current };
  delete next[input];
  if (!spec || spec === 'auto') delete next[keyIdOf(input)]; else next[keyIdOf(input)] = spec;
  return next;
}
export function keyPlan(group: string, input: string, spec: string, current: Record<string, string>): Step[] {
  // The count on the step is only a preview. Apply does not write `current`: the Advisor can open
  // (a Check verdict, or this page while keys are still loading) with current = {}, and writing that
  // would replace PULSE_KEYS for the whole group with the one new rule.
  const preview = nextKeys(current, input, spec);
  const n = Object.keys(preview).length;
  const prevRule = { v: 'auto' };
  return [
    { id: 'keys', title: `Sender key for ${keyIdOf(input)}: ${spec || 'auto'}`, volatile: true, detail: `pack variable PULSE_KEYS on ${group} (${n} source rule${n === 1 ? '' : 's'})`,
      run: async () => {
        const stored = await loadKeys(group);
        prevRule.v = keyFor(stored, input);
        const merged = nextKeys(stored, input, spec);
        await setPackVar(group, PACK_ID, 'PULSE_KEYS', 'object', JSON.stringify(merged), 'Sender key per source (set by the Pulse app)');
        await kvPut(`keys/${group}`, merged);
        return 'variable set';
      } },
    ...commitSteps(group, `Pulse: sender key for ${keyIdOf(input)} = ${spec || 'auto'}`),
    rememberStep(group, input, spec, prevRule),
  ];
}
function rememberStep(group: string, input: string, spec: string, prev: { v: string }): Step {
  const step: Step = { id: 'remember', title: 'Remember when the key changed', detail: `keychanges/${group}: when ${keyIdOf(input)} changed, so the page can say when the count updates`,
    needs: ['deploy'],
    run: async () => {
      const atS = Math.floor(Date.now() / 1000);
      try { await saveKeyChange(group, { input, spec, prev: prev.v, atS }, atS); } catch { throw new Error('The key is applied; Pulse could not record when.'); }
      step.atS = atS;
      return `recorded at ${atS}`;
    } };
  return step;
}

/* ---------- overrides (KV is the master copy, lookup pulse_overrides.csv is what KQL reads) ---------- */
export type Override = { input: string; asset: string; action: 'mute' | 'threshold' | 'ack' | 'retire'; max_gap_s: number; until?: string; ack_seen?: number; note?: string };
export const loadOverrides = () => kvGet<Override[]>('overrides', []);

/** The header and rows of pulse_overrides.csv for these overrides at `now` (ms). Pure (spec 043 §3 compares it). */
export function overridesTable(list: Override[], now = Date.now()): { header: string[]; rows: unknown[][] } {
  const live = (Array.isArray(list) ? list : []).filter((o) => !o.until || Date.parse(o.until) > now);
  // until_s is checked by the KQL too, so an override expires on time even if nobody republishes the lookup.
  const header = ['input', 'asset', 'action', 'max_gap_s', 'until_s', 'ack_seen', 'note'];
  const rows: unknown[][] = [['__example__', '__example__', 'none', 0, 0, 0, 'template'],
    ...live.map((o) => [o.input, o.asset, o.action, o.max_gap_s, o.until ? Math.floor(Date.parse(o.until) / 1000) : 0, o.ack_seen ?? 0, o.note])];
  return { header, rows };
}

export async function publishOverrides(list: Override[]) {
  const { header, rows } = overridesTable(list);
  await publishLookup('pulse_overrides.csv', header, rows, 'Pulse overrides (managed by the Pulse app)');
  return lookupCsv(header, rows); // the CSV text that was uploaded (spec 043 manifest)
}

export async function setOverride(o: Override | { input: string; asset: string; remove: true }) {
  let list = (await loadOverrides()).filter((x) => !(x.input === o.input && x.asset === o.asset));
  if (!('remove' in o)) list.push(o);
  list = pruneOverrides(list, Math.floor(Date.now() / 1000));
  await kvPut('overrides', list);
  await publishOverrides(list);
  return list;
}

/** Batch form of setOverride: one read, one kvPut, one publish. Same input+asset is replaced. */
export async function setOverrides(batch: Override[]) {
  const list = await loadOverrides();
  let merged = list.filter((x) => !batch.some((o) => o.input === x.input && o.asset === x.asset));
  const seen = new Set<string>();
  for (let i = batch.length - 1; i >= 0; i--) {
    const k = `${batch[i].input}\u0000${batch[i].asset}`;
    if (!seen.has(k)) { seen.add(k); merged.push(batch[i]); }
  }
  merged = pruneOverrides(merged, Math.floor(Date.now() / 1000));
  await kvPut('overrides', merged);
  await publishOverrides(merged);
  return merged;
}

/** Acknowledge (spec 005): silences the current incident only. It lapses when the asset sends again, or after `hours`. */
export const ackOverride = (e: { input: string; asset: string; last_seen: number }, hours = 24, note?: string): Override =>
  ({ input: e.input, asset: e.asset, action: 'ack', max_gap_s: 0, ack_seen: e.last_seen, until: new Date(Date.now() + hours * 36e5).toISOString(), note });

/* ---------- Search assets: lookups, saved searches + notifications ---------- */
export type SavedStatus = { id: string; desc: string; enabled: boolean; cron: string; exists: boolean; extra?: boolean };
type Saved = { id: string; schedule?: { enabled?: boolean; cronSchedule?: string } };

/** The app proxy gives up on a Cribl call after 30 s and rejects the fetch with "Request timeout"; a 504/408 says the
 *  same. Search can still finish the write after that: saving pulse_state takes ~27–34 s on a real org (about 5 s
 *  per lookup it checks, six lookups), so the step re-reads instead of failing. */
export function isProxyTimeout(e: unknown): boolean {
  if (e instanceof ApiError) return e.status === 504 || e.status === 408;
  return /time(d)?\s*out/i.test(e instanceof Error ? e.message : String(e));
}

/** The installed saved search carries what this write sent: query, window and schedule. Search's own fields
 *  (status, created, …) are ignored. */
export function savedLanded(cur: Record<string, unknown> | undefined, body: Record<string, unknown>): boolean {
  if (!cur) return false;
  const sc = (cur.schedule ?? {}) as Record<string, unknown>, sb = (body.schedule ?? {}) as Record<string, unknown>;
  return cur.query === body.query && cur.earliest === body.earliest && cur.latest === body.latest
    && sc.cronSchedule === sb.cronSchedule && (sc.enabled !== false) === (sb.enabled !== false);
}

/** Re-read delays after a proxy timeout: ~80 s in all, on top of the 30 s the write already waited. */
export const LANDED_POLL_MS = [2_000, 5_000, 10_000, 15_000, 20_000, 30_000];

export const listSaved = async (): Promise<(Saved & Record<string, unknown>)[]> => items<Saved & Record<string, unknown>>(await api(`${SEARCH}/search/saved`));

/** POST/PATCH one saved search. On a proxy timeout, re-reads until Search shows the body sent (true: it landed
 *  late) and rethrows the timeout when it never does. False: answered in time. */
export async function writeSaved(path: string, method: 'POST' | 'PATCH', body: Record<string, unknown> & { id: string }): Promise<boolean> {
  try {
    await api(path, { method, json: body });
    return false;
  } catch (e) {
    if (!isProxyTimeout(e)) throw e;
    for (const ms of [0, ...LANDED_POLL_MS]) {
      if (ms) await new Promise((r) => setTimeout(r, ms));
      const cur = await listSaved().then((xs) => xs.find((x) => x.id === body.id), () => undefined);
      if (savedLanded(cur, body)) return true;
    }
    throw e;
  }
}

/** Every saved search on the Search group (one GET), full bodies. */

/** The body alertsPlan writes for a saved-search definition (spec 043: the same body is hashed into the manifest). */
export function savedBodyFor(s: AppSettings, d: { id: string; desc: string; query: string; cron: string; earliest?: string; latest?: string; keepLastN?: number }, enabled = true) {
  const tz = cadenceOf(normalizeLoad(s.searchLoad), s.rollCall).tz;
  return {
    id: d.id, name: d.id, description: d.desc, isPrivate: false, query: d.query, earliest: d.earliest ?? s.learning.LOOKBACK,
    latest: d.latest ?? 'now', sampleRate: 1, schedule: { enabled, cronSchedule: d.cron, tz, keepLastN: d.keepLastN ?? 2, emptyNotifications: {}, emptyAdvanced: {} } };
}

export async function savedStatus(s: AppSettings): Promise<SavedStatus[]> {
  return savedStatusOf(s, await listSaved());
}

/** savedStatus over a saved-search list already read (listSaved). */
export function savedStatusOf(s: AppSettings, all: Saved[]): SavedStatus[] {
  const row = (d: { id: string; desc: string; cron: string }, extra?: boolean): SavedStatus => { const x = all.find((a) => a.id === d.id);
    return { id: d.id, desc: d.desc, exists: !!x, enabled: !!x?.schedule?.enabled, cron: x?.schedule?.cronSchedule ?? d.cron, ...(extra ? { extra: true } : {}) }; };
  const main = savedSearches(s);
  // Every other Pulse search a load can install, so installedLoad sees the load actually in the org (spec 038).
  const other = savedSearches({ ...s, searchLoad: normalizeLoad(s.searchLoad) === 'daily' ? 'standard' : 'daily' });
  // A search this load turns off (enabled: false) is an extra row too: whatever is installed there came from another load.
  return [...main.map((d) => row(d, d.enabled === false)), ...other.filter((d) => !main.some((m) => m.id === d.id)).map((d) => row(d, true))];
}

/** The lookups every Pulse search joins on. Search rejects a query (500 "Unknown lookup table name") until they exist. */
/** `record` (spec 043): called with each lookup's id and the exact CSV text uploaded, once the upload succeeded. */
export function lookupSteps(record?: (kind: ObjKind, id: string, body: unknown) => void): Step[] {
  const rec = (id: string, csv: string) => record?.('lookup', id, csv);
  return [
    { id: 'lookup', title: 'Lookup pulse_overrides.csv', detail: 'mutes, thresholds and acknowledgements from app KV',
      run: async () => { const list = await loadOverrides(); rec('pulse_overrides.csv', await publishOverrides(list)); return `published ${list.length} override(s)`; } },
    { id: 'assets', title: 'Lookup pulse_assets.csv', detail: 'owners, criticality and HA clusters (Senders and Policies pages)',
      run: async () => { const [inv, cl, rules] = await Promise.all([loadInventory(), loadClusters(), loadRules()]); rec('pulse_assets.csv', await publishInventory(inv, cl, rules)); return `published ${Object.keys(inv).length} sender(s)`; } },
    { id: 'names', title: 'Lookup pulse_names.csv', detail: 'sender display names (Senders page)',
      run: async () => { const inv = await loadInventory(); rec('pulse_names.csv', await publishNames(inv)); return 'published pulse_names.csv'; } },
    { id: 'maint', title: 'Lookup pulse_maintenance.csv', detail: 'maintenance windows (Policies page)',
      run: async () => { const w = await loadWindows(); rec('pulse_maintenance.csv', await publishWindows(w)); return `published ${w.length} window(s)`; } },
  ];
}

/** App KV `deployments/search` (spec 043 D1): what the last Search deploy wrote, with a hash per object. */
export type SearchDeployment = { app: string; at: string; load: string; rollCall: AppSettings['rollCall'] | null; dataset: string;
  rollupMode: 'rollup' | 'raw'; settings: AppSettings; objects: ManifestObject[];
  /** The deploy's schedules switch (Setup's `schedulesOn`, alertsPlan's `enabled`): the saved searches' schedule.enabled.
   *  Optional: records written before it was added lack it (desiredSaved infers it from the hashes then). */
  enabled?: boolean;
  /** Spec 062 D4: the run that wrote this record had a failed step. `failedAt` is the first failed step's id,
   *  `failedMsg` its error; `prevApp` is the version of the last complete deploy (the upgrade banner starts there). */
  partial?: true; failedAt?: string; failedMsg?: string; prevApp?: string;
  /** Spec 083 D13: epoch s when the current load/accuracy periods were deployed. */
  periodSince?: number };
export const SEARCH_MANIFEST_KEY = 'deployments/search';
/** Spec 083 D13: when the current periods took effect; kept for 26 h (93,600 s) after a change, then unset. */
export function periodSinceFor(prev: Pick<SearchDeployment, 'load' | 'periodSince'> & { settings?: { accuracy?: Record<string, number> } } | null,
  s: { searchLoad: string; accuracy?: Record<string, number> }, nowS: number): number | undefined {
  if (!prev) return undefined;
  const same = (a?: Record<string, number>, b?: Record<string, number>) => {
    const x = Object.entries(a ?? {}).sort(), y = Object.entries(b ?? {}).sort();
    return x.length === y.length && x.every(([k, v], i) => k === y[i][0] && v === y[i][1]);
  };
  if (prev.load !== s.searchLoad || !same(prev.settings?.accuracy, s.accuracy)) return nowS;
  return typeof prev.periodSince === 'number' && nowS - prev.periodSince < 93600 ? prev.periodSince : undefined;
}
/** Spec 083 D13 (review R3): `s` with the periodSince a deploy that replaces record `prev` saves (periodSinceFor at
 *  `nowS`): set on a switch, kept 26 h, else removed. A `prev` that is not a record (none, pre-043) is a first install. */
export function deploySince<S extends { searchLoad?: string; accuracy?: Record<string, number>; periodSince?: number }>(prev: unknown, s: S, nowS: number): S {
  const rec = prev && typeof prev === 'object' && Array.isArray((prev as { objects?: unknown }).objects) && typeof (prev as { load?: unknown }).load === 'string'
    ? prev as SearchDeployment : null;
  const ps = periodSinceFor(rec, { searchLoad: normalizeLoad(s.searchLoad), accuracy: s.accuracy }, Math.floor(nowS));
  const { periodSince: _drop, ...rest } = s;
  return (ps === undefined ? rest : { ...rest, periodSince: ps }) as S;
}
/** Spec 083 D13 (review R3): the deploy that recorded `ps` copies it into the app settings (settings/app), which the
 *  restart banner reads; only when it differs, so a deploy without a switch writes nothing more. Never throws: the
 *  record is already written, and the next deploy settles it again. Returns a note for the step's result. */
export async function syncSettingsSince(ps: number | undefined): Promise<string> {
  try {
    const cur = await loadSettings();
    if (cur.periodSince === ps) return '';
    const { periodSince: _drop, ...rest } = cur;
    await saveSettings(ps === undefined ? rest as AppSettings : { ...rest, periodSince: ps });
    return ps === undefined ? '; the restart is over: periodSince cleared' : '; the count restarts now (periodSince saved)';
  } catch (e) {
    return `; periodSince not copied to the settings (${e instanceof Error ? e.message : String(e)})`;
  }
}
/** The `deployments/search` record, or null when there is none (installed before 043, or never deployed). */
export async function loadSearchManifest(): Promise<SearchDeployment | null> {
  const r = await kvGet<SearchDeployment | null>(SEARCH_MANIFEST_KEY, null);
  return r && typeof r === 'object' && Array.isArray((r as { objects?: unknown }).objects) ? r : null;
}

/** What the Alerts plan knows about the rollup: the saved search and the dataset's oldest/newest bucket (epoch s). */
export type RollupContext = { saved?: { query?: string; schedule?: { enabled?: boolean } }; newestBucket?: number; oldestBucket?: number; nowS: number;
  /** ids of the saved searches that exist; when known, a search the load turns off and that is absent gets no step */ existing?: string[];
  /** Spec 062 D5: the check's search failed or timed out (its error). Nothing is known about the rollup then. */
  failed?: string;
  /** The mode the last Search deploy recorded (deployments/search rollupMode), when there is a record. */
  recordedMode?: 'rollup' | 'raw';
  /** Spec 063: min(bucket) inside LOOKBACK (epoch s), the bucket pulse_state's rollup_ok measures. */
  lookbackOldest?: number };

/** Spec 062 D5: a check that failed while a mode is recorded keeps that mode (no verdict, no prime). Only an explicit
 *  verdict (missing, off, wrong dataset, behind) moves the searches to raw. Without a record the old reading holds:
 *  a failed read is "nothing there" (a first install, where the rollup dataset may not exist yet). */
export const keptMode = (ctx?: RollupContext): 'rollup' | 'raw' | undefined => (ctx?.failed ? ctx.recordedMode : undefined);

/** Spec 026: the alert searches read the rollup only when the setting is 'auto' and the verdict says use. Without a
 *  context nothing is known about the rollup, so they stay on raw. Spec 050: prime once when the rollup has no bucket. */
export function rollupDecision(s: AppSettings, ctx?: RollupContext): { rollup: boolean; backfill: boolean; verdict?: RollupVerdict;
  /** Spec 063: when the rollup is (or would be) a lookback old, and whether it already is (pulse_state's rollup_ok). */
  readyAtS?: number; ready?: boolean;
  /** Spec 063 D1: raw is recorded and the rollup is not ready yet, so the searches stay on raw (alerts keep running). */
  keptRaw?: boolean } {
  if (!ctx || s.rollup !== 'auto') return { rollup: false, backfill: false };
  const kept = keptMode(ctx);
  if (kept) return { rollup: kept === 'rollup', backfill: false };
  const lookbackS = lookbackSeconds(s.learning.LOOKBACK);
  // Spec 033: the lag limit follows the refresh period (Every hour 4800 s), not Standard's 1500 s.
  const verdict = rollupVerdict({ saved: ctx.saved, dataset: s.dataset, newestBucket: ctx.newestBucket, oldestBucket: ctx.oldestBucket, nowS: ctx.nowS, lookbackS,
    maxLagS: rollupMaxLagS(normalizeLoad(s.searchLoad)), load: normalizeLoad(s.searchLoad) });
  const r = rollupReadiness({ verdict, lookbackOldest: ctx.lookbackOldest, historyOldest: ctx.oldestBucket, nowS: ctx.nowS, lookbackS });
  // Spec 083 T8: after a switch at P (settings.periodSince) the count restarts at P, so a current rollup whose oldest
  // bucket is at or before P + one bucket span is ready (as rollup_ok in kql.ts). Without periodSince nothing changes.
  const p = typeof s.periodSince === 'number' && Number.isFinite(s.periodSince) ? s.periodSince : undefined;
  const oldest = ctx.lookbackOldest ?? ctx.oldestBucket;
  const sinceReady = p !== undefined && verdict.use && oldest !== undefined && oldest <= p + rollupSpanOf(normalizeLoad(s.searchLoad));
  const { ready, readyAtS } = sinceReady ? { ready: true, readyAtS: Math.min(r.readyAtS ?? ctx.nowS, ctx.nowS) } : r;
  // Spec 063 D1: never trade working raw alerts for a warming rollup. A raw record and a rollup that is current but
  // not yet a lookback old (or still empty) keep raw; the switch waits for a deploy once it is ready (the nudge).
  // Spec 066: a first install too (no record): Auto starts on raw and is offered the switch once the rollup is ready,
  // so a not-ready rollup is never published and alerts never pause for the warm-up (043 §6's day-one rule is gone).
  const keptRaw = !ready && (verdict.use || verdict.reason === 'empty');
  return { rollup: verdict.use && !keptRaw, verdict, readyAtS, ready, ...(keptRaw ? { keptRaw } : {}), backfill: ctx.oldestBucket === undefined };
}

/** Spec 062 D5: the rollup check's search gets 180 s (60 s and 120 s timed out on a busy Search). */
export const ROLLUP_CHECK_TIMEOUT_MS = 180_000;

/** The rollup mode deployments/search records, or undefined (no record, or one without a mode). */
export async function recordedRollupMode(): Promise<'rollup' | 'raw' | undefined> {
  const r = await kvGet<Partial<SearchDeployment> | null>(SEARCH_MANIFEST_KEY, null);
  const m = r && typeof r === 'object' ? r.rollupMode : undefined;
  return m === 'rollup' || m === 'raw' ? m : undefined;
}

/** Reads the rollup's state for the Alerts plan. A failed or timed-out search is reported in `failed`, with the
 *  recorded mode (spec 062 D5); rollupDecision keeps that mode. Without a record it reads as "nothing there". */
export async function loadRollupContext(s: AppSettings): Promise<RollupContext> {
  const nowS = Math.floor(Date.now() / 1000);
  let existing: string[] | undefined;
  const list = await api<{ items?: Saved[] }>(`${SEARCH}/search/saved`).then((r) => { existing = items<Saved & { id: string }>(r).map((x) => x.id); return r; }, () => ({}));
  const saved = items<Saved & { query?: string }>(list).find((x) => x.id === 'pulse_rollup');
  let oldestBucket: number | undefined, newestBucket: number | undefined, lookbackOldest: number | undefined, failed: string | undefined;
  const lookbackS = lookbackSeconds(s.learning.LOOKBACK);
  try {
    // Spec 063: also min(bucket) inside LOOKBACK (extend-then-min, as fetchRollupCheck), the bucket rollup_ok measures.
    const [r] = await runSearch(`dataset="${rollupDatasetOf(s.dataset, normalizeLoad(s.searchLoad))}"
| extend lookback_bucket = iff(_time >= now() - ${lookbackS}, _time, null)
| summarize oldest=min(_time), newest=max(_time), lookback_oldest=min(lookback_bucket)`,
      // Spec 050: as far back as the app's rollup check, not just the lookback. A rollup that stalled more than a
      // lookback ago must read as `behind` (stay on raw, no prime), not as an empty rollup to prime and wait on.
      // eslint-disable-next-line no-use-before-define
      rollupCheckEarliest(s), 'now', ROLLUP_CHECK_TIMEOUT_MS, 1);
    const n = (v: unknown) => { const x = Number(v); return v === null || v === undefined || !Number.isFinite(x) ? undefined : x > 1e11 ? x / 1000 : x; };
    oldestBucket = n(r?.oldest); newestBucket = n(r?.newest); lookbackOldest = n(r?.lookback_oldest);
  } catch (e) { failed = (e instanceof Error ? e.message : String(e)).slice(0, 300) || 'the search failed'; }
  // Spec 063 D1: the recorded mode is read on success too: a raw record keeps raw over a rollup that is not ready.
  const recordedMode = await recordedRollupMode().catch(() => undefined);
  const mode = recordedMode ? { recordedMode } : {};
  if (failed === undefined) return { saved, oldestBucket, newestBucket, nowS, existing, ...mode, ...(lookbackOldest !== undefined ? { lookbackOldest } : {}) };
  return { saved, oldestBucket, newestBucket, nowS, existing, failed, ...mode };
}

/** Spec 026 rollup check: one cheap job (newest/oldest bucket) and the saved-search list. A failed read comes back
 *  with `failed` set (spec 062 D5: the caller keeps its last verdict rather than reading an empty rollup). It reaches back as far as any history read does (the gap ledger
 *  of the longest range: two MAX_SPAN_S periods plus MAX_GAP, and an hour of slack), so `oldest` tells the history
 *  reads whether the rollup covers them. `lookback_oldest` is min(bucket) inside LOOKBACK — the same bucket
 *  pulse_state's `rollup_ok` measures (that search's earliest is LOOKBACK). The history min can be days older, and
 *  after a hole it must not be used as the Learning time. */
export const rollupCheckEarliest = (s: AppSettings) => `-${2 * MAX_SPAN_S + s.learning.MAX_GAP + 3600}s`;

export async function fetchRollupCheck(s: AppSettings): Promise<{ rows: Row[]; saved?: Saved & { query?: string }; failed?: string }> {
  const lookbackS = lookbackSeconds(s.learning.LOOKBACK);
  // extend-then-min, same as the pack's lag columns: min() ignores nulls, so an empty lookback yields null rather than the older history bucket.
  const q = `dataset="${rollupDatasetOf(s.dataset, normalizeLoad(s.searchLoad))}"
| extend lookback_bucket = iff(bucket >= now() - ${lookbackS}, bucket, null)
| summarize newest=max(bucket), oldest=min(bucket), lookback_oldest=min(lookback_bucket)`;
  // Spec 062 D5: 180 s, and a failed or timed-out search says so (`failed`) instead of reading as an empty rollup.
  let failed: string | undefined;
  const [rows, list] = await Promise.all([
    runSearch(q, rollupCheckEarliest(s), 'now', ROLLUP_CHECK_TIMEOUT_MS, 1).catch((e: unknown): Row[] => { failed = e instanceof Error ? e.message : String(e); return []; }),
    api<{ items?: Saved[] }>(`${SEARCH}/search/saved`).catch(() => ({})),
  ]);
  return { rows, saved: items<Saved & { id?: string; query?: string }>(list).find((x) => x.id === 'pulse_rollup'), ...(failed !== undefined ? { failed } : {}) };
}

/** The default targets, in spec 035 ID order: system_email first when recipients are set, then the chosen ones; no
 *  duplicates. Each one gets its own notification (one target per body), never one body for all of them. */
export const notifyTargets = (s: AppSettings): string[] => defaultTargetOrder(s.notify.targets, s.notify.email);

const NOTES = `${SEARCH}/notifications`; // reads (GET) elsewhere use this; every write goes through writeNotification

/**
 * The only code that sends write requests to the notifications collection (spec 035). An enabled body needs exactly one target and exactly
 * one config entry whose id is that target (oneTargetProblem, routes.ts); the check runs before any request. A disabled body may keep its
 * old targets. Creates (POST) or updates (PATCH) by id; stale ones are disabled this way, never deleted.
 */
export async function writeNotification(n: NotificationBody, known?: Set<string>): Promise<void> {
  const problem = oneTargetProblem(n);
  if (problem) throw new Error(problem);
  const exists = known ? known.has(n.id) : items<{ id: string }>(await api(NOTES)).some((x) => x.id === n.id);
  await api(`${NOTES}${exists ? `/${n.id}` : ''}`, { method: exists ? 'PATCH' : 'POST', json: n });
  known?.add(n.id);
}

/** A stored notification switched off: the whole object goes back with `disabled: true`, minus its `status`. */
export function disabledNotification<T extends { status?: unknown }>(cur: T): Omit<T, 'status'> & { disabled: true } {
  const { status: _status, ...rest } = cur;
  void _status;
  return { ...rest, disabled: true };
}

/** Spec 050: the one-hour rollup prime step's title and what skipping it means. */
export const BACKFILL_TITLE = 'Prime the rollup (last hour, one-off)';
export const BACKFILL_SKIP = 'the rollup fills itself; alerts start once it is 24 h old';

/** Spec 059 D1: how alertsPlan builds the searches a notifying parent's notifications read (routingMode vt_results):
 *  one per route, the default route, their slot copies and native PagerDuty firing copies. Pure, so the drift check
 *  (outdated.ts desiredDerived) builds exactly the bodies the plan writes. */
export function derivedBuilders(s: AppSettings) {
  const load = normalizeLoad(s.searchLoad);
  const routes = s.notify.routes ?? [];
  const evs = defaultEvents(s);
  const vt = routingMode === 'vt_results';
  // Spec 051: routing searches run one chain step after their alert search and read back routeWindowS (freshS on
  // standard, one period + freshS on fast / hourly, so a route run that came before its alert run catches it up next
  // time). keepLastN only moves off 2 where the catch-up reads the search's own past runs.
  // Spec 079 D5: pulse_alert_long_silence runs hourly on every load, so its routing searches take the hourly parent's
  // window (longRouteWindowS) and keepLastN, with the catch-up leftanti: the load's window (23,400 s on sixhourly)
  // re-read up to six earlier parent runs and sent each opened / reminder / back again.
  const isLong = (parentId: string) => searchKind(parentId) === 'long_silence';
  const keepOf = (n: number) => (n === 2 ? {} : { keepLastN: n });
  const routeEarliestOf = (parentId: string) => `-${(isLong(parentId) ? longRouteWindowS(load) : routeWindowS(load)) / 60}m`;
  const routeKeepOf = (parentId: string) => keepOf(isLong(parentId) ? longRouteKeepLastN(load) : routeKeepLastN(load));
  const routeStepM = chainStepS(load) / 60;
  const routeSearch = (parent: { id: string; cron: string }, r: Route) => {
    const kind = searchKind(parent.id);
    return { id: routeSearchId(r.id, kind), desc: `Pulse route ${r.id} (${r.name || r.id}): ${parent.id} rows that match`,
      query: routeSearchQuery(parent.id, r, routes, evs, load), cron: shiftCron(parent.cron, routeStepM), earliest: routeEarliestOf(parent.id), latest: 'now', ...routeKeepOf(parent.id) };
  };
  // vt_results mode with a final route: the default notifications move to pulse_route_default_<kind> (F1, t0.md),
  // which keeps the parent's rows no final route matches. Without one they stay on the parent (resultsCount > 0).
  const defaultSearch = (parent: { id: string; cron: string }) => {
    const query = vt ? defaultSearchQuery(parent.id, routes, evs, load) : undefined;
    return query ? { id: defaultSearchId(searchKind(parent.id)), desc: `Pulse default route: ${parent.id} rows no final route took`,
      query, cron: shiftCron(parent.cron, routeStepM), earliest: routeEarliestOf(parent.id), latest: 'now', ...routeKeepOf(parent.id) } : undefined;
  };
  // vt_results: the searches a route's / the default's notifications read (vtSearches). A native PagerDuty group takes
  // firing rows only (spec 030 §3: the plain pager_duty preset has no auto-resolve), so next to other targets it reads
  // its own `<search>_firing`.
  const firingDesc = (id: string, desc: string) => (id.includes('_firing') ? `${desc}, firing only (native PagerDuty)` : desc);
  const routeSearches = (parent: { id: string; cron: string }, r: Route, ns: NotificationBody[]) => {
    const rs = routeSearch(parent, r);
    const v = vtSearches(parent.id, rs.id, ns, load);
    const searches = v.searches.length ? v.searches.map((x) => ({ ...rs, id: x.id, desc: firingDesc(x.id, rs.desc), query: x.query })) : [rs];
    return { searches, notes: v.notes };
  };
  const defaultSearches = (parent: { id: string; cron: string }, ns: NotificationBody[]) => {
    const v = vtSearches(parent.id, defaultSearchId(searchKind(parent.id)), ns, load);
    const desc = `Pulse default route: ${parent.id} rows no final route took`;
    return { notes: v.notes, searches: v.searches.map((x) => ({ id: x.id, desc: firingDesc(x.id, desc), query: x.query, cron: shiftCron(parent.cron, routeStepM), earliest: routeEarliestOf(parent.id), ...routeKeepOf(parent.id) })) };
  };
  return { routeSearch, defaultSearch, routeSearches, defaultSearches };
}

/** Spec 079 D3: the route steps of a plan (`<search>_route_<routeId>`, or `search/<search>_route_<routeId>` in a fleet
 *  lane) whose route lost the unclassified senders get the warning as the first line under their detail. Pure. */
export function withP4RouteWarnings<T extends { id: string; detail?: string; lines?: string[] }>(steps: T[], routes: readonly Route[], unclassified: number): T[] {
  const texts = new Map<string, string>();
  const all = p4RouteWarningTexts(routes, unclassified);
  for (const [i, r] of routes.filter((x) => x.when?.maxCriticality != null && x.when.maxCriticality < 4).entries()) if (all[i]) texts.set(r.id, all[i]);
  if (!texts.size) return steps;
  return steps.map((st) => {
    const m = /_route_([^/]+)$/.exec(st.id);
    const w = m ? texts.get(m[1]) : undefined;
    if (!w || (st.detail ?? '').includes(w)) return st;
    // A built plan step already carries its lines in the detail (withLines): the warning goes under them.
    return { ...st, detail: `${st.detail ?? ''}\n${w}`, ...(st.lines !== undefined ? { lines: [...st.lines, w] } : {}) };
  });
}

/** Spec 079 D3: a plan (lanes and their steps) with withP4RouteWarnings applied to every lane. */
export function planWithP4RouteWarnings<L extends { steps: Step[] }, P extends { lanes: L[]; steps: Step[] }>(plan: P, routes: readonly Route[], unclassified: number): P {
  if (!p4RouteWarningTexts(routes, unclassified).length) return plan;
  const lanes = plan.lanes.map((l) => ({ ...l, steps: withP4RouteWarnings(l.steps, routes, unclassified) }));
  return { ...plan, lanes, steps: lanes.flatMap((l) => l.steps) };
}

/** `link`: the host origin and base path for the incident link in messages, read by the caller at plan time
 *  (`hostOrigin()`, `window.CRIBL_BASE_PATH`). Without an origin the messages leave that link out.
 *  `opts.unclassified`: the unclassified senders in the snapshot the caller holds (routes.ts unclassifiedCount); each
 *  route step whose route has maxCriticality below 4 names them (spec 079 D3). */
export function alertsPlan(s: AppSettings, enabled: boolean, ctx?: RollupContext, known: { id: string; type: string }[] = [],
  link: { origin?: string; base?: string } = {}, opts: { keep?: string[]; unclassified?: number; nowS?: number } = {}): Step[] {
  const kinds = new Map(channelRows(known).map((r) => [r.id, r.kind]));
  const named = (id: string) => id === 'system_email' ? 'system_email (Email)' : kinds.has(id) ? `${id} (${kinds.get(id)})`
    : id === 'system_notifications' ? 'system_notifications (In-product)' : id;
  // Spec 035: one plan line per notification (its slot copies _s1… folded in), naming its one target and the kind.
  const noteLines = (ns: NotificationBody[]): string[] => {
    const by = new Map<string, { t: string; n: number }>();
    for (const n of ns) { const id = baseIdOf(n); const e = by.get(id); if (e) e.n++; else by.set(id, { t: n.targets[0], n: 1 }); }
    return [...by].map(([id, e]) => `${id} → ${named(e.t)}${e.n > 1 ? ` (${e.n} result slots)` : ''}`);
  };
  // The lines go under the detail, one per line (PlanRunner shows the detail; .plan-body keeps the line breaks).
  const withLines = (st: Step): Step => (st.lines?.length ? { ...st, detail: `${st.detail}\n${st.lines.join('\n')}` } : st);
  // The searches are built for the mode that was decided: rollup mode only on a use:true verdict, else raw. The
  // decision starts from the context the page loaded, and the rollup_check step (after the backfill, spec 043 §6)
  // re-reads it and rewrites the searches whose mode it moved, so a first install ends in rollup mode in the same run.
  // An empty rollup after the prime (skipped, failed, or no closed bucket) is rewritten to rollup mode too, so
  // rollup_ok holds alerts until the rollup is a lookback old. Each search builds its query when its step runs,
  // from the decision at that moment.
  const load = normalizeLoad(s.searchLoad);
  const daily = load === 'daily';
  const cad = cadenceOf(load, s.rollCall);
  // The daily period runs no rollup: no backfill, no check, the searches read raw.
  let dec = daily ? { rollup: false, backfill: false } as ReturnType<typeof rollupDecision> : rollupDecision(s, ctx);
  const auto = s.rollup === 'auto' && !daily;
  const all = () => savedSearches({ ...s, rollup: dec.rollup ? 'auto' : 'off' });
  // Spec 062 D5: without a context (Setup, AskBar) the searches start in the mode the last deploy recorded for this
  // dataset, read once before the first step, so a rollup check that fails later rewrites nothing. A context decides
  // itself (rollupDecision keeps the recorded mode when its check failed).
  // Spec 083 D13 (review R3): periodSince is the deploy's, not the save's. The same read (when the first step runs,
  // never at plan time) settles it: periodSinceFor against the record this deploy replaces, so it is now on a switch,
  // the recorded value for 26 h after one, and unset after that. Every search built after it, and the record, carry it.
  // A failed read keeps the settings' own value (the record step then reads again before it writes).
  let modeP: Promise<void> | undefined;
  const startMode = () => (modeP ??= kvGet<Partial<SearchDeployment> | null>(SEARCH_MANIFEST_KEY, null).then((r) => {
    s = deploySince(r, s, opts.nowS ?? Date.now() / 1000);
    if (!ctx && auto && r && r.rollupMode === 'rollup' && r.dataset === s.dataset) dec = { ...dec, rollup: true };
  }, () => undefined));
  // Spec 083 T3 (b): two buckets at least (2 h on Every 6 hours), or the 1-hour bucket query writes nothing.
  const PRIME_S = rollupPrimeS(normalizeLoad(s.searchLoad));
  // Spec 050: prime the rollup with the last hour when it has no bucket. Skippable; a failure or a skip does not fail
  // the switch. Without a context (AskBar) the step is listed and decides at run time; with one, only when empty.
  const backfill: Step[] = auto && (!ctx || dec.backfill) ? [{
    id: 'rollup_backfill', title: BACKFILL_TITLE, skippable: BACKFILL_SKIP,
    detail: `one-off: runs the rollup query over ${rollupPrimeText(normalizeLoad(s.searchLoad))}, writes ${rollupDatasetOf(s.dataset, normalizeLoad(s.searchLoad))} (re-running is safe: readers keep the newest copy)`,
    run: async () => {
      try {
        const c = await loadRollupContext(s);
        if (keptMode(c)) return `the rollup could not be read (${c.failed}): skipped, ${BACKFILL_SKIP}`;
        if (!rollupDecision(s, c).backfill) return 'already backfilled: skipped';
        await runSearch(rollupQuery(s, PRIME_S), `-${PRIME_S}s`, 'now', 600_000, 1);
        return 'backfill done';
      } catch (e) {
        return `backfill failed (${e instanceof Error ? e.message : String(e)}): ${BACKFILL_SKIP}`;
      }
    } }] : [];
  // Which mode (rollup or raw) each search was written in, so rollup_check can rewrite the ones the decision moved.
  const modeAt = new Map<string, boolean>();
  // Spec 029: every notification comes from notificationsFor (routes.ts). A target's type decides the message format
  // and the notification id, so the steps read the target list again when they run (once per plan run): a caller
  // without the list (AskBar) or with a stale one still writes the same bodies as the Alerts page. `known` is the
  // fallback when that read fails. The origin (for the incident link) was read by the caller at plan time.
  const routes = s.notify.routes ?? [];
  const evs = defaultEvents(s); // Send recovery notifications off → routes without when.events and the default skip resolved/expired
  const asTypes = (ts: { id: string; type: string }[]) => Object.fromEntries(ts.map((t) => [t.id, t.type]));
  let typesP: Promise<Record<string, string>> | undefined;
  const types = () => (typesP ??= listTargets().then((ts) => ({ ...asTypes(known), ...asTypes(ts) }), () => asTypes(known)));
  const notes = (d: { id: string; desc: string }, targetTypes: Record<string, string>) =>
    notificationsFor(d, routes, { targets: s.notify.targets, email: s.notify.email, events: evs }, { targetTypes, origin: link.origin, base: link.base });
  const vt = routingMode === 'vt_results';
  // Spec 043 D1: every object this run writes, with the hash of the exact body sent, recorded only after the write
  // succeeded. A later write of the same object (e.g. stop_test disabling pulse_notify_test) replaces the entry.
  const written = new Map<string, ManifestObject>();
  const record = (kind: ObjKind, id: string, body: unknown) => { written.set(`${kind}\u0000${id}`, { kind, id, hash: hashOf(kind, body) }); };
  // Spec 043 §4, Keep mine: a kept step is left out below; a kept notification (it has no step of its own) is never
  // written by the step that owns it, so the manifest keeps its previous hash and it still reads as edited.
  const keep = new Set(opts.keep ?? []);
  const writeNote = async (n: NotificationBody, known?: Set<string>) => {
    if (keep.has(n.id)) return;
    await writeNotification(n, known); record('notification', n.id, n);
  };
  // Saved searches Search answered after the proxy gave up (writeSaved re-read them): the step result says so.
  const late = new Set<string>();
  const lateNote = (ids: string[]) => { const l = ids.filter((id) => late.has(id)); return l.length ? ` (Search answered after 30 s; re-read and confirmed: ${l.join(', ')})` : ''; };
  /** A saved search switched off: the full body minus status, schedule.enabled false (T0). */
  const disableSaved = async <T extends { id: string; schedule?: object; status?: unknown }>(cur: T) => {
    const body = disabledSaved(cur);
    if (await writeSaved(`${SEARCH}/search/saved/${cur.id}`, 'PATCH', body as Record<string, unknown> & { id: string })) late.add(cur.id);
    record('saved', cur.id, body);
  };
  const upsertSaved = async (body: Record<string, unknown> & { id: string }) => {
    const exists = items<Saved>(await api(`${SEARCH}/search/saved`)).some((x) => x.id === body.id);
    if (await writeSaved(`${SEARCH}/search/saved${exists ? `/${body.id}` : ''}`, exists ? 'PATCH' : 'POST', body)) late.add(body.id);
    record('saved', body.id, body);
    return exists;
  };
  const savedBody = (d: { id: string; desc: string; query: string; cron: string; earliest?: string; latest?: string; keepLastN?: number }) => savedBodyFor(s, d, enabled);
  // Notifications live in their own collection, linked by conf.savedQueryId (inline ones are not persisted).
  const upsertNotes = async (ns: NotificationBody[]) => {
    const known = new Set(items<{ id: string }>(await api(NOTES)).map((x) => x.id)); // one read for the whole step
    for (const n of ns) await writeNote(n, known);
  };
  // Spec 059 D1: the derived searches (route, default, slot, firing) come from one builder, shared with the drift check.
  const { routeSearch, defaultSearch, routeSearches, defaultSearches } = derivedBuilders(s);
  const rollCallNotes = (targets: string[]) => rollCallNotifications(targets, { email: s.notify.email, allClear: !!s.rollCall?.allClear, message: ROLL_CALL_MESSAGE });
  const steps = all().flatMap((d0): Step[] => {
    if (d0.enabled === false) {
      // The load turns this search off. Never deleted: an existing one is PATCHed with its schedule off. The spec 029
      // searches built on a notifying parent (pulse_route_r<N>_<kind>, pulse_route_default_<kind>, their _firing /
      // _s<N> variants) read its $vt_results on their own schedule, so they are switched off in the same step (R4).
      const childRe = d0.notify ? new RegExp(`^pulse_route_(r\\d+|default)_${searchKind(d0.id)}(_firing\\d*)?(_s[1-4])?$`) : undefined;
      const isChild = (id: string) => !!childRe && childRe.test(id);
      // Spec 038 decision 1: always emitted, whatever ctx.existing says (it can be stale); the run-time checks skip.
      return [{ id: d0.id, title: `Disable ${d0.id} if installed (schedule off, never deleted)`, volatile: true,
        detail: `the ${load} load does not run ${d0.id}: sets schedule.enabled false${childRe ? ` on it and on its route searches (pulse_route_*_${searchKind(d0.id)}*)` : ''} (never deleted)`,
        run: async () => {
          const saved = items<Saved & { id: string }>(await api(`${SEARCH}/search/saved`));
          const cur = saved.find((x) => x.id === d0.id);
          const done: string[] = [];
          if (cur && cur.schedule?.enabled !== false) {
            await disableSaved(cur);
            done.push(d0.id);
          }
          for (const x of saved.filter((x) => isChild(x.id) && x.schedule?.enabled !== false)) {
            await disableSaved(x);
            done.push(x.id);
          }
          if (!done.length) return cur ? 'already disabled: skipped' : 'not present: skipped';
          return done.length === 1 && done[0] === d0.id ? 'disabled' : `disabled ${done.join(', ')}`;
        } }];
    }
    if (d0.id === 'pulse_roll_call') return [{
      id: d0.id, title: `Saved search ${d0.id}`, volatile: true,
      detail: `${d0.cron} (${cad.tz}) · ${enabled ? 'enabled' : 'disabled'} · notify from ${ROLL_CALL_NOTIFY} (${rollCallNotifySearch(s).cron}) → ${notifyTargets(s).map(named).join(', ') || 'no targets'} · ${s.rollCall?.allClear ? 'every run' : 'when n_missing > 0'}`,
      lines: noteLines(rollCallNotes(notifyTargets(s))),
      run: async () => {
        const d = all().find((x) => x.id === d0.id)!;
        const exists = await upsertSaved(savedBody(d));
        // Spec 077: the notifications sit on the reader, so it is written before them (their savedQueryId names it).
        await upsertSaved(savedBody(rollCallNotifySearch(s)));
        const targets = notifyTargets(s);
        const ns = rollCallNotes(targets);
        const have = items<{ id: string; disabled?: boolean; status?: unknown; [k: string]: unknown }>(await api(NOTES));
        const known = new Set(have.map((x) => x.id));
        for (const n of ns) await writeNote(n, known);
        // Spec 035: 033's pulse_roll_call_notification__<first target> (and removed targets' ones) are disabled, never deleted.
        const off: string[] = [];
        for (const id of staleNotifications('pulse_roll_call', [], have.map((x) => x.id), targets)) {
          const cur = have.find((x) => x.id === id)!;
          if (cur.disabled === true) continue;
          await writeNote(disabledNotification(cur) as unknown as NotificationBody, known);
          off.push(id);
        }
        return `${exists ? 'updated' : 'created'} + ${ROLL_CALL_NOTIFY}${ns.map((n) => ` + ${n.id}`).join('')}${off.length ? ` · disabled ${off.join(', ')}` : ''}${lateNote([d0.id, ROLL_CALL_NOTIFY])}`;
      } }];
    const ds0 = d0.notify ? defaultSearch(d0) : undefined;
    const main: Step = {
      id: d0.id, title: `Saved search ${d0.id}`, volatile: true,
      detail: `${d0.cron} · ${enabled ? 'enabled' : 'disabled'}${d0.id === 'pulse_state' || d0.id === 'pulse_rollup' ? '' : ' · reads pulse_state'}${d0.notify ? ` · notify → ${notifyTargets(s).map(named).join(', ')}` : ''}` +
        (ds0 ? ` · default targets via saved search ${ds0.id} (${ds0.cron})` : ''),
      ...(d0.notify ? { lines: noteLines(notes(d0, asTypes(known)).filter((n) => !n.id.startsWith(`${d0.id}_route_`))) } : {}),
      run: async () => {
        const d = all().find((x) => x.id === d0.id)!; // the query for the mode decided by now
        const exists = await upsertSaved(savedBody(d));
        modeAt.set(d.id, dec.rollup);
        if (!d.notify) return `${exists ? 'updated' : 'created'}${lateNote([d.id])}`;
        const defaults = notes(d, await types()).filter((n) => !n.id.startsWith(`${d.id}_route_`));
        if (!vt) { await upsertNotes(defaults); return `${exists ? 'updated' : 'created'} + ${defaults.map((n) => n.id).join(', ')}${lateNote([d.id])}`; }
        // One search per distinct condition: the default's rows, and (native PagerDuty, spec 030 §3) its firing rows.
        const v = defaultSearches(d, defaults);
        for (const x of v.searches) await upsertSaved(savedBody(x));
        await upsertNotes(v.notes);
        return `${exists ? 'updated' : 'created'}${v.searches.map((x) => ` + ${x.id}`).join('')} + ${defaults.map((n) => n.id).join(', ')}${lateNote([d.id, ...v.searches.map((x) => x.id)])}`;
      },
    };
    if (!d0.notify) return [main];
    const mine = routesFor(d0.id, routes);
    const perRoute = mine.map((r): Step => {
      const rs = routeSearch(d0, r);
      return {
        id: `${d0.id}_route_${r.id}`, title: `Route ${r.id} on ${d0.id}`, volatile: true, needs: [d0.id],
        detail: `${r.name ? `${r.name} · ` : ''}when ${effectiveCondition(r, routes, d0.id, evs)} → ${r.targets.map(named).join(', ') || 'no targets'}` +
          `${r.final ? ' · final' : ''}${vt ? ` · via saved search ${rs.id} (${rs.cron})` : ''}`,
        lines: noteLines(notes(d0, asTypes(known)).filter((n) => isRouteNotification(n.id, d0.id, r.id))),
        run: async () => {
          const ns = notes(all().find((x) => x.id === d0.id)!, await types()).filter((n) => isRouteNotification(n.id, d0.id, r.id));
          if (!vt) { await upsertNotes(ns); return `wrote ${ns.map((n) => n.id).join(', ')}`; }
          const v = routeSearches(d0, r, ns);
          let exists = false;
          for (const [i, x] of v.searches.entries()) { const e = await upsertSaved(savedBody(x)); if (i === 0) exists = e; }
          await upsertNotes(v.notes);
          return `${exists ? 'updated' : 'created'} ${v.searches.map((x) => x.id).join(', ')} + ${ns.map((n) => n.id).join(', ')}`;
        },
      };
    });
    const stale: Step = {
      id: `${d0.id}_stale_routes`, title: `Disable removed notifications on ${d0.id}`, volatile: true,
      detail: `sets disabled: true on any ${d0.id}_notification* or ${d0.id}_route_* notification the settings no longer produce (never deleted)`,
      run: async () => {
        const have = items<{ id: string; disabled?: boolean; status?: unknown; [k: string]: unknown }>(await api(NOTES));
        const haveIds = have.map((x) => x.id);
        const known = new Set(haveIds);
        // Removed routes, a live route's notification for a format it no longer has (e.g. its Slack target left), and
        // default-route notifications whose targets were switched off (incl. 0.2.8's _notification once no text target is left).
        const produced = notes(d0, await types()).map((n) => n.id);
        const now = new Set(produced);
        const ids = [...new Set([...staleNotifications(d0.id, routes, haveIds), ...staleDefaults(d0.id, produced, haveIds),
          ...have.filter((x) => !now.has(x.id) && mine.some((r) => isRouteNotification(x.id, d0.id, r.id))).map((x) => x.id)])];
        const done: string[] = [];
        for (const id of ids) {
          const cur = have.find((x) => x.id === id)!;
          if (cur.disabled === true) continue;
          // Full object back, minus status (T0: Search's PATCH wants the whole object).
          await writeNote(disabledNotification(cur) as unknown as NotificationBody, known);
          done.push(id);
        }
        // The F1 route searches of removed routes stop running too (their schedule is switched off, full body).
        // So does the default route search once no final route is left.
        const kind = searchKind(d0.id);
        const all0 = notes(d0, await types());
        const live = new Set([
          ...mine.flatMap((r) => routeSearches(d0, r, all0.filter((n) => isRouteNotification(n.id, d0.id, r.id))).searches.map((x) => x.id)),
          ...(vt ? defaultSearches(d0, all0.filter((n) => !n.id.startsWith(`${d0.id}_route_`))).searches.map((x) => x.id) : []),
        ]);
        const re = new RegExp(`^pulse_route_(r\\d+|default)_${kind}(_firing\\d*)?(_s[1-4])?$`);
        const saved = items<Saved & { id: string }>(await api(`${SEARCH}/search/saved`));
        for (const x of saved.filter((x) => re.test(x.id) && !live.has(x.id) && x.schedule?.enabled)) {
          await disableSaved(x);
          done.push(x.id);
        }
        return done.length ? `disabled ${done.join(', ')}` : 'nothing to disable: skipped';
      },
    };
    return [main, ...perRoute, stale];
  });
  // Spec 033 §3, switching back: savedSearches lists pulse_roll_call in daily only, so the other loads turn it off
  // here. An existing roll call is PATCHed with its schedule off and its notifications get `disabled: true`; never
  // deleted. Spec 038: emitted in every load but daily whatever ctx.existing says; the run skips when absent or off.
  const rollCallOff: Step[] = !daily ? [{
    id: 'pulse_roll_call', title: 'Disable pulse_roll_call if installed (schedule off, never deleted)', volatile: true,
    detail: `the ${load} load does not run pulse_roll_call: sets schedule.enabled false on it and on ${ROLL_CALL_NOTIFY}, and disabled: true on its pulse_roll_call_notification* notifications (never deleted)`,
    run: async () => {
      const done: string[] = [];
      const saved = items<Saved & { id: string }>(await api(`${SEARCH}/search/saved`));
      const cur = saved.find((x) => x.id === 'pulse_roll_call');
      // Spec 077: its reader goes off with it.
      for (const x of [cur, saved.find((y) => y.id === ROLL_CALL_NOTIFY)]) {
        if (x && x.schedule?.enabled !== false) {
          await disableSaved(x);
          done.push(x.id);
        }
      }
      const have = items<{ id: string; disabled?: boolean; status?: unknown; [k: string]: unknown }>(await api(NOTES));
      const known = new Set(have.map((x) => x.id));
      for (const n of have.filter((x) => /^pulse_roll_call_notification(__.+)?$/.test(x.id) && x.disabled !== true)) {
        await writeNote(disabledNotification(n) as unknown as NotificationBody, known);
        done.push(n.id);
      }
      return done.length ? `disabled ${done.join(', ')}` : cur ? 'already disabled: skipped' : 'not present: skipped';
    } }] : [];
  steps.push(...rollCallOff);
  // Spec 079 D5: savedSearches lists pulse_alert_long_silence only while some class has a long wait (and never on
  // Once a day). Once none does, an installed copy is turned off here: its schedule, its route and default searches
  // (pulse_route_*_long_silence*) and its notifications (disabled: true). Never deleted. Like rollCallOff, always
  // emitted then, whatever ctx.existing says; the run skips what is absent or already off.
  const longId = 'pulse_alert_long_silence';
  const longOff: Step[] = all().some((d) => d.id === longId) ? [] : [{
    id: longId, title: `Disable ${longId} if installed (schedule off, never deleted)`, volatile: true,
    detail: `${daily ? 'the daily load does not run' : 'no class has a long wait, so this plan does not run'} ${longId}: sets schedule.enabled false on it and on its route searches (pulse_route_*_long_silence*), and disabled: true on its ${longId}_notification* and ${longId}_route_* notifications (never deleted)`,
    run: async () => {
      const done: string[] = [];
      const saved = items<Saved & { id: string }>(await api(`${SEARCH}/search/saved`));
      const cur = saved.find((x) => x.id === longId);
      const childRe = /^pulse_route_(r\d+|default)_long_silence(_firing\d*)?(_s[1-4])?$/;
      for (const x of saved.filter((x) => (x.id === longId || childRe.test(x.id)) && x.schedule?.enabled !== false)) {
        await disableSaved(x);
        done.push(x.id);
      }
      const have = items<{ id: string; disabled?: boolean; status?: unknown; [k: string]: unknown }>(await api(NOTES));
      const known = new Set(have.map((x) => x.id));
      const noteRe = new RegExp(`^${longId}_(notification|route_)`);
      for (const n of have.filter((x) => noteRe.test(x.id) && x.disabled !== true)) {
        await writeNote(disabledNotification(n) as unknown as NotificationBody, known);
        done.push(n.id);
      }
      return done.length ? `disabled ${done.join(', ')}` : cur ? 'already disabled: skipped' : 'not present: skipped';
    } }];
  steps.push(...longOff);
  // Spec 043 D4, make before break: every write of the target load's searches and notifications comes before the
  // first Disable step of the old load, in both directions; a failure in between leaves both loads on, never none.
  // Then the backfill (after the schedules are on) and the rollup check, which rewrites what the backfill moved.
  const check: Step[] = auto ? [{
    id: 'rollup_check', title: 'Check the rollup', volatile: true,
    detail: 'reads the rollup again and rewrites the searches into rollup mode when it is in use, or still empty so alerts wait until it is 24 h old (raw only when the rollup search itself cannot be used); a deployment recorded in raw mode stays raw until the rollup is 24 h old, so its alerts keep running',
    run: async () => {
      const c = await loadRollupContext(s);
      // Spec 062 D5: a check that failed or timed out says nothing about the rollup. The searches keep the mode this
      // run wrote them in (the page's check, or the recorded mode): nothing is rewritten.
      if (keptMode(c)) {
        const how = /timed out/i.test(c.failed ?? '') ? 'timed out' : `failed (${(c.failed ?? '').slice(0, 160)})`;
        return `rollup check ${how}: kept ${dec.rollup ? 'rollup' : 'raw'} mode; run this plan again later to check the rollup`;
      }
      dec = rollupDecision(s, c);
      // Prime skipped, failed, or exported no closed bucket (rollupQuery drops buckets newer than
      // bin(now(), 300) - 300): the verdict is `empty`. Raw pulse_state has no rollup_ok, so the ledger
      // and digest would open incidents on day one. Publish rollup mode anyway; rollup_ok stays false
      // until the oldest bucket is a lookback old, and the scheduled pulse_rollup fills the dataset.
      // A search that is missing, off, or pointed at the wrong dataset stays on raw.
      // Spec 063 D1: that warming branch is for a first install (no record) or a rollup already recorded. With raw
      // recorded, rollupDecision kept raw (keptRaw): raw alerts were working, so they keep running until it is ready.
      const warming = !dec.keptRaw && !!dec.verdict && dec.verdict.use === false && dec.verdict.reason === 'empty';
      if (warming) dec = { ...dec, rollup: true };
      const why = dec.verdict && !dec.verdict.use ? dec.verdict.reason : 'unknown';
      const moved = all().filter((d) => d.enabled !== false && modeAt.has(d.id) && modeAt.get(d.id) !== dec.rollup);
      for (const d of moved) { await upsertSaved(savedBody(d)); modeAt.set(d.id, dec.rollup); }
      const re = moved.length ? ` (rewrote ${moved.map((d) => d.id).join(', ')})` : '';
      if (dec.keptRaw) {
        const until = dec.readyAtS !== undefined ? ` until ${utcMinute(dec.readyAtS * 1000)} UTC` : '';
        return `rollup warming up${until}: kept raw mode, alerts keep running${re}; deploy Search again once it is ready to switch`;
      }
      if (warming) return `rollup warming up (empty): the searches read it; alerts start once it is 24 h old${re}`;
      return dec.rollup ? `rollup in use: the searches read it${re}` : `rollup not in use (${why}): the searches read raw data${re}; run this plan again later`;
    } }] : [];
  const isOff = (st: Step) => /^Disable /.test(st.title);
  // The order alone holds only in PlanRunner, which stops at the first failure. runAll (Setup's Deploy everything)
  // carries on, so each Disable step of the old load also needs every write of the target load: a failed write
  // skips the Disables and leaves both loads on (spec 043 §6, AC4), never none.
  const writes = steps.filter((st) => !isOff(st)).map((st) => st.id);
  const isLoadOff = (st: Step) => isOff(st) && / if installed \(schedule off, never deleted\)$/.test(st.title);
  const gated = steps.map((st) => (isLoadOff(st) && writes.length
    ? { ...st, needs: [...new Set([...(st.needs ?? []), ...writes.filter((w) => w !== st.id)])] } : st));
  const ordered = [...gated.filter((st) => !isOff(st)), ...gated.filter(isOff), ...backfill, ...check];
  const stopTestStep: Step = {
    id: 'stop_test', title: 'Stop the test notification',
    detail: 'disables the schedule of pulse_notify_test when that saved search exists; skipped otherwise',
    run: async () => {
      const cur = items<Saved & { id: string }>(await api(`${SEARCH}/search/saved`)).find((x) => x.id === 'pulse_notify_test');
      if (!cur) return 'no test notification: skipped';
      await disableSaved(cur); // full body (T0)
      return 'test notification stopped';
    } };
  // Spec 062 D4: the steps of this plan that failed, by id, with their error (set and cleared by the wrappers below,
  // so a retried step that succeeds is no longer a failure). `order` is the plan order, for the first failure.
  const failures = new Map<string, string>();
  let order: string[] = [];
  // Spec 043 D1 / 062 D4: the last Search step records what this run wrote (app KV, Pulse's own record: no
  // confirmation needed). It is an `always` step: it runs after a failed step too, and then the record says
  // `partial: true` with the first failed step and its error; `prevApp` keeps the version of the last complete deploy
  // (the upgrade banner starts there). retryLane runs it again once a retry ran (`written` lives as long as the plan,
  // so the first run's writes count). Objects this run did not write (a failed write, Keep mine, a Disable that found
  // nothing to do) keep the hash of the previous record: Pulse's last write of them, so they never read as edited.
  const manifestStep: Step = {
    id: 'manifest', title: 'Record the Search deployment', always: true,
    detail: `app KV ${SEARCH_MANIFEST_KEY}: Pulse ${APP_VERSION}, the ${load} load, a hash of each object written (objects not written this run keep their recorded hash); runs after a failed step too and records it`,
    run: async () => {
      await startMode(); // periodSince settled against the record this run replaces (D13), even when every step failed
      // searchLoad first and normalized, so a missing searchLoad records the same settings as 'standard'.
      const settings = Object.assign({ searchLoad: load }, s, { searchLoad: load }) as AppSettings;
      const failedAt = order.find((id) => failures.has(id));
      // Nothing written (e.g. the backup failed): the previous record still says what is there.
      if (failedAt && !written.size) return `nothing was written (failed at ${failedAt}): kept the previous record`;
      const prev = await kvGet<Partial<SearchDeployment> | null>(SEARCH_MANIFEST_KEY, null);
      const carried = (Array.isArray(prev?.objects) ? prev.objects : [])
        .filter((o) => o && typeof o.id === 'string' && typeof o.hash === 'string' && !written.has(`${o.kind}\u0000${o.id}`));
      const prevApp = prev?.partial ? prev.prevApp : prev?.app;
      // Minute precision: the record is the same for two runs of the same plan a moment apart.
      const rec: SearchDeployment = { app: APP_VERSION, at: new Date().toISOString().slice(0, 16) + ':00Z', load, rollCall: s.rollCall ?? null,
        dataset: s.dataset, rollupMode: dec.rollup ? 'rollup' : 'raw', enabled, settings,
        ...(typeof s.periodSince === 'number' && Number.isFinite(s.periodSince) ? { periodSince: s.periodSince } : {}), objects: [...written.values(), ...carried],
        ...(failedAt ? { partial: true as const, failedAt, failedMsg: (failures.get(failedAt) ?? '').slice(0, 300), ...(typeof prevApp === 'string' && prevApp ? { prevApp } : {}) } : {}) };
      await kvPut(SEARCH_MANIFEST_KEY, rec);
      const since = await syncSettingsSince(rec.periodSince);
      return `recorded ${written.size} object(s)${carried.length ? `, kept the recorded hash of ${carried.length} more` : ''}${failedAt ? `; partial: failed at ${failedAt}` : ''}${since}`;
    } };
  // Spec 043 §4, Keep mine: the objects the user keeps are left out of the plan (and out of the other steps' needs).
  const kept = [...lookupSteps(record), ...ordered, stopTestStep, manifestStep]
    .filter((st) => !keep.has(st.id))
    .map((st) => (st.needs && st.needs.some((n) => keep.has(n)) ? { ...st, needs: st.needs.filter((n) => !keep.has(n)) } : st));
  // Every step but the record: the mode the searches start in is settled first (startMode), and a failure is noted
  // for the record (a rethrow: runAll still marks the step failed).
  const tracked = (st: Step): Step => (st.id === manifestStep.id ? st : { ...st, run: async () => {
    await startMode();
    try { const m = await st.run(); failures.delete(st.id); return m; }
    catch (e) { failures.set(st.id, e instanceof Error ? e.message : String(e)); throw e; }
  } });
  const planned = withBackup(withP4RouteWarnings(kept.map(withLines), routes, opts.unclassified ?? 0), load, 'before a Search deploy').map(tracked);
  order = planned.map((st) => st.id);
  return planned;
}
