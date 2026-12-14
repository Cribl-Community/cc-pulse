import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { fmtDur } from '../lib/model';
import { normalizeLoad } from '../lib/cadence';
import { listScheduledJobs } from '../lib/healthData';
import { SNAPSHOT_GAP_TITLE, dailyGapReason, dailyGapText, newestRollCall, reasonMessage, snapshotGap, type RollCallJob } from '../lib/snapshot';
import { gapFinding } from '../lib/runDoctor';
import { usePulse } from '../state';
import { GAP_POINTER, OverviewButton, type SnapshotGapEmpty } from './SnapshotGap';

/** R1: during a snapshot gap (rejected snapshot, no rows on screen), the empty state every page shows in place of
 *  "No assets yet", "No worker group yet", "has not sent anything" or a Set up Pulse CTA: why the asset state is
 *  missing, how old the last snapshot is, and a pointer to Compute now. Undefined when there is no gap.
 *  Kept apart from SnapshotGap.tsx so that file exports only components (react(only-export-components), check-010). */
export function useSnapshotGap(): SnapshotGapEmpty | undefined {
  const { demo, stateReason, stateSource, stateAge, fleet, settings } = usePulse();
  const [rollJob, setRollJob] = useState<RollCallJob | undefined>();
  const [finding, setFinding] = useState<{ title: string } | undefined>();
  const isDaily = stateReason === 'empty' && !!settings?.rollCall && normalizeLoad(settings.searchLoad) === 'daily';
  useEffect(() => {
    if (!isDaily) return;
    let live = true;
    listScheduledJobs().then((jobs) => { if (live) setRollJob(newestRollCall(jobs, Date.now())); }, () => undefined);
    return () => { live = false; };
  }, [isDaily]);
  const failedId = rollJob?.status === 'failed' ? rollJob.id : undefined;
  const needsFinding = !!failedId && !rollJob?.error;
  useEffect(() => {
    if (!failedId || !needsFinding) { setFinding(undefined); return; }
    let live = true;
    // Light, session-cached read (job, metrics, /diag; no logs): this hook is mounted on every page.
    gapFinding(failedId, normalizeLoad(settings?.searchLoad)).then((f) => { if (live) setFinding(f); }, () => undefined);
    return () => { live = false; };
  }, [failedId, needsFinding, settings?.searchLoad]);
  if (!stateReason || !snapshotGap({ demo, stateReason, stateSource, fleetCount: fleet.length })) return undefined;
  if (isDaily && settings?.rollCall) {
    return { title: SNAPSHOT_GAP_TITLE, description: rollJob ? dailyGapReason(settings.rollCall, rollJob, finding) : dailyGapText(settings.rollCall), cta: <div className="row wrap"><OverviewButton />{failedId && <Link to={`/settings/health?job=${encodeURIComponent(failedId)}`}>See why</Link>}</div> };
  }
  const age = stateAge !== undefined ? `The last snapshot is ${fmtDur(stateAge)} old.` : 'There is no snapshot yet.';
  return { title: SNAPSHOT_GAP_TITLE, description: `${reasonMessage(stateReason)} ${age} ${GAP_POINTER}`, cta: <OverviewButton /> };
}
