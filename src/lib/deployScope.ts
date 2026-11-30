/* Spec 068 D4: what one Deploy button deploys. Overview deploys everything, Stream only the ticked worker groups,
   Search only the saved searches, notifications and lookups. */
export type DeployScope = 'all' | 'stream' | 'search';

/** The two inputs of the fleet plan for a scope: the groups to deploy and whether Search is in the plan. */
export function planInputs<T>(scope: DeployScope, targets: T[]): { targets: T[]; alerts: boolean } {
  if (scope === 'stream') return { targets, alerts: false };
  if (scope === 'search') return { targets: [], alerts: true };
  return { targets, alerts: true };
}

/** Nothing can run: a plan step is invalid, or a Stream deploy has no ticked group. A Search deploy never needs a group. */
export function scopeBlocked(scope: DeployScope, invalid: number, targets: number): boolean {
  return invalid > 0 || (scope === 'stream' && targets === 0);
}

export const SCOPE_BUTTON: Record<DeployScope, string> = { all: 'Deploy everything', stream: 'Deploy Stream', search: 'Deploy Search' };
