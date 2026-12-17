import { useEffect, useMemo, useState } from 'react';
import { Button, SelectField, Table, Tag, Text, type TagColor } from '@capra/core';
import { ReloadOutlined } from '@capra/icons';
import { Metric, Page, Section } from '../components/ui';
import { HealthSection } from '../components/HealthSection';
import { usePulse } from '../state';
import { useTimeScope } from '../scopeContext';
import { hostMode, hostOrigin } from '../lib/host';
import { api, listGroups, listPacks } from '../lib/api';
import { PACK_ID, PACK_VERSION } from '../lib/deploy';
import { useCensus } from '../components/useCensus';
import { healthSnapshot, listScheduledJobs, rollupView, watchedHealthGroups } from '../lib/healthData';
import { effectiveRollup } from '../lib/settings';
import { filterRuns, formatDuration, readVerdicts, runRows, runStats, verdictReads, NO_VERDICT, type RunFilter, type RunRow, type RunVerdicts } from '../lib/healthRuns';
import { formatTs } from '../lib/timefmt';
import { cols, vis } from '../lib/table';
import { useSearchParams } from 'react-router-dom';
import { RunDrawer } from '../components/RunDrawer';
import { jobFromParams, withJob } from '../lib/runDrawer';

const FILTERS: { id: RunFilter; label: string }[] = [{ id: 'bad', label: 'Failed and slow' }, { id: 'all', label: 'All' }];
const COLS = ['search', 'started', 'status', 'duration', 'rowsIn', 'verdict'];
const TONE: Record<string, TagColor> = { completed: 'success', failed: 'danger', canceled: 'warning' };

/** "Checked 3 minutes ago" for the page header. */
export function checkedAgo(at: number | null, nowMs: number): string {
  if (at === null) return 'Checking…';
  const m = Math.max(0, Math.floor((nowMs - at) / 60000));
  return m < 1 ? 'Checked just now' : `Checked ${m} minute${m === 1 ? '' : 's'} ago`;
}

/** Settings → Health (spec 078 D7/D9): the health checks moved from Setup, then the Search runs of the last 24 h.
 *  GETs only in this page; the one job it can start is the D1 census, through useCensus / runCensus. */
export function Health() {
  const { settings, fleet, deployments, newestDeployment, stateSource, stateReason, rollupVerdict, rollupOldestS, rollupReadyAtS, rollupReady, stateReadsRollup, stateRollupOk } = usePulse();
  const { scope: timeScope } = useTimeScope();
  const [demo] = useState(() => hostMode() === 'demo');
  const [reloadKey, setReloadKey] = useState(0);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [groups, setGroups] = useState<{ id: string; pack: string | null }[] | null>(null);
  // D1: Settings → Health is one of the three places the census runs. runCensus reuses census/latest while it is
  // younger than CENSUS_TTL_S and counts again (an ad-hoc -1h job) when it is older or missing. Check again re-runs
  // it the same way. Nothing to count before Pulse is deployed.
  const counted = useCensus({ reloadKey, skip: demo || !newestDeployment });
  const census = !counted.loading && !counted.error && counted.sources.length ? counted.sources : undefined;
  const censusAt = census ? counted.at : undefined;
  const [jobs, setJobs] = useState<Awaited<ReturnType<typeof listScheduledJobs>> | null>(null);
  const [jobsErr, setJobsErr] = useState('');
  const [filter, setFilter] = useState<RunFilter>('bad');
  // D7/D8: ?job=<id> opens that run's Drawer on load; a row click sets it, closing removes it.
  const [params, setParams] = useSearchParams();
  const openJob = jobFromParams(params);
  const setJob = (id: string | null) => setParams((p) => withJob(p, id));

  // The "checked N minutes ago" text only re-renders; it starts no request.
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);

  useEffect(() => {
    if (demo) { setGroups([]); setJobs([]); return; }
    let live = true;
    listGroups().then((gs) => Promise.all(gs.map(async (g) => ({
      id: g.id, pack: (await listPacks(g.id).catch(() => [] as { id: string; version?: string }[])).find((p) => p.id === PACK_ID)?.version ?? null,
    })))).then((r) => { if (live) setGroups(r); }, () => { if (live) setGroups([]); });
    return () => { live = false; };
  }, [demo, reloadKey]);

  useEffect(() => {
    if (demo) return;
    let live = true;
    setJobsErr('');
    listScheduledJobs(api).then((j) => { if (live) setJobs(j); }, (e: unknown) => { if (live) { setJobs([]); setJobsErr(e instanceof Error ? e.message : String(e)); } });
    return () => { live = false; };
  }, [demo, reloadKey]);

  const rv = rollupView({ setting: effectiveRollup(settings), stateReadsRollup, stateRollupOk, verdict: rollupVerdict, readyAtS: rollupReadyAtS, ready: rollupReady });
  const snapshot = useMemo(() => {
    const snap = healthSnapshot({ fleet, stateSource, stateReason, rollupVerdict });
    return snap && rv.rollupOk !== undefined ? { ...snap, rollupOk: rv.rollupOk } : snap;
  }, [fleet, stateSource, stateReason, rollupVerdict, rv.rollupOk]);

  // R2 / T0-1: the list item has no error, so each failed run's Verdict is read from the run itself (gapFinding:
  // job, metrics, /diag; session-cached, GETs only), one run at a time, newest first.
  const [verdicts, setVerdicts] = useState<RunVerdicts>({});
  useEffect(() => {
    if (!jobs || demo) return;
    let live = true;
    const ids = verdictReads(runRows(jobs, Date.now(), settings.searchLoad));
    setVerdicts(Object.fromEntries(ids.map((id) => [id, 'reading' as const])));
    void readVerdicts(ids, settings.searchLoad, (id, v) => setVerdicts((m) => ({ ...m, [id]: v })), { live: () => live });
    return () => { live = false; };
  }, [jobs, demo, settings.searchLoad]);

  const allRuns = useMemo(() => (jobs ? runRows(jobs, now, settings.searchLoad, verdicts) : []), [jobs, now, settings.searchLoad, verdicts]);
  const shown = filterRuns(allRuns, filter);
  const stats = runStats(allRuns);
  const tz = timeScope.tz;
  const items = shown.map((r: RunRow) => ({
    id: r.id, jobId: r.jobId, search: r.search, started: formatTs(r.startedS, tz), status: r.status || NO_VERDICT, duration: formatDuration(r.durationS),
    rowsIn: r.rowsIn === undefined ? NO_VERDICT : r.rowsIn.toLocaleString(), verdict: r.verdict,
  }));
  const loadingRuns = jobs === null;

  return (
    <Page sub={checkedAgo(checkedAt, now)}
      actions={<Button variant="secondary" size="sm" leadingIcon={ReloadOutlined} onClick={() => setReloadKey((n) => n + 1)}>Check again</Button>}>
      {demo
        ? <HealthSection bare reloadKey={reloadKey} onLoaded={setCheckedAt} args={{ groups: [] }} />
        : !newestDeployment
          ? <div className="span-12"><Text color="subtle">There is nothing to check until Pulse is deployed. Deploy it from Setup.</Text></div>
          : groups && <HealthSection bare reloadKey={reloadKey} onLoaded={setCheckedAt} args={{
            groups: watchedHealthGroups(groups.map((g) => g.id), deployments),
            packs: Object.fromEntries(groups.map((g) => [g.id, g.pack])), bundledPackVersion: PACK_VERSION, snapshot,
            load: settings.searchLoad, rollCall: settings.rollCall, rollupMode: rv.rollupMode, rollupReadyAtMs: rv.rollupReadyAtMs, targets: settings.notify?.targets ?? [],
            routeTargets: (settings.notify?.routes ?? []).flatMap((r) => r.targets), email: settings.notify?.email ?? '', rollup: settings.rollup, rollupOldestS,
            lookback: settings.learning.LOOKBACK, tz, settings, link: { origin: hostOrigin(), base: window.CRIBL_BASE_PATH }, ...(census ? { census, censusRows: counted.rows, ...(censusAt !== undefined ? { censusAt } : {}) } : {}) }} />}

      <Metric label="Runs in 24 h" value={stats.runs} loading={loadingRuns} />
      <Metric label="Failed" value={stats.failed} loading={loadingRuns} tag={stats.failed ? { label: 'Needs a look', color: 'danger' } : undefined} />
      <Metric label="Slowest" value={stats.slowest ? formatDuration(stats.slowest.durationS) : NO_VERDICT} hint={stats.slowest?.search} loading={loadingRuns} />
      <Metric label="Search CPU-s" value={stats.cpuS === undefined ? NO_VERDICT : Math.round(stats.cpuS).toLocaleString()} loading={loadingRuns} />

      <Section span={12} title="Search runs" description="The pulse_* scheduled runs of the last 24 hours"
        action={<SelectField aria-label="Show runs" items={FILTERS} value={filter} onChange={(k) => { if (k) setFilter(String(k) as RunFilter); }} />}>
        {jobsErr && <Text color="attention">{`Could not read the runs: ${jobsErr}`}</Text>}
        {!loadingRuns && !items.length
          ? <Text color="subtle">{filter === 'bad' ? 'No failed or slow runs in the last 24 hours.' : 'No Pulse runs in the last 24 hours.'}</Text>
          : <Table density="compact" appearance="flat" aria-label="Search runs" items={items} visibleColumns={vis(COLS)} columns={cols([
            { id: 'search', label: 'Search', render: (v: string, r: { jobId: string }) =>
              <Button variant="tertiary" size="sm" aria-label={`Open the run ${r.jobId}`} onClick={() => setJob(r.jobId)}>{v}</Button> },
            { id: 'started', label: 'Started' },
            { id: 'status', label: 'Status', render: (v: string) => <Tag color={TONE[v] ?? 'default'}>{v}</Tag> },
            { id: 'duration', label: 'Duration' },
            { id: 'rowsIn', label: 'Rows in' },
            { id: 'verdict', label: 'Verdict' },
          ])} />}
      </Section>
      <RunDrawer jobId={openJob} onClose={() => setJob(null)} load={settings.searchLoad} tz={tz} demo={demo} {...(census ? { census } : {})} />
    </Page>
  );
}
