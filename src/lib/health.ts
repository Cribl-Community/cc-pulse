// Spec 044 §4: the health check. Pure — no network, no React; the clock is an input (nowMs).
import { cadenceOf, recommendLoad, discoveryFromCensus, recommendRefresh, refreshVerdict, type SearchLoad, type SavedId } from './cadence';
import { sourceIdentity } from './identity';
import { utcMinute } from './rollup';
import { CENSUS_TTL_S, type CensusRow } from './census';
import type { Input } from './api';
import { isQuickConnect } from './quickConnect';

export type HealthStatus = 'ok' | 'warn' | 'fail' | 'unknown';
export type HealthLane = 'stream' | 'lake' | 'search' | 'alerts' | 'identity';
export type HealthCheck = { id: string; lane: HealthLane; status: HealthStatus; title: string; detail: string; fix?: { label: string; to: string } };

/** One input slot: data, a 403 (names the policies.yml path), or a failed GET. */
export type Slot<T> = { data: T } | { forbidden: string } | { error: string };

export type HealthInput = {
  nowMs: number;
  /** Watched Stream groups; `deployed` = Pulse has a deployment record for the group. */
  groups?: { id: string; deployed: boolean }[];
  bundledPackVersion?: string;
  /** Per group: the installed pack version, or null when not installed. */
  packs?: Slot<Record<string, string | null>>;
  /** Per group: routes in order (GET /m/<g>/routes/default). */
  routes?: Record<string, Slot<{ id: string; disabled?: boolean; final?: boolean }[]>>;
  /** Per group: the pulse_lake destination, or null when missing. */
  dests?: Record<string, Slot<{ dataset?: string } | null>>;
  /** Spec 086: per group, its inputs (GET /m/<g>/system/inputs), for stream.quickconnect. */
  inputs?: Record<string, Slot<Input[]>>;
  datasets?: Slot<string[]>;
  rollupMode?: boolean;
  /** The snapshot Overview reads; missing = no snapshot yet. */
  snapshot?: { newestHeartbeatMs: number | null; rollupOk?: boolean; sources: { name: string; assets: { asset: string; key_src?: string }[] }[] };
  load?: SearchLoad;
  /** The roll-call hour and time zone (settings.rollCall); hourly and daily crons depend on it. Missing = 06:00 UTC. */
  rollCall?: { hour: number; tz: string };
  saved?: Slot<{ id: string; enabled: boolean; cron: string }[]>;
  /** id (spec 078): the search job id, when the jobs list carries it; a failed run's check links to its Drawer. */
  jobs?: Slot<{ id?: string; correlationId: string; status: string; timeCreated: number }[]>;
  /** notify.targets from settings and the targets named by routes. */
  targets?: string[];
  routeTargets?: string[];
  /** settings.notify.email: recipients sent through system_email (spec 058). Non-empty = an alert channel. */
  email?: string;
  existingTargets?: Slot<string[]>;
  /** Spec 059: the Search deployment record (app KV deployments/search): the Pulse version that wrote it and when.
   *  null = no record. Absent = not asked (no search.version check). */
  searchDeploy?: Slot<{ app?: string; at?: string; partial?: boolean; failedAt?: string; failedMsg?: string } | null>;
  /** The running Pulse version (APP_VERSION), compared with searchDeploy.app. */
  appVersion?: string;
  /** Spec 059: how many Pulse searches, notifications and lookups differ from what this version writes (the derived
   *  route searches included). Absent = not computed. */
  searchOutdated?: Slot<number>;
  /** Spec 063 D3: when the rollup is a lookback old, so rollup_ok holds again (the warm-up end, epoch ms). Absent = not known. */
  rollupReadyAtMs?: number;
  /** Spec 078: the sender census by source (census/latest). Absent or empty = no fleet-size check. */
  census?: Parameters<typeof recommendLoad>[0];
  /** When the census was counted (census/latest `at`, epoch ms). A census CENSUS_TTL_S old or older is not used (D1:
   *  reused for 1 h), so no fleet-size row; the row names the time it was counted. Absent = not known. */
  censusAt?: number;
  /** The rows the census was counted from: they give the fanout (heartbeats per sender per minute). Absent = fanout 0. */
  censusRows?: CensusRow[];
};

/** D1: a census counted at `at` is still usable at `nowMs` (younger than CENSUS_TTL_S). Unknown `at` = usable. */
export function censusFresh(at: number | undefined, nowMs: number): boolean {
  return at === undefined || nowMs - at < CENSUS_TTL_S * 1000;
}

/** Spec 063 D3: the fix of a pause: Settings → Rollup: Off, then Deploy Search. */
export const PAUSE_FIX = { label: 'Set Rollup to Off', to: '/settings/general' };
/** Spec 063 D3: the alerts.paused text (also the Overview's line). A known warm-up end in the future names it. */
export function pausedDetail(nowMs: number, readyAtMs?: number): string {
  const how = 'Switch to raw data to alert now: Settings → Rollup: Off, then Deploy Search.';
  return readyAtMs !== undefined && readyAtMs > nowMs
    ? `Alerts are paused until ${utcMinute(readyAtMs)} UTC while the rollup fills (it needs 24 h of data). ${how}`
    : `Alerts are paused: pulse_state reads the rollup and writes rollup_ok = false, so no incident opens or resolves. ${how}`;
}
/** Spec 063 D3: the summary bar's short form. */
export function pausedShort(nowMs: number, readyAtMs?: number): string {
  return readyAtMs !== undefined && readyAtMs > nowMs ? `alerts paused until ${utcMinute(readyAtMs)} UTC` : 'alerts paused';
}

const SETUP = '/settings/setup';
/** Spec 078 D7: the fix of a failed-job check opens that run's Drawer on Settings → Health (?job=<id>). */
export const runFix = (jobId: string) => ({ label: 'See why', to: `/settings/health?job=${encodeURIComponent(jobId)}` });
const mk = (id: string, lane: HealthLane, title: string, status: HealthStatus, detail: string, fix?: { label: string; to: string }): HealthCheck =>
  ({ id, lane, status, title, detail, ...(fix ? { fix } : {}) });
const unknown = (id: string, lane: HealthLane, title: string, why: string) => mk(id, lane, title, 'unknown', `Not checked: ${why}`);
const why = (s: { forbidden: string } | { error: string }) =>
  'forbidden' in s ? `access denied (403). Add "GET ${s.forbidden}" to config/policies.yml.` : `the request failed (${s.error}).`;
const min = (ms: number) => Math.round(ms / 60000);

const DATASET = 'pulse_metrics';
const ROLLUP = 'pulse_metrics_5m';

/** Spec 086 D6: a group whose enabled sources use QuickConnect (they bypass Routes, so Pulse never sees them). Never fail. */
export function quickConnectCheck(group: string, slot: Slot<Input[]> | undefined): HealthCheck {
  const id = `stream.quickconnect.${group}`, t = `QuickConnect on ${group}`;
  if (!slot) return unknown(id, 'stream', t, 'the inputs are not loaded.');
  if (!('data' in slot)) return unknown(id, 'stream', t, why(slot));
  const ids = slot.data.filter((i) => !i.disabled && isQuickConnect(i)).map((i) => `${i.type}:${i.id}`);
  if (!ids.length) return mk(id, 'stream', t, 'ok', `No source on ${group} uses QuickConnect.`);
  const list = ids.length > 3 ? `${ids.slice(0, 3).join(', ')} …and ${ids.length - 3} more.` : `${ids.join(', ')}.`;
  const head = ids.length === 1 ? `1 source on ${group} uses QuickConnect and bypasses` : `${ids.length} sources on ${group} use QuickConnect and bypass`;
  return mk(id, 'stream', t, 'warn', `${head} Routes: ${list}`, { label: 'Open sources', to: `/settings/setup?sourcesOf=${group}` });
}

export function healthChecks(input: HealthInput): HealthCheck[] {
  const out: HealthCheck[] = [];
  const groups = input.groups ?? [];

  // ---- stream
  for (const g of groups) {
    const sfx = `.${g.id}`;
    const t = `Pack on ${g.id}`;
    if (!input.packs) out.push(unknown('stream.pack' + sfx, 'stream', t, 'the pack list is not loaded.'));
    else if (!('data' in input.packs)) out.push(unknown('stream.pack' + sfx, 'stream', t, why(input.packs)));
    else {
      const v = input.packs.data[g.id] ?? null;
      if (v === null) out.push(g.deployed
        ? mk('stream.pack' + sfx, 'stream', t, 'fail', `Pack cribl-pulse is not installed on ${g.id}, which has a deployment record.`, { label: 'Deploy from Setup', to: SETUP })
        : mk('stream.pack' + sfx, 'stream', t, 'ok', `Not deployed to ${g.id} yet.`));
      else if (input.bundledPackVersion && v !== input.bundledPackVersion)
        out.push(mk('stream.pack' + sfx, 'stream', t, 'warn', `Version ${v} is installed; ${input.bundledPackVersion} is bundled.`, { label: 'Deploy to upgrade', to: SETUP }));
      else out.push(mk('stream.pack' + sfx, 'stream', t, 'ok', `Pack cribl-pulse ${v} is installed.`));
    }
  }
  for (const g of groups) {
    const id = `stream.route.${g.id}`, t = `Route on ${g.id}`, s = input.routes?.[g.id];
    // Like stream.pack: a group with no deployment record is not watched, so a missing route is not a problem.
    if (!g.deployed) out.push(mk(id, 'stream', t, 'ok', `Not deployed to ${g.id} yet.`));
    else if (!s) out.push(unknown(id, 'stream', t, 'the routes are not loaded.'));
    else if (!('data' in s)) out.push(unknown(id, 'stream', t, why(s)));
    else {
      const i = s.data.findIndex((r) => r.id === 'pulse_observer');
      const fix = { label: 'Deploy from Setup', to: SETUP };
      if (i < 0) out.push(mk(id, 'stream', t, 'fail', `Route pulse_observer is missing on ${g.id}.`, fix));
      else if (s.data[i].disabled) out.push(mk(id, 'stream', t, 'fail', `Route pulse_observer is disabled on ${g.id}.`, fix));
      else if (i !== 0) out.push(mk(id, 'stream', t, 'warn', `Route pulse_observer is not the first route on ${g.id}.`, fix));
      else if (s.data[i].final !== false) out.push(mk(id, 'stream', t, 'warn', `Route pulse_observer is final on ${g.id}; it should pass events on.`, fix));
      else out.push(mk(id, 'stream', t, 'ok', `Route pulse_observer is first, enabled and not final on ${g.id}.`));
    }
  }
  for (const g of groups) {
    const id = `stream.dest.${g.id}`, t = `Destination on ${g.id}`, s = input.dests?.[g.id];
    if (!g.deployed) out.push(mk(id, 'stream', t, 'ok', `Not deployed to ${g.id} yet.`));
    else if (!s) out.push(unknown(id, 'stream', t, 'the destination is not loaded.'));
    else if (!('data' in s)) out.push(unknown(id, 'stream', t, why(s)));
    else if (!s.data) out.push(mk(id, 'stream', t, 'fail', `Destination pulse_lake is missing on ${g.id}.`, { label: 'Deploy from Setup', to: SETUP }));
    else if (s.data.dataset !== DATASET) out.push(mk(id, 'stream', t, 'fail', `Destination pulse_lake points at ${s.data.dataset ?? 'no dataset'}, not ${DATASET}.`, { label: 'Deploy from Setup', to: SETUP }));
    else out.push(mk(id, 'stream', t, 'ok', `Destination pulse_lake writes to ${DATASET}.`));
  }

  for (const g of groups) if (g.deployed) out.push(quickConnectCheck(g.id, input.inputs?.[g.id]));

  // ---- lake
  {
    const id = 'lake.dataset', t = 'Lake datasets', s = input.datasets;
    if (!s) out.push(unknown(id, 'lake', t, 'the datasets are not loaded.'));
    else if (!('data' in s)) out.push(unknown(id, 'lake', t, why(s)));
    else if (!s.data.includes(DATASET)) out.push(mk(id, 'lake', t, 'fail', `Dataset ${DATASET} is missing.`, { label: 'Open Setup', to: SETUP }));
    else if (input.rollupMode && !s.data.includes(ROLLUP)) out.push(mk(id, 'lake', t, 'warn', `Dataset ${ROLLUP} is missing while rollup mode is on.`, { label: 'Open Setup', to: SETUP }));
    else out.push(mk(id, 'lake', t, 'ok', `${DATASET}${s.data.includes(ROLLUP) ? ` and ${ROLLUP}` : ''} exist.`));
  }
  {
    const id = 'lake.fresh', t = 'Newest heartbeat', sn = input.snapshot;
    // Spec 062 D6: with no heartbeat to read, a snapshot search that failed or is still running is the reason, not
    // a missing heartbeat (search.state reports the run itself).
    const job = cadenceOf(input.load ?? 'standard', input.rollCall).snapshotJob;
    const runs = input.jobs && 'data' in input.jobs ? input.jobs.data.filter((j) => j.correlationId === job) : [];
    const newest = runs.reduce<typeof runs[number] | null>((a, j) => (!a || j.timeCreated > a.timeCreated ? j : a), null);
    const stuck = newest && (newest.status === 'failed' || newest.status === 'running') && (!sn || sn.newestHeartbeatMs == null) ? newest : null;
    if (stuck) {
      const at = Number.isFinite(stuck.timeCreated) ? ` (${new Date(stuck.timeCreated).toISOString().slice(11, 16)} UTC)` : '';
      if (stuck.status === 'failed') {
        const d = `Not checked: the last ${job} run failed${at}, so there is no snapshot to read.`;
        out.push(mk(id, 'lake', t, 'unknown', d, stuck.id ? runFix(stuck.id) : undefined));
      } else out.push(unknown(id, 'lake', t, `the last ${job} run is still running${at}, so there is no snapshot to read yet.`));
    } else if (!sn) out.push(unknown(id, 'lake', t, 'no snapshot yet.'));
    else if (sn.newestHeartbeatMs == null) {
      out.push(groups.some((g) => g.deployed)
        ? mk(id, 'lake', t, 'fail', 'No heartbeat has arrived although groups are deployed.', { label: 'Open Setup', to: SETUP })
        : mk(id, 'lake', t, 'ok', 'No heartbeat yet; nothing is deployed.'));
    } else {
      const age = min(input.nowMs - sn.newestHeartbeatMs), ms = input.nowMs - sn.newestHeartbeatMs;
      const status: HealthStatus = ms < 10 * 60000 ? 'ok' : ms <= 30 * 60000 ? 'warn' : 'fail';
      out.push(mk(id, 'lake', t, status, `The newest heartbeat is ${age} min old.`, status === 'ok' ? undefined : { label: 'Open Setup', to: SETUP }));
    }
  }

  // ---- search
  const load = input.load ?? 'standard';
  // Same cadence the deploy installs (deploy.ts: cadenceOf(load, s.rollCall)), so the expected crons match it.
  const cad = cadenceOf(load, input.rollCall);
  // Spec 059: the version the Search objects were deployed by, and whether they match what this version writes. A
  // redeploy with no group ticked rewrites them and the record, so the fix is Setup → Deploy with Search only.
  if (input.searchDeploy) {
    const id = 'search.version', t = 'Search version', d = input.searchDeploy, o = input.searchOutdated;
    const fix = { label: 'Deploy Search from Setup', to: SETUP };
    if (!('data' in d)) out.push(unknown(id, 'search', t, why(d)));
    else if (!d.data) out.push(mk(id, 'search', t, 'warn', 'No Search deployment is recorded: deploy Search from Setup (no group needs ticking).', fix));
    else {
      const rec = d.data, running = input.appVersion;
      const when = rec.at ? ` on ${rec.at.slice(0, 16).replace('T', ' ')} UTC` : '';
      const n = o && 'data' in o ? o.data : undefined;
      const older = !!running && !!rec.app && rec.app !== running;
      const parts: string[] = [];
      const differ = n ? `${n} Pulse ${n === 1 ? 'search object differs' : 'search objects differ'} from what this version writes.` : '';
      // Spec 062 D4: the record of a deploy that stopped on a failed step names the step and its error.
      if (rec.partial) {
        const at = rec.at ? `, ${rec.at.slice(0, 16).replace('T', ' ')} UTC` : '';
        const head = `The last Search deploy (${rec.app ?? '?'}${at}) failed at ${rec.failedAt ?? 'a step'}${rec.failedMsg ? `: ${rec.failedMsg}` : ''}.`;
        out.push(mk(id, 'search', t, 'warn', `${head}${differ ? ` ${differ}` : ''} Retry it from Setup.`, fix));
      } else {
      if (older) parts.push(`Deployed by Pulse ${rec.app}${when}; this is Pulse ${running}.`);
      if (differ) parts.push(differ);
      if (parts.length) out.push(mk(id, 'search', t, 'warn', older && n === 0
        ? `${parts.join(' ')} Nothing differs: a Search deploy from Setup (no group needs ticking) only records the new version.`
        : `${parts.join(' ')} Redeploy Search from Setup (no group needs ticking).`, fix));
      else if (o && !('data' in o)) out.push(unknown(id, 'search', t, why(o)));
      else out.push(mk(id, 'search', t, 'ok', `Deployed by Pulse ${rec.app ?? '?'}${when}${n === 0 ? '; every search matches this version' : ''}.`));
      }
    }
  }
  {
    const id = 'search.saved', t = 'Saved searches', s = input.saved;
    if (!s) out.push(unknown(id, 'search', t, 'the saved searches are not loaded.'));
    else if (!('data' in s)) out.push(unknown(id, 'search', t, why(s)));
    else {
      const bad: string[] = [], late: string[] = [];
      for (const [sid, cron] of Object.entries(cad.crons) as [SavedId, string | null][]) {
        // pulse_seen is not published yet (spec 084 D11b, a later feature); expect it once it is.
        if (!cron || sid === 'pulse_seen') continue;
        const f = s.data.find((x) => x.id === sid);
        if (!f || !f.enabled) bad.push(sid);
        else if (f.cron.trim() !== cron) late.push(sid);
      }
      if (bad.length) out.push(mk(id, 'search', t, 'fail', `Missing or disabled: ${bad.join(', ')}.`, { label: 'Deploy from Setup', to: SETUP }));
      else if (late.length) out.push(mk(id, 'search', t, 'warn', `Schedule differs from the ${load} load: ${late.join(', ')}.`, { label: 'Deploy from Setup', to: SETUP }));
      else out.push(mk(id, 'search', t, 'ok', 'All saved searches exist, are enabled and have the expected schedule.'));
    }
  }
  {
    const id = 'search.state', job = cad.snapshotJob, t = `Last ${job} run`, s = input.jobs;
    if (!s) out.push(unknown(id, 'search', t, 'the scheduled jobs are not loaded.'));
    else if (!('data' in s)) out.push(unknown(id, 'search', t, why(s)));
    else {
      const rows = s.data.filter((j) => j.correlationId === job);
      const last = rows.reduce<typeof rows[number] | null>((a, j) => (!a || j.timeCreated > a.timeCreated ? j : a), null);
      const fix = { label: 'Open Setup', to: SETUP };
      const maxMs = cad.snapshotMaxAgeS * 1000;
      if (!last) out.push(mk(id, 'search', t, 'fail', `No ${job} run was found.`, fix));
      else {
        const age = input.nowMs - last.timeCreated, m = min(age);
        // Spec 078 D7: a failed run links to its Drawer, which says why; a row without an id keeps the Setup fix.
        if (last.status === 'failed') out.push(mk(id, 'search', t, 'fail', `The last ${job} run (${m} min ago) failed.`, last.id ? runFix(last.id) : fix));
        else if (age > 2 * maxMs) out.push(mk(id, 'search', t, 'fail', `The last ${job} run was ${m} min ago, more than twice the expected ${min(maxMs)} min.`, fix));
        else if (age > maxMs) out.push(mk(id, 'search', t, 'warn', `The last ${job} run was ${m} min ago; it is late (expected within ${min(maxMs)} min).`, fix));
        else if (last.status !== 'completed') out.push(mk(id, 'search', t, 'warn', `The last ${job} run (${m} min ago) is ${last.status}.`, fix));
        else out.push(mk(id, 'search', t, 'ok', `The last ${job} run finished ${m} min ago.`));
      }
    }
  }
  {
    const id = 'search.rollup', t = 'Rollup', sn = input.snapshot;
    if (!sn) out.push(unknown(id, 'search', t, 'no snapshot yet.'));
    else if (!input.rollupMode) out.push(mk(id, 'search', t, 'ok', 'Rollup mode is off.'));
    else if (sn.rollupOk === undefined) out.push(unknown(id, 'search', t, 'the snapshot does not say.'));
    else if (sn.rollupOk) out.push(mk(id, 'search', t, 'ok', 'The rollup is up to date.'));
    // Spec 063: a current rollup that is not a lookback old yet is filling, not behind (alerts.paused is the Problem).
    else if (input.rollupReadyAtMs !== undefined && input.rollupReadyAtMs > input.nowMs)
      out.push(mk(id, 'search', t, 'ok', `The rollup is current and fills until ${utcMinute(input.rollupReadyAtMs)} UTC (it needs 24 h of data).`));
    else out.push(mk(id, 'search', t, 'warn', 'The rollup is behind.', { label: 'Open Setup', to: SETUP }));
  }

  // Spec 078 D4: the installed load against the senders seen. No census, or one past CENSUS_TTL_S (D1), = nothing to
  // judge, so no row.
  if (input.census && input.census.length > 0 && censusFresh(input.censusAt, input.nowMs)) {
    const id = 'search:fleet-size', t = 'Fleet size', rec = recommendLoad(input.census);
    const disc = discoveryFromCensus(input.census, input.censusRows ?? []);
    const v = refreshVerdict(load, disc);
    const wrongPeriod = recommendRefresh(disc).period !== load && v.level !== 'ok';
    const title = `The refresh period is too short or too long for ${Math.round(disc.senders).toLocaleString('en-US')} senders`;
    const when = input.censusAt !== undefined ? ` Counted at ${utcMinute(input.censusAt)} UTC.` : '';
    if (rec.suspect.length) out.push(mk(id, 'search', t, 'warn', `${rec.suspect.map((s) => s.input).join(', ')} ${rec.suspect.length > 1 ? 'have' : 'has'} sender names that change, which inflates the count of about ${rec.total} senders.${when}`, { label: 'Open Sender names', to: '/sender-names' }));
    else if (wrongPeriod) out.push(mk(id, 'search', title, 'warn', `${v.text}${when}`, { label: 'Open Setup → Search', to: SETUP }));
    else out.push(mk(id, 'search', t, 'ok', `About ${rec.total} senders fit the ${load} refresh period.${when}`));
  }

  // ---- alerts
  {
    const id = 'alerts.channel', t = 'Alert channel';
    if (!input.targets && !input.routeTargets) out.push(unknown(id, 'alerts', t, 'the settings are not loaded.'));
    else {
      const all = [...(input.targets ?? []), ...(input.routeTargets ?? []), ...(input.email?.trim() ? ['system_email'] : [])];
      out.push(all.some((x) => x !== 'system_notifications')
        ? mk(id, 'alerts', t, 'ok', 'An alert target other than in-product notifications is set.')
        : mk(id, 'alerts', t, 'warn', 'Alerts only reach in-product notifications.', { label: 'Add a channel', to: '/settings/setup?view=search' }));
    }
  }
  {
    const id = 'alerts.targets', t = 'Alert targets', s = input.existingTargets;
    if (!s) out.push(unknown(id, 'alerts', t, 'the notification targets are not loaded.'));
    else if (!('data' in s)) out.push(unknown(id, 'alerts', t, why(s)));
    else {
      const used = [...new Set([...(input.targets ?? []), ...(input.routeTargets ?? []), ...(input.email?.trim() ? ['system_email'] : [])])].filter((x) => x !== 'system_notifications');
      const missing = used.filter((x) => !s.data.includes(x));
      out.push(missing.length
        ? mk(id, 'alerts', t, 'fail', `Missing in Cribl: ${missing.join(', ')} (deleted in Cribl?).`, { label: 'Open alerts', to: '/settings/setup?view=search' })
        : mk(id, 'alerts', t, 'ok', 'Every target in use exists in Cribl.'));
    }
  }
  // Spec 063 D3: in rollup mode both ledgers keep only rollup_ok rows. A run with rollup_ok = false (a warming or a
  // behind rollup) freezes every incident: nothing opens, resolves or alerts. That is a Problem, never silent.
  if (input.rollupMode && input.snapshot?.rollupOk !== undefined) {
    const id = 'alerts.paused', t = 'Alerts running';
    out.push(input.snapshot.rollupOk
      ? mk(id, 'alerts', t, 'ok', 'The rollup is a lookback old: alerts run on it.')
      : mk(id, 'alerts', t, 'fail', pausedDetail(input.nowMs, input.rollupReadyAtMs), PAUSE_FIX));
  }

  // ---- identity
  {
    const id = 'identity.sources', t = 'Sender names', sn = input.snapshot;
    if (!sn) out.push(unknown(id, 'identity', t, 'no snapshot yet.'));
    else {
      const bad = sn.sources.filter((x) => { const h = sourceIdentity(x.assets).health; return h === 'weak' || h === 'source'; });
      out.push(bad.length
        ? mk(id, 'identity', t, 'fail', `${bad.length} Cribl source${bad.length > 1 ? 's' : ''} Unreliable or One per source: ${bad.slice(0, 3).map((x) => x.name).join(', ')}.`, { label: 'Open Sender names', to: '/sender-names' })
        : mk(id, 'identity', t, 'ok', 'Every watched Cribl source is Identified or By sender IP.'));
    }
  }
  return out;
}

/** Counts problems and warnings; Not checked rows count as neither. */
export function summarize(checks: HealthCheck[]): { problems: number; warnings: number } {
  return { problems: checks.filter((c) => c.status === 'fail').length, warnings: checks.filter((c) => c.status === 'warn').length };
}
