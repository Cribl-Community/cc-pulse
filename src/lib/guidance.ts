/**
 * Spec 044 §1: next-step nudges. Pure: no React, no network, no clock (nowMs is an input).
 */
import type { SetupState } from './setup';
import type { IdHealth } from './identity';

export type NudgeId = 'wait-heartbeats' | 'wait-overdue' | 'add-channel' | 'check-identity' | 'rollup-ready';
export type Nudge = { id: NudgeId; tone: 'info' | 'warning'; title: string; body: string;
  action?: { label: string; to: string }; dismissible: boolean; key: string };
export type GuidanceInput = {
  setup: SetupState;
  deployedAt?: string;
  nowMs: number;
  targets: readonly string[];
  /** Spec 058 D4: `settings.notify.email`; a non-empty email is a destination, so the add-channel nudge stays away. */
  email?: string;
  routeTargets?: readonly string[];
  sources: readonly { group: string; input: string; health: IdHealth }[];
  dismissed: Readonly<Record<string, { key: string }>>;
  /** Spec 063 D2: the Rollup setting (effective: 'off' on the daily load), the mode the deployed searches read, and
   *  whether the rollup is ready (pulse_state's rollup_ok would hold). Absent = not known: no rollup nudge. */
  rollup?: { setting: 'auto' | 'off'; deployedMode?: 'rollup' | 'raw'; ready?: boolean };
};
export const WAIT_MIN = 15;
export const OVERDUE_MIN = 30;

const IN_PRODUCT = 'system_notifications';

export function nudges(input: GuidanceInput): Nudge[] {
  const { setup, deployedAt, nowMs, targets, email, routeTargets, sources, dismissed, rollup } = input;
  if (setup !== 'waiting' && setup !== 'ready') return [];
  const out: Nudge[] = [];

  if (setup === 'waiting') {
    const at = deployedAt ? Date.parse(deployedAt) : NaN;
    const n = Number.isFinite(at) ? Math.max(0, Math.floor((nowMs - at) / 60000)) : null;
    if (n !== null && n >= OVERDUE_MIN) {
      out.push({ id: 'wait-overdue', tone: 'warning', title: `No heartbeats ${n} min after the deploy`,
        body: 'Something stops them. The health check shows where.',
        action: { label: 'Open the health check', to: '/settings/setup#health' }, dismissible: false, key: '1' });
    } else {
      const m = n === null ? WAIT_MIN : Math.max(0, WAIT_MIN - n);
      const learn = 'Then each new sender learns its cadence for about 10 minutes.';
      const body = n === null
        ? `They should arrive in about ${WAIT_MIN} min. ${learn}`
        : m === 0 ? `Deployed ${n} min ago. They should arrive any minute now. ${learn}`
          : `Deployed ${n} min ago, about ${m} min to go. ${learn}`;
      out.push({ id: 'wait-heartbeats', tone: 'info', title: 'Heartbeats take about 15 minutes', body,
        action: { label: 'Refresh', to: '' }, dismissible: false, key: '1' });
    }
  }

  const all = [...targets, ...(routeTargets ?? [])];
  if (all.every((t) => t === IN_PRODUCT) && !email?.trim()) {
    out.push({ id: 'add-channel', tone: 'info', title: "Alerts only reach Cribl's in-product notifications",
      body: 'Add email, Slack, Teams, PagerDuty or a webhook so someone sees them, then deploy from Setup.',
      action: { label: 'Add a channel', to: '/settings/setup?view=search' }, dismissible: true, key: '1' });
  }

  if (setup === 'ready') {
    const bad = sources.filter((s) => s.health === 'weak' || s.health === 'source');
    if (bad.length) {
      const key = bad.map((s) => `${s.group}/${s.input}`).sort().join(',');
      const names = bad.map((s) => `${s.group} / ${s.input}`).sort();
      const more = names.length > 2 ? `, and ${names.length - 2} more` : '';
      out.push({ id: 'check-identity', tone: 'warning',
        title: `${bad.length} source${bad.length === 1 ? ' has' : 's have'} unreliable sender names`,
        body: `Alerts on these sources may name the wrong sender. Fix them with the Key Advisor. ${names.slice(0, 2).join(', ')}${more}.`,
        action: { label: 'Open Sender names', to: '/sender-names' }, dismissible: true, key });
    }
  }

  // Spec 063 D2: a deploy keeps raw while the rollup warms up (D1); once it is ready the switch is offered, never made
  // behind the user's back (a Search deploy is a volatile write).
  if (rollup && rollup.setting === 'auto' && rollup.deployedMode === 'raw' && rollup.ready === true) {
    out.push({ id: 'rollup-ready', tone: 'info', title: 'The rollup is ready',
      body: 'Switching to it makes each check cheaper. Deploy Search to switch (no worker group needs ticking).',
      action: { label: 'Open Setup', to: '/settings/setup' }, dismissible: true, key: '1' });
  }

  return out.filter((n) => dismissed[n.id]?.key !== n.key).slice(0, 3);
}
