/**
 * Spec 019: the one setup state, computed once. Pure: no React, no fetch, no DOM.
 *
 * Precedence, first match wins:
 *   demo → first load not finished (unknown) → at least one asset (ready) → KV list failed (unknown)
 *   → a deployment record (waiting) → not-deployed.
 * Assets win: a fleet with assets is ready even without a record and even when the KV list fails.
 * A live-query error with no record and no asset is still not-deployed.
 */

export type SetupState = 'demo' | 'unknown' | 'not-deployed' | 'waiting' | 'ready';

/** The shape of an app KV `deployments/<group>` record (structurally the `Deployment` of deploy.ts, spec 016). */
export type DeploymentRecord = { group?: string; at?: string; [k: string]: unknown };

export type SetupInput = {
  demo: boolean;
  /** The deployment records (or their KV keys). Anything that isn't an array (null, undefined, an error marker)
   * means the KV key list failed. */
  deployments: readonly unknown[] | null | undefined | Error | string | { error: unknown };
  fleetCount: number;
  /** True until the first load has finished. */
  loading: boolean;
  /** The live-query error, if any. It never changes the state on its own. */
  error?: unknown;
};

export function setupState({ demo, deployments, fleetCount, loading }: SetupInput): SetupState {
  if (demo) return 'demo';
  if (loading) return 'unknown';
  if ((fleetCount ?? 0) > 0) return 'ready';
  if (!Array.isArray(deployments)) return 'unknown';
  if (deployments.length > 0) return 'waiting';
  return 'not-deployed';
}

const stamp = (r: DeploymentRecord | null | undefined): number => {
  const t = r && typeof r.at === 'string' ? Date.parse(r.at) : NaN;
  return Number.isFinite(t) ? t : -Infinity;
};

/** The record with the latest `at` timestamp, or null for an empty list. */
export function newestDeployment<T extends DeploymentRecord>(records: readonly (T | null | undefined)[] | null | undefined): T | null {
  let best: T | null = null;
  for (const r of records ?? []) {
    if (!r) continue;
    if (best === null || stamp(r) > stamp(best)) best = r;
  }
  return best;
}

/** Spec 089: run the setup guide again. */
export const GUIDE_KEY = 'setup/guide';
export type GuideRun = { rerun: true; startedAt: number };

export function parseGuideRun(v: unknown): GuideRun | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (o.rerun !== true || typeof o.startedAt !== 'number') return null;
  return v as GuideRun;
}

export function isGuided(o: { guideOff: boolean; loading: boolean; newest: DeploymentRecord | null; run: GuideRun | null }): boolean {
  return !o.guideOff && !o.loading && (!o.newest || !!o.run);
}

export const RERUN_BUTTON = 'Run the setup guide again';
export const RERUN_TITLE = 'Run the setup guide again?';
export const RERUN_BODY = 'The guide starts from what runs today: the groups and sources Pulse watches, its sender keys, refresh period and channels. Nothing changes until you confirm a step: Listen sets the probe on the groups, and Deploy shows the changes before it applies them. The guide never removes Pulse from a group.';
export const RERUN_START = 'Start the guide';
export const RERUN_HEADER = 'Set up Pulse again';
export const STAYS_DEPLOYED = 'Stays as it is: the guide never removes Pulse';
export const NOTHING_TO_DEPLOY = 'Nothing to deploy';

export function rerunLine(o: { deployed: number; total: number; pack: string }): string {
  return `Pulse runs on ${o.deployed} of ${o.total} ${o.total === 1 ? 'group' : 'groups'} (pack ${o.pack}). Each step starts from what runs today; nothing changes until Deploy.`;
}

/** Spec 089 D5: the groups a re-run ticks in step 1: the deployed ones (a deployments/<group> record) with workers. */
export function rerunTicks(groups: readonly { id: string; workers: number; deployed: boolean }[]): string[] {
  return groups.filter((g) => g.deployed && g.workers > 0).map((g) => g.id);
}

/** Spec 089 D5: what a deployed group's row says in a re-run: 'deployed' while ticked, STAYS_DEPLOYED once unticked.
 *  A group that isn't deployed, or a first run, says nothing extra. */
export function deployedNote(o: { rerun: boolean; deployed: boolean; ticked: boolean }): string | undefined {
  if (!o.rerun || !o.deployed) return undefined;
  return o.ticked ? 'deployed' : STAYS_DEPLOYED;
}

/** Spec 089 D9: nothing differs from today in a re-run: no Stream step, no blocked group, no key change, and Search
 *  is read and has nothing waiting (no drift, no pending setting, no second refresh period). Then the Deploy step's
 *  button reads NOTHING_TO_DEPLOY and Finish ends the re-run. An unread Search status is never "nothing". */
export function nothingToDeploy(o: { rerun: boolean; streamSteps: number; invalid: number; keyChanges: number;
  search: { read: boolean; waiting: number; mixed: boolean } }): boolean {
  return o.rerun && o.streamSteps === 0 && o.invalid === 0 && o.keyChanges === 0
    && o.search.read && o.search.waiting === 0 && !o.search.mixed;
}
