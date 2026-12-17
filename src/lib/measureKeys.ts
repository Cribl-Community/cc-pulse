// Spec 080 D7: Measure keys (5 min) on Sender names, for installs that are already deployed. Pure wording helpers.

export const MEASURE_KEYS = 'Measure keys (5 min)';
/** The D7 confirmation text, word for word. */
export const MEASURE_TEXT = 'Workers send extra rows for 5 minutes, and keep up to 5 raw events per minute from each pack source in the Pulse dataset. Nothing else changes.';

const list = (gs: readonly string[]) => (gs.length <= 1 ? gs.join('') : `${gs.slice(0, -1).join(', ')} and ${gs[gs.length - 1]}`);

/** The confirmation's first line, naming the groups. */
export function measureGroupsLine(groups: readonly string[]): string {
  if (!groups.length) return 'Choose at least one worker group.';
  return `Pulse sets two pack variables (PULSE_PROBE_UNTIL, PULSE_PROBE_RULES) on ${groups.length === 1 ? 'worker group' : 'worker groups'} ${list(groups)}, then commits and deploys ${groups.length === 1 ? 'it' : 'them'}.`;
}
