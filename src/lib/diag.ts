// Spec 061: the diagnostics bundle. Reads (GET, plus the KV key list) what decides a diagnosis — versions, health,
// the Pulse Search objects and their drift, the last 24 h of jobs and notifications, the snapshot, each watched
// group's Stream objects, the app KV — and returns the files of one zip plus summary.md. It never starts a search
// job and never writes. Every read goes through one memoized reader, so the health check's reads are shared with the
// bundle's own and the whole bundle stays within MAX_REQUESTS (the proxy allows 100 a minute).
import { api, items, kvKeys, kvParse, ApiError } from './api';
import { apiBase, hostMode, hostOrigin } from './host';
import { APP_ID, APP_VERSION } from './appVersion';
import { healthChecks, summarize, type HealthCheck, type HealthInput } from './health';
import { healthSnapshot, loadHealthInput, scheduledJobsPath, watchedHealthGroups, JOBS_MAX_PAGES, JOBS_LIMIT, type Get } from './healthData';
import { normalizeSettings, effectiveRollup, type AppSettings } from './settings';
import { PACK_ID, PACK_VERSION, ROUTE_ID, savedStatusOf, type SearchDeployment } from './deploy';
import { LOOKUP_IDS } from './backup';
import { installedLoad } from './cadence';
import { latestRollupOk, readsRollup, ROLLUP_SUFFIXES, snapshotJobOf } from './snapshot';
import { utcMinute } from './rollup';
import { OUTDATED_STATUSES } from './outdated';
import type { DriftRow } from './drift';
import { driftOf, type ExtraRead } from '../components/useDeployStatus';
import { clientErrors } from './clientErrors';
import { hostTheme } from '../host-theme';
import { maskEmails, nameHasher, newSalt, redactSecrets } from './diagPrivacy';
import { aiTriageMd, readmeMd } from './diagDocs';
import { isRunLog, lastDeployLine, type RunLog } from './runLog';

export type DiagFile = { name: string; data: string | Uint8Array };
export type DiagSection = 'env' | 'kv' | 'searchObjects' | 'searchActivity' | 'stream' | 'health' | 'client';
export type SectionState = 'waiting' | 'reading' | 'done' | 'partial' | 'failed' | 'excluded';

/** The sections the modal lists (one check each), in reading order. */
export const DIAG_SECTIONS: { id: DiagSection; label: string; files: string }[] = [
  { id: 'env', label: 'Environment', files: 'env.json' },
  { id: 'kv', label: 'App settings and records (KV)', files: 'kv/*.json' },
  { id: 'searchObjects', label: 'Search objects and drift', files: 'search/saved, notifications, targets, lookups, drift' },
  { id: 'searchActivity', label: 'Jobs, notifications log, snapshot (24 h)', files: 'search/jobs, notifications-log, state' },
  { id: 'stream', label: 'Stream: watched groups', files: 'stream/<group>.json' },
  { id: 'health', label: 'Health check', files: 'health.json' },
  { id: 'client', label: 'Client errors', files: 'client/errors.json' },
];

export type DiagOptions = {
  nowMs?: number;
  /** D4: every local@domain becomes l…@domain. Default on. */
  hideEmails?: boolean;
  /** D4: sender and host names become h:<8 hex>. Default off. */
  hideNames?: boolean;
  /** The sections to include; default all. A left-out section's files hold `{ "excluded": … }`. */
  sections?: DiagSection[];
  onProgress?: (id: DiagSection, state: SectionState) => void;
  /** Spec 063 D5: the rollup's warm-up end (epoch s) the page already knows (usePulse); the bundle starts no search to find it. */
  rollupReadyAtS?: number;
};
export type DiagResult = { files: DiagFile[]; summary: string; requests: number; org: string; generatedAt: string };

/** D2: the hard ceiling of one bundle. The gate holds 2 groups to 60; 10 groups (the cap) stay under the proxy's 100/min. */
export const MAX_REQUESTS = 90;
export const MAX_GROUPS = 10;
const SEARCH = '/m/default_search';
const LOG_PATH = '/system/logs/notifications.log';
const DAY_S = 86400;
const STATE_ROWS = 500;
const LOOKUP_ROWS = 20;

/* ---------- reading ---------- */

type Failure = { error: string; forbidden?: string };
type Res<T> = { data: T } | Failure;
const ok = <T>(r: Res<T>): r is { data: T } => 'data' in r;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function attempt<T>(path: string, read: () => Promise<T>): Promise<Res<T>> {
  try { return { data: await read() }; }
  catch (e) {
    const p = path.split('?')[0];
    if (e instanceof ApiError && e.status === 403) return { error: `403 Forbidden: GET ${p} is not granted to the app`, forbidden: p };
    return { error: errText(e).slice(0, 400) };
  }
}

function makeReader(max = MAX_REQUESTS) {
  let n = 0;
  const memo = new Map<string, Promise<unknown>>();
  const take = () => { if (n >= max) throw new Error(`request budget reached (${max}): not read`); n++; };
  const get: Get = <T = unknown>(path: string): Promise<T> => {
    let p = memo.get(path);
    if (!p) {
      try { take(); p = api(path); } catch (e) { p = Promise.reject(e); }
      p.catch(() => { /* every caller handles its own failure */ });
      memo.set(path, p);
    }
    return p as Promise<T>;
  };
  /** One KV value with its size in bytes; null when the key does not exist. */
  const kv = async (key: string): Promise<{ value: unknown; size: number } | null> => {
    take();
    const res = await fetch(`${apiBase()}/kvstore/${key}`);
    const text = await res.text();
    if (res.status === 404) return null;
    if (!res.ok) throw new ApiError(res.status, `/kvstore/${key}`, `${res.status} /kvstore/${key}`, 'GET', text);
    return { value: kvParse(text), size: new TextEncoder().encode(text).length };
  };
  const keys = async () => { take(); return kvKeys(''); };
  return { get, kv, keys, count: () => n, note: (k: number) => { n += k; } };
}

/* ---------- small helpers ---------- */

const json = (v: unknown) => `${JSON.stringify(redactSecrets(v), null, 2)}\n`;
const failure = (f: Failure) => ({ error: f.error, ...(f.forbidden ? { forbidden: f.forbidden } : {}) });
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const pick = (o: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const isoOf = (v: unknown) => { const n = num(v); return n === undefined ? (typeof v === 'string' ? v : undefined) : new Date(n > 1e12 ? n : n * 1000).toISOString(); };
const msOf = (v: unknown) => { const n = num(v); if (n !== undefined) return n > 1e12 ? n : n * 1000; const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : undefined; };

/** A minimal CSV reader (quoted fields, doubled quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0] !== '') out.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); out.push(row); }
  return out;
}

/** Search results as rows: NDJSON text (or an already-parsed object / array), without the job's meta line. */
function resultRows(raw: unknown): Record<string, unknown>[] {
  const lines: unknown[] = typeof raw === 'string'
    ? raw.split('\n').filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return null; } })
    : Array.isArray(raw) ? raw : obj(raw).items && Array.isArray(obj(raw).items) ? obj(raw).items as unknown[] : [raw];
  const META = new Set(['isFinished', 'totalEventCount', 'offset', 'job', 'count', 'events', 'fields']);
  return lines.map(obj).filter((l) => Object.keys(l).length > 0 && !Object.keys(l).every((k) => META.has(k)));
}

/** The org's short name for the file name: the first label of the Cribl host. */
export function orgName(): string {
  let host = '';
  const o = hostOrigin();
  try { host = new URL(o ?? apiBase(), 'http://localhost').hostname; } catch { /* keep empty */ }
  const label = (host.split('.')[0] ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  return label && label !== 'localhost' ? label : 'org';
}

/** `pulse-diag-<org>-<YYYYMMDD-HHMM>.zip`, UTC. */
export function diagFileName(org: string, nowMs: number): string {
  const d = new Date(nowMs).toISOString();
  return `pulse-diag-${org}-${d.slice(0, 10).replace(/-/g, '')}-${d.slice(11, 16).replace(':', '')}.zip`;
}

/** A Pulse channel of notifications.log: a pulse_* notification id (perf copies carry a prefix before it). */
const isPulseChannel = (ch: string) => /(^|_)pulse_/.test(ch);
/** A rendered message whose template values look empty (spec 057's symptom). */
export const looksEmpty = (m: string) => /\[P\s*\]|\{\{|undefined|asset=(\s|$)|:\s+\.|\(\s*\)|\s{2,}/.test(m);

const KV_FILES: { file: string; match: (k: string) => boolean }[] = [
  { file: 'kv/settings.json', match: (k) => k === 'settings/app' || k === 'settings/ai' },
  { file: 'kv/deployments.json', match: (k) => k.startsWith('deployments/') },
  { file: 'kv/inventory.json', match: (k) => k === 'inventory' || k === 'clusters' || k === 'policies/classify' },
  { file: 'kv/overrides.json', match: (k) => k === 'overrides' },
  { file: 'kv/windows.json', match: (k) => k === 'maintenance' },
  { file: 'kv/keys.json', match: (k) => k.startsWith('keys/') },
  { file: 'kv/backups-index.json', match: (k) => k === 'backups/index' },
  // Spec 062 D3: the last two deploy runs, step by step (status, duration, error).
  { file: 'kv/runs.json', match: (k) => k === 'runs/last' || k === 'runs/prev' },
];
const KNOWN_KEYS = ['settings/app', 'settings/ai', 'deployments/search', 'inventory', 'clusters', 'policies/classify', 'overrides', 'maintenance', 'backups/index',
  'runs/last', 'runs/prev'];
const STATE_WORDS = ['missing', 'late', 'delayed', 'covered', 'acked', 'ok', 'learning', 'maintenance', 'muted', 'default', 'none', 'unassigned', 'system_notifications'];

/* ---------- the bundle ---------- */

export async function buildDiag(opts: DiagOptions = {}): Promise<DiagResult> {
  const nowMs = opts.nowMs ?? Date.now();
  const nowS = Math.floor(nowMs / 1000);
  const generatedAt = new Date(nowMs).toISOString();
  const hideEmails = opts.hideEmails ?? true;
  const hideNames = opts.hideNames ?? false;
  const want = new Set<DiagSection>(opts.sections ?? DIAG_SECTIONS.map((s) => s.id));
  const progress = (id: DiagSection, st: SectionState) => { try { opts.onProgress?.(id, st); } catch { /* UI only */ } };
  const errorsAtStart = clientErrors(); // before the bundle's own reads add to it
  const r = makeReader();
  const out = new Map<string, unknown>();
  const failed: { file: string; why: string }[] = [];
  const put = (file: string, v: unknown) => {
    out.set(file, v);
    const f = obj(v);
    if (typeof f.error === 'string' && Object.keys(f).every((k) => k === 'error' || k === 'forbidden')) failed.push({ file, why: f.error });
  };
  const EXCLUDED = { excluded: 'left out when the bundle was made' };
  for (const s of DIAG_SECTIONS) progress(s.id, want.has(s.id) ? 'waiting' : 'excluded');

  /* KV: always read (every other section needs the settings and the watched groups); written only when kept. */
  progress('kv', want.has('kv') ? 'reading' : 'excluded');
  const listed = await attempt('/kvstore/keys', r.keys);
  const allKeys = ok(listed) ? [...new Set(listed.data)].sort() : KNOWN_KEYS;
  const allGroups = allKeys.filter((k) => k.startsWith('deployments/') && k !== 'deployments/search').map((k) => k.slice('deployments/'.length)).sort();
  const groups = allGroups.slice(0, MAX_GROUPS); // D2: at most 10 groups (the first in name order)
  const readable = (k: string) => !k.startsWith('secrets/') && !k.startsWith('backups/slot')
    && (KNOWN_KEYS.includes(k) || (k.startsWith('deployments/') && (k === 'deployments/search' || groups.includes(k.slice(12))))
      || (k.startsWith('keys/') && groups.includes(k.slice(5))));
  const toRead = allKeys.filter(readable);
  const kvRes = await Promise.all(toRead.map((k) => attempt(`/kvstore/${k}`, () => r.kv(k))));
  const kvVal: Record<string, unknown> = {};
  const kvSize: Record<string, number | null> = {};
  const kvErr: Record<string, Failure> = {};
  toRead.forEach((k, i) => {
    const x = kvRes[i];
    if (ok(x)) { kvVal[k] = x.data?.value ?? null; kvSize[k] = x.data?.size ?? null; } else kvErr[k] = x;
  });
  const settings: AppSettings = normalizeSettings(obj(kvVal['settings/app']) as Partial<AppSettings>);
  const m0 = kvVal['deployments/search'];
  const manifest = m0 && typeof m0 === 'object' && Array.isArray(obj(m0).objects) ? (m0 as SearchDeployment) : null;
  const records = groups.map((g) => ({ group: g, ...obj(kvVal[`deployments/${g}`]) }));
  if (want.has('kv')) {
    put('kv/index.json', {
      listed: ok(listed) ? true : failure(listed),
      keys: allKeys.map((k) => ({
        key: k, size: kvSize[k] ?? null,
        ...(k.startsWith('secrets/') ? { note: 'secret: listed, value never read' } : k.startsWith('backups/slot') ? { note: 'backup slot: not read' }
          : kvErr[k] ? { note: kvErr[k].error } : k in kvSize ? {} : { note: 'not read' }),
      })),
    });
    for (const f of KV_FILES) {
      const ks = toRead.filter(f.match);
      put(f.file, Object.fromEntries(ks.map((k) => [k, kvErr[k] ? failure(kvErr[k]) : kvVal[k] ?? null])));
    }
    progress('kv', Object.keys(kvErr).length || !ok(listed) ? 'partial' : 'done');
  } else {
    for (const f of ['kv/index.json', ...KV_FILES.map((x) => x.file)]) put(f, EXCLUDED);
  }

  /* Environment, Search objects, Search activity and Stream, in parallel. */
  const env = (async () => {
    if (!want.has('env')) return undefined;
    progress('env', 'reading');
    const info = await attempt('/system/info', () => r.get<{ items?: Record<string, unknown>[] }>('/system/info'));
    const i0 = ok(info) ? obj(items(info.data)[0] ?? info.data) : {};
    const v = {
      appId: APP_ID, appVersion: APP_VERSION, generatedAt, hostOrigin: hostOrigin() ?? null,
      basePath: typeof window !== 'undefined' ? window.CRIBL_BASE_PATH ?? null : null, apiBase: apiBase(),
      cribl: ok(info) ? pick(i0, ['version', 'BUILD', 'build', 'distMode', 'product', 'os', 'cpus', 'memory', 'hostname']) : failure(info),
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
      theme: hostTheme() ?? null, mode: hostMode(),
    };
    progress('env', ok(info) ? 'done' : 'partial');
    // /system/info keeps the version under BUILD.VERSION on Cribl.Cloud (4.21: '4.21.0-5bbb9984'); `version` is older.
    const build = (i0 as { BUILD?: { VERSION?: unknown } }).BUILD;
    return { v, criblVersion: ok(info) ? str(i0.version) || str(build?.VERSION) : '' };
  })();

  const searchObjects = (async () => {
    const need = want.has('searchObjects');
    if (need) progress('searchObjects', 'reading');
    if (!need && !want.has('health') && !want.has('searchActivity')) {
      const none: Res<Record<string, unknown>[]> = { error: 'not read: no section that needs it was kept' };
      return { saved: none, notes: none, targets: none, lookupList: undefined, csv: {} as Record<string, Res<string>> };
    }
    const [saved, notes, targets, lookupList] = await Promise.all([
      attempt(`${SEARCH}/search/saved`, async () => items<Record<string, unknown>>(await r.get(`${SEARCH}/search/saved`))),
      attempt(`${SEARCH}/notifications`, async () => items<Record<string, unknown>>(await r.get(`${SEARCH}/notifications`))),
      attempt('/notification-targets', async () => items<Record<string, unknown>>(await r.get('/notification-targets'))),
      need ? attempt(`${SEARCH}/system/lookups`, async () => items<{ id: string }>(await r.get(`${SEARCH}/system/lookups`)).map((l) => l.id)) : Promise.resolve(undefined),
    ]);
    const csv: Record<string, Res<string>> = {};
    if (need && lookupList && ok(lookupList)) {
      await Promise.all(LOOKUP_IDS.filter((id) => lookupList.data.includes(id)).map(async (id) => {
        const path = `${SEARCH}/system/lookups/${id}/content?raw=1`;
        csv[id] = await attempt(path, async () => { const t = await r.get<unknown>(path); return typeof t === 'string' ? t : JSON.stringify(t); });
      }));
    }
    return { saved, notes, targets, lookupList, csv };
  })();

  const searchActivity = (async () => {
    const need = want.has('searchActivity') || want.has('health');
    if (!need) return undefined;
    if (want.has('searchActivity')) progress('searchActivity', 'reading');
    const jobs = await attempt(`${SEARCH}/search/jobs`, async () => {
      const all: Record<string, unknown>[] = [];
      for (let page = 0; page < JOBS_MAX_PAGES; page++) {
        const rows = items<Record<string, unknown>>(await r.get(scheduledJobsPath(page)));
        all.push(...rows);
        if (rows.length < JOBS_LIMIT) break;
      }
      return all;
    });
    const pulseJobs = ok(jobs) ? jobs.data.filter((j) => str(j.correlationId).startsWith('pulse_')) : [];
    const snapJob = snapshotJobOf(settings.searchLoad);
    const latest = pulseJobs.filter((j) => str(j.correlationId) === snapJob && str(j.status) === 'completed')
      .sort((a, b) => (num(b.timeCreated) ?? 0) - (num(a.timeCreated) ?? 0))[0];
    const state = latest
      ? await attempt(`${SEARCH}/search/jobs/<id>/results`, async () => resultRows(await r.get(`${SEARCH}/search/jobs/${str(latest.id)}/results?limit=${STATE_ROWS}&offset=0`)))
      : undefined;
    const log = want.has('searchActivity')
      ? await attempt(LOG_PATH, async () => {
        const body = obj(await r.get(`${LOG_PATH}?et=${nowS - DAY_S}&lt=${nowS}`));
        const it = Array.isArray(body.items) ? body.items : [];
        const evs = (it.length && Array.isArray(obj(it[0]).events) ? obj(it[0]).events : it) as unknown[];
        return evs.map(obj);
      })
      : undefined;
    return { jobs, pulseJobs, jobsRead: ok(jobs) ? jobs.data.length : 0, latest, snapJob, state, log };
  })();

  const stream = (async () => {
    if (!want.has('stream') && !want.has('health')) return undefined;
    if (want.has('stream')) progress('stream', 'reading');
    return Promise.all(groups.map(async (g) => {
      const [packs, routes, output, inputs] = await Promise.all([
        attempt(`/m/${g}/packs`, async () => items<Record<string, unknown>>(await r.get(`/m/${g}/packs`))),
        attempt(`/m/${g}/routes/default`, async () => items<{ routes?: Record<string, unknown>[] }>(await r.get(`/m/${g}/routes/default`))[0]?.routes ?? []),
        attempt(`/m/${g}/system/outputs/pulse_lake`, async () => {
          try { return items<Record<string, unknown>>(await r.get(`/m/${g}/system/outputs/pulse_lake`))[0] ?? null; }
          catch (e) { if (e instanceof ApiError && e.status === 404) return null; throw e; }
        }),
        want.has('stream') ? attempt(`/m/${g}/system/inputs`, async () => items<Record<string, unknown>>(await r.get(`/m/${g}/system/inputs`))) : Promise.resolve(undefined),
      ]);
      return { g, packs, routes, output, inputs };
    }));
  })();

  const [envR, so, sa, st] = await Promise.all([env, searchObjects, searchActivity, stream]);
  if (envR) put('env.json', { ...envR.v, requests: 0 });
  else put('env.json', EXCLUDED);

  /* search/* (objects) */
  const pulse = (xs: Record<string, unknown>[]) => xs.filter((x) => str(x.id).startsWith('pulse_') || /_pulse_/.test(str(x.id)));
  if (want.has('searchObjects')) {
    put('search/saved.json', ok(so.saved) ? { count: pulse(so.saved.data).length, items: pulse(so.saved.data) } : failure(so.saved));
    put('search/notifications.json', ok(so.notes) ? { count: pulse(so.notes.data).length, items: pulse(so.notes.data) } : failure(so.notes));
    // D4: id and type only — a target's config holds its URL, token or routing key.
    put('search/targets.json', ok(so.targets) ? { count: so.targets.data.length, items: so.targets.data.map((t) => ({ id: str(t.id), type: str(t.type) })) } : failure(so.targets));
    put('search/lookups.json', so.lookupList && !ok(so.lookupList) ? failure(so.lookupList) : {
      items: LOOKUP_IDS.map((id) => {
        const c = so.csv[id];
        if (!c) return { id, exists: false };
        if (!ok(c)) return { id, exists: true, ...failure(c) };
        const [header = [], ...rows] = parseCsv(c.data);
        return { id, exists: true, header, rows: rows.length, first: rows.slice(0, LOOKUP_ROWS).map((x) => Object.fromEntries(header.map((h, i) => [h, x[i] ?? '']))) };
      }),
    });
  } else for (const f of ['search/saved.json', 'search/notifications.json', 'search/targets.json', 'search/lookups.json', 'search/drift.json']) put(f, EXCLUDED);

  /* search/* (activity) */
  const stateRows = sa?.state && ok(sa.state) ? sa.state.data : [];
  if (want.has('searchActivity') && sa) {
    const since = nowMs - DAY_S * 1000;
    const recent = sa.pulseJobs.filter((j) => (msOf(j.timeCreated) ?? 0) >= since);
    put('search/jobs.json', ok(sa.jobs) ? {
      since: new Date(since).toISOString(), count: recent.length,
      items: recent.map((j) => {
        const s = obj(j.stats);
        const err = [j.error, j.errorMessage, s.error, j.statusMessage].find((x) => typeof x === 'string' && x);
        return {
          id: str(j.id), correlationId: str(j.correlationId), status: str(j.status),
          created: isoOf(j.timeCreated) ?? null, started: isoOf(j.timeStarted) ?? null, completed: isoOf(j.timeCompleted) ?? null,
          cpuS: num(j.cpuSeconds) ?? num(s.cpuSeconds) ?? num(j.cpuTime) ?? num(s.cpuTime) ?? null,
          ...(err ? { error: String(err).slice(0, 1000) } : {}),
        };
      }),
    } : failure(sa.jobs));
    put('search/notifications-log.json', !sa.log ? EXCLUDED : ok(sa.log) ? (() => {
      const evs = sa.log.data.map((e) => ({ time: e.time ?? e._time ?? null, channel: str(e.channel), message: str(e.message) })).filter((e) => isPulseChannel(e.channel));
      return { et: nowS - DAY_S, lt: nowS, count: evs.length, items: evs };
    })() : failure(sa.log));
    const byState: Record<string, number> = {}, bySource: Record<string, number> = {};
    for (const x of stateRows) {
      const s = str(x.state) || 'ok'; byState[s] = (byState[s] ?? 0) + 1;
      const src = `${str(x.worker_group)} / ${str(x.input)}`; bySource[src] = (bySource[src] ?? 0) + 1;
    }
    put('search/state.json', !sa.latest ? { job: null, note: `no completed ${sa.snapJob} job in the jobs list`, counts: { rows: 0 }, rows: [] }
      : sa.state && !ok(sa.state) ? { job: { id: str(sa.latest.id) }, ...failure(sa.state) }
      : { job: { id: str(sa.latest.id), correlationId: sa.snapJob, completed: isoOf(sa.latest.timeCompleted) ?? isoOf(sa.latest.timeCreated) ?? null },
        counts: { rows: stateRows.length, byState, bySource }, rows: stateRows.slice(0, STATE_ROWS) });
    progress('searchActivity', ok(sa.jobs) && (!sa.log || ok(sa.log)) && (!sa.state || ok(sa.state)) ? 'done' : 'partial');
  } else for (const f of ['search/jobs.json', 'search/notifications-log.json', 'search/state.json']) put(f, EXCLUDED);

  /* stream/<group>.json */
  const packVersion: Record<string, string | null> = {};
  let packsOk = true;
  for (const x of st ?? []) {
    if (ok(x.packs)) packVersion[x.g] = str(x.packs.data.find((p) => p.id === PACK_ID)?.version) || null; else packsOk = false;
  }
  if (want.has('stream')) {
    if (!groups.length) put('stream/none.json', { note: 'no watched group: no deployments/<group> record in the app KV' });
    let partial = false;
    for (const x of st ?? []) {
      const rec = obj(kvVal[`deployments/${x.g}`]);
      const routes = ok(x.routes) ? x.routes.data : null;
      const idx = routes ? routes.findIndex((rt) => rt.id === ROUTE_ID) : -1;
      if ([x.packs, x.routes, x.output, x.inputs].some((p) => p && !('data' in p))) partial = true;
      put(`stream/${x.g}.json`, {
        group: x.g,
        deployment: kvErr[`deployments/${x.g}`] ? failure(kvErr[`deployments/${x.g}`]) : rec,
        pack: ok(x.packs) ? (packVersion[x.g] ? { id: PACK_ID, version: packVersion[x.g], bundled: PACK_VERSION } : null) : failure(x.packs),
        route: !routes ? failure(x.routes as Failure) : idx < 0 ? null
          : { index: idx, of: routes.length, ...pick(routes[idx], ['id', 'name', 'final', 'disabled', 'filter', 'pipeline', 'output']) },
        output: ok(x.output) ? (x.output.data ? pick(x.output.data, ['id', 'type', 'destPath', 'format', 'disabled', 'pipeline', 'systemFields']) : null) : failure(x.output),
        inputs: !x.inputs ? null : ok(x.inputs) ? x.inputs.data.map((i) => ({ id: str(i.id), type: str(i.type), disabled: !!i.disabled })) : failure(x.inputs),
      });
    }
    progress('stream', partial ? 'partial' : 'done');
  } else for (const g of groups) put(`stream/${g}.json`, EXCLUDED);

  /* search/drift.json: what this version writes vs what is installed (spec 043 §3 / 059), from the reads above. */
  let drift: DriftRow[] | null = null;
  if (want.has('searchObjects')) {
    if (ok(so.saved)) {
      const extra: ExtraRead = {
        notifications: ok(so.notes) ? (so.notes.data as { id: string }[]) : null,
        targetTypes: ok(so.targets) ? Object.fromEntries(so.targets.data.map((t) => [str(t.id), str(t.type)])) : null,
        lookups: so.lookupList && ok(so.lookupList) && Object.values(so.csv).every(ok)
          ? Object.fromEntries(Object.entries(so.csv).map(([id, c]) => [id, (c as { data: string }).data])) : null,
        sources: Object.keys(kvErr).some((k) => ['overrides', 'inventory', 'clusters', 'policies/classify', 'maintenance'].includes(k)) ? null : {
          overrides: (kvVal.overrides ?? []) as never, inventory: (kvVal.inventory ?? {}) as never, clusters: (kvVal.clusters ?? {}) as never,
          rules: (kvVal['policies/classify'] ?? []) as never, windows: (kvVal.maintenance ?? []) as never,
        },
      };
      try { drift = driftOf(settings, so.saved.data as { id: string }[], manifest, extra, nowMs); }
      catch (e) { put('search/drift.json', { error: `drift not computed: ${errText(e)}` }); }
      if (drift) put('search/drift.json', {
        manifest: manifest ? { app: manifest.app, at: manifest.at, load: manifest.load } : null,
        outdated: drift.filter((d) => OUTDATED_STATUSES.includes(d.status)).length,
        notChecked: [extra.notifications ? null : 'notifications', extra.lookups ? null : 'lookups'].filter(Boolean),
        rows: drift,
      });
    } else put('search/drift.json', { error: `drift not computed: the saved searches were not read (${so.saved.error})` });
    progress('searchObjects', [so.saved, so.notes, so.targets, so.lookupList].every((x) => !x || 'data' in x) && Object.values(so.csv).every(ok) && drift ? 'done' : 'partial');
  }

  /* health.json: as Setup builds it — watched groups from deployments/<group>, the pack per group, the snapshot, the
     settings and the incident link (so search.version runs). The reads are the memoized ones above. */
  let checks: HealthCheck[] | null = null;
  let healthInput: HealthInput | null = null;
  // Spec 063 D5: the mode pulse_state is deployed in (its query), and the rollup_ok of its latest run (the state rows).
  const stateQuery = ok(so.saved) ? str(so.saved.data.find((x) => x.id === 'pulse_state')?.query) : '';
  const stateMode: 'rollup' | 'raw' | undefined = stateQuery ? (readsRollup(stateQuery, settings.dataset) ? 'rollup' : 'raw') : undefined;
  const stateOk = stateMode === 'rollup' ? latestRollupOk(stateRows) : undefined;
  if (want.has('health')) {
    progress('health', 'reading');
    try {
      const snapshot = sa?.state && ok(sa.state)
        ? healthSnapshot({ stateSource: 'snapshot', rollupOk: stateOk, fleet: stateRows.map((x) => ({ group: str(x.worker_group), input: str(x.input), asset: str(x.asset), key_src: str(x.key_src) || undefined, last_seen: num(x.last_seen) ?? (Number(x.last_seen) || 0) })) })
        : undefined;
      r.note(1); // loadSearchManifest reads deployments/search itself (kvGet), outside the memoized reader
      healthInput = await loadHealthInput({
        nowMs, groups: watchedHealthGroups(groups, records), bundledPackVersion: PACK_VERSION, packs: st && packsOk ? packVersion : undefined,
        snapshot, load: settings.searchLoad, rollCall: settings.rollCall, rollupMode: stateMode ? stateMode === 'rollup' : effectiveRollup(settings) !== 'off',
        ...(opts.rollupReadyAtS !== undefined ? { rollupReadyAtMs: opts.rollupReadyAtS * 1000 } : {}),
        targets: settings.notify?.targets ?? [], routeTargets: (settings.notify?.routes ?? []).flatMap((x) => x.targets), email: settings.notify?.email ?? '',
        settings, link: { origin: hostOrigin(), base: typeof window !== 'undefined' ? window.CRIBL_BASE_PATH : undefined },
      }, r.get);
      checks = healthChecks(healthInput);
      put('health.json', { summary: summarize(checks), checks, input: healthInput });
      progress('health', 'done');
    } catch (e) {
      put('health.json', { error: `health check not built: ${errText(e)}` });
      progress('health', 'failed');
    }
  } else put('health.json', EXCLUDED);

  /* client/errors.json */
  if (want.has('client')) { put('client/errors.json', { max: 50, count: errorsAtStart.length, items: errorsAtStart }); progress('client', 'done'); }
  else put('client/errors.json', EXCLUDED);

  const requests = r.count();
  if (envR) out.set('env.json', { ...envR.v, requests });

  /* summary.md, README.md, AI-TRIAGE.md */
  const summary = summaryMd({
    generatedAt, org: orgName(), criblVersion: envR?.criblVersion ?? '', mode: hostMode(), manifest, settings, groups, allGroups: allGroups.length, records, packVersion,
    checks, drift, saved: ok(so.saved) ? so.saved.data : null, sa, stateRows, privacy: { hideEmails, hideNames }, requests,
    runs: { last: kvVal['runs/last'], prev: kvVal['runs/prev'], kept: want.has('kv') },
    rollup: { state: stateMode, ok: stateOk, readyAtS: opts.rollupReadyAtS },
    installed: ok(so.saved) ? installedLoad(savedStatusOf(settings, so.saved.data as never)) : null,
  });
  const excluded = DIAG_SECTIONS.filter((s) => !want.has(s.id)).map((s) => s.label);
  const files: DiagFile[] = [
    { name: 'README.md', data: readmeMd({ generatedAt, appVersion: APP_VERSION, appId: APP_ID, org: orgName(), privacy: { hideEmails, hideNames }, requests, excluded, failed }) },
    { name: 'AI-TRIAGE.md', data: aiTriageMd({ appVersion: APP_VERSION, privacy: { hideEmails, hideNames } }) },
    { name: 'summary.md', data: summary },
    ...[...out].map(([name, v]) => ({ name, data: json(v) })),
  ];

  /* D4: the privacy pass, over every file. Emails first, then names (an email never carries a hash). */
  let hide = (t: string) => t;
  if (hideNames) {
    const names = new Set<string>();
    const keep = new Set<string>([...groups, ...STATE_WORDS, settings.dataset, ...ROLLUP_SUFFIXES.map((x) => `${settings.dataset}${x}`)]);
    for (const x of stateRows) {
      for (const k of ['asset', 'host', 'hostname', 'sender', 'src_host', 'source_host']) if (x[k]) names.add(str(x[k]));
      keep.add(str(x.input)); keep.add(str(x.input).split(':').slice(1).join(':')); keep.add(str(x.worker_group));
    }
    for (const k of Object.keys(obj(kvVal.inventory))) names.add(k);
    for (const o of Array.isArray(kvVal.overrides) ? kvVal.overrides : []) if (obj(o).asset) names.add(str(obj(o).asset));
    for (const c of Object.values(so.csv)) if (ok(c)) {
      const [h = [], ...rows] = parseCsv(c.data);
      const ai = h.indexOf('asset');
      if (ai >= 0) for (const row of rows) if (row[ai]) names.add(row[ai]);
    }
    for (const x of st ?? []) if (x.inputs && ok(x.inputs)) for (const i of x.inputs.data) { keep.add(str(i.id)); keep.add(`${str(i.type)}:${str(i.id)}`); }
    hide = nameHasher(names, newSalt(), keep).hide;
  }
  const priv = (t: string) => hide(hideEmails ? maskEmails(t) : t);
  const final = files.map((f) => ({ name: f.name, data: typeof f.data === 'string' ? priv(f.data) : f.data }));
  return { files: final, summary: priv(summary), requests, org: orgName(), generatedAt };
}

/* ---------- summary.md ---------- */

const STATUS: Record<string, string> = { ok: 'OK', warn: 'Warning', fail: 'Problem', unknown: 'Not checked' };
const cell = (s: unknown) => str(s).replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');

/** Spec 063 D5: raw or rollup (what pulse_state reads, the setting and the record), rollup_ok, the warm-up end. */
function modeCell(a: { settings: AppSettings; manifest: SearchDeployment | null; generatedAt: string; rollup?: { state?: 'rollup' | 'raw'; ok?: boolean; readyAtS?: number } }): string {
  const r = a.rollup ?? {};
  const parts = [`pulse_state reads ${r.state ?? 'unknown (not read)'}`, `Rollup setting ${effectiveRollup(a.settings)}`,
    `recorded ${a.manifest?.rollupMode ?? 'none'}`];
  if (r.state === 'rollup') parts.push(`rollup_ok ${r.ok === undefined ? 'unknown' : r.ok}${r.ok === false ? ' (alerts paused: the ledgers skip these rows)' : ''}`);
  const nowS = Date.parse(a.generatedAt) / 1000;
  parts.push(r.readyAtS === undefined ? 'warm-up end not known here' : r.readyAtS > nowS ? `warm-up ends ${utcMinute(r.readyAtS * 1000)} UTC` : `warmed up (since ${utcMinute(r.readyAtS * 1000)} UTC)`);
  return cell(parts.join('; '));
}

function summaryMd(a: {
  generatedAt: string; org: string; criblVersion: string; mode: string; manifest: SearchDeployment | null; settings: AppSettings;
  groups: string[]; allGroups: number; records: Record<string, unknown>[]; packVersion: Record<string, string | null>; checks: HealthCheck[] | null;
  drift: DriftRow[] | null; saved: Record<string, unknown>[] | null; requests: number; installed: string | null;
  sa: { pulseJobs: Record<string, unknown>[]; jobsRead: number; log?: Res<Record<string, unknown>[]>; latest?: Record<string, unknown>; snapJob: string } | undefined;
  stateRows: Record<string, unknown>[]; privacy: { hideEmails: boolean; hideNames: boolean };
  runs?: { last: unknown; prev: unknown; kept: boolean };
  /** Spec 063 D5: what pulse_state reads, its latest rollup_ok, and the warm-up end the page passed in. */
  rollup?: { state?: 'rollup' | 'raw'; ok?: boolean; readyAtS?: number };
}): string {
  const L: string[] = [];
  const nowMs = Date.parse(a.generatedAt);
  L.push(`# Pulse diagnostics — ${a.org} — ${a.generatedAt.slice(0, 16).replace('T', ' ')} UTC`, '');
  const m = a.manifest;
  const groupLine = a.groups.length ? a.groups.map((g) => {
    const rec = a.records.find((x) => x.group === g) ?? {};
    const pv = a.packVersion[g];
    return `${g} (pack ${pv ?? (g in a.packVersion ? 'not installed' : '?')}${rec.app ? `, deployed by Pulse ${str(rec.app)}` : ''})`;
  }).join(', ') : 'none';
  L.push('| | |', '|---|---|',
    `| Pulse running | ${APP_VERSION} (${APP_ID}) |`,
    `| Search deployed by | ${m ? `Pulse ${m.app}${m.at ? ` on ${m.at.slice(0, 16).replace('T', ' ')} UTC` : ''}, load ${m.load}` : 'no deployments/search record'} |`,
    `| Cribl | ${a.criblVersion || 'unknown'} |`,
    `| Refresh period | settings: ${a.settings.searchLoad}; installed: ${a.installed ?? 'unknown'} |`,
    `| Watched groups | ${cell(groupLine)}${a.allGroups > a.groups.length ? ` (the first ${a.groups.length} of ${a.allGroups}; the others were not read)` : ''} |`,
    `| Bundled pack | ${PACK_ID} ${PACK_VERSION} |`,
    `| Host | ${a.mode} |`,
    `| Mode | ${modeCell(a)} |`,
    `| Privacy | Hide email addresses ${a.privacy.hideEmails ? 'on' : 'off'} · Hide sender and host names ${a.privacy.hideNames ? 'on' : 'off'} |`,
    `| Reads | ${a.requests} requests, GET only (plus the KV key list) |`, '');

  // Spec 062 D3: the last two deploy runs (app KV runs/last, runs/prev), the failed steps with their error.
  L.push('## Last deploys', '');
  if (a.runs && !a.runs.kept) L.push('Left out (the App settings and records section was not kept).');
  else {
    const runs = [['Last', a.runs?.last], ['Previous', a.runs?.prev]] as const;
    const kept = runs.filter(([, v]) => isRunLog(v));
    if (!kept.length) L.push('No deploy run is kept yet (app KV runs/last is empty).');
    for (const [label, v] of kept) {
      const log = v as RunLog;
      const st = log.steps;
      const count = (s: string) => st.filter((x) => x.status === s).length;
      L.push(`- **${label}** (${cell(log.trigger ?? 'deploy')}, Pulse ${cell(log.app)}): ${cell(lastDeployLine(log, nowMs).replace(/^Last deploy /, ''))} · ${st.length} steps: ${count('done')} done, ${count('failed')} failed, ${count('skipped')} skipped${count('waiting') + count('running') + count('not run') ? `, ${count('waiting') + count('running') + count('not run')} not run` : ''}`);
      const bad = st.filter((x) => x.status === 'failed');
      if (bad.length) {
        L.push('', '  | Step | Request | HTTP | Error |', '  |---|---|---|---|');
        for (const x of bad.slice(0, 10)) L.push(`  | ${cell(x.id)} | ${cell([x.err?.method, x.err?.path].filter(Boolean).join(' '))} | ${x.err?.status ?? ''} | ${cell((x.err?.message ?? x.msg ?? '').slice(0, 200))} |`);
        L.push('');
      }
    }
    if (kept.length) L.push('', 'Every step, its duration and the response bodies of failed requests: kv/runs.json.');
  }
  L.push('');

  if (a.checks) {
    const s = summarize(a.checks);
    L.push(`## Health — ${s.problems} problem${s.problems === 1 ? '' : 's'}, ${s.warnings} warning${s.warnings === 1 ? '' : 's'}`, '',
      '| Status | Checked | Found | Fix |', '|---|---|---|---|');
    const order = { fail: 0, warn: 1, unknown: 2, ok: 3 } as Record<string, number>;
    for (const c of [...a.checks].sort((x, y) => order[x.status] - order[y.status])) L.push(`| ${STATUS[c.status]} | ${cell(c.title)} | ${cell(c.detail)} | ${cell(c.fix?.label ?? '')} |`);
    L.push('');
  } else L.push('## Health', '', 'Not built (see health.json).', '');

  L.push('## Outdated Search objects', '');
  if (!a.drift) L.push('Not computed (see search/drift.json).');
  else {
    const od = a.drift.filter((d) => OUTDATED_STATUSES.includes(d.status));
    if (!od.length) L.push('None: every Pulse search object matches what this version writes.');
    else L.push('| Kind | Id | Status | Fields that differ |', '|---|---|---|---|', ...od.map((d) => `| ${d.kind} | ${d.id} | ${d.status} | ${cell(d.fields.map((f) => f.name).join(', '))} |`));
  }
  L.push('');

  L.push('## Failed or late jobs (24 h)', '');
  if (!a.sa) L.push('Not read.');
  else {
    const since = nowMs - DAY_S * 1000;
    const recent = a.sa.pulseJobs.filter((j) => (msOf(j.timeCreated) ?? 0) >= since);
    const bad = recent.filter((j) => str(j.status) === 'failed');
    const lastOf = (id: string) => recent.filter((j) => str(j.correlationId) === id).reduce<number | undefined>((x, j) => Math.max(x ?? 0, msOf(j.timeCreated) ?? 0), undefined);
    const late = (a.saved ?? []).filter((s) => str(s.id).startsWith('pulse_') && obj(s.schedule).enabled && lastOf(str(s.id)) === undefined).map((s) => str(s.id));
    const capped = a.sa.jobsRead >= JOBS_LIMIT * JOBS_MAX_PAGES;
    L.push(`${recent.length} Pulse job${recent.length === 1 ? '' : 's'} in 24 h, ${bad.length} failed${capped ? ` (the jobs list was read up to ${a.sa.jobsRead} jobs; older runs were not read)` : ''}.`);
    if (bad.length) {
      L.push('', '| Created | Search | Error |', '|---|---|---|');
      for (const j of bad.slice(0, 15)) {
        const err = [j.error, j.errorMessage, obj(j.stats).error, j.statusMessage].find((x) => typeof x === 'string' && x);
        L.push(`| ${isoOf(j.timeCreated) ?? ''} | ${str(j.correlationId)} | ${cell(str(err).slice(0, 200))} |`);
      }
    }
    if (late.length) L.push('', `Enabled, but no run in 24 h: ${late.join(', ')}.`);
  }
  L.push('');

  L.push('## Last 10 Pulse notifications (24 h)', '');
  const log = a.sa?.log;
  if (!log) L.push('Not read.');
  else if (!ok(log)) L.push(`Not read: ${log.forbidden ? `forbidden (${log.forbidden})` : log.error}.`);
  else {
    const evs = log.data.map((e) => ({ t: e.time ?? e._time, ms: msOf(e.time ?? e._time) ?? 0, ch: str(e.channel), msg: str(e.message) }))
      .filter((e) => isPulseChannel(e.ch)).sort((x, y) => y.ms - x.ms).slice(0, 10);
    if (!evs.length) L.push('None in the last 24 h.');
    else {
      L.push('| Time | Channel | Message |', '|---|---|---|');
      for (const e of evs) L.push(`| ${isoOf(e.t) ?? str(e.t)} | ${e.ch} | ${cell(e.msg.slice(0, 220))}${looksEmpty(e.msg) ? ' **(fields look empty)**' : ''} |`);
    }
  }
  L.push('');

  L.push(`## Snapshot (${a.sa?.snapJob ?? 'pulse_state'})`, '');
  if (!a.sa?.latest) L.push('No completed snapshot job in the jobs list.');
  else {
    const by: Record<string, number> = {};
    let newest = 0;
    for (const x of a.stateRows) { const s = str(x.state) || 'ok'; by[s] = (by[s] ?? 0) + 1; newest = Math.max(newest, num(x.last_seen) ?? 0); }
    const sources = new Set(a.stateRows.map((x) => `${str(x.worker_group)} / ${str(x.input)}`)).size;
    L.push(`Run ${isoOf(a.sa.latest.timeCompleted) ?? isoOf(a.sa.latest.timeCreated) ?? '?'}: ${a.stateRows.length} senders on ${sources} sources${a.stateRows.length >= STATE_ROWS ? ` (first ${STATE_ROWS} rows read)` : ''}.`);
    if (Object.keys(by).length) L.push(`By state: ${Object.entries(by).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} ${n}`).join(', ')}.`);
    if (newest) L.push(`Newest heartbeat: ${new Date(newest * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC (${Math.round((nowMs - newest * 1000) / 60000)} min before the bundle).`);
  }
  L.push('', 'Open AI-TRIAGE.md for the triage order and the known platform behaviours.', '');
  return L.join('\n');
}
