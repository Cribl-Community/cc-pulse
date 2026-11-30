import { Link as RouterLink } from 'react-router-dom';
import { Checkbox, IconButton, Link, Menu, Switch, Tag, Text } from '@capra/core';
import { EllipsisVertical } from '@capra/icons';
import { Section } from './ui';
import { LOAD_ITEMS, loadLabel } from '../lib/loadLabels';
import type { AppSettings } from '../lib/settings';
import { deployedLine } from '../lib/deployStatus';

type Props = {
  settings: AppSettings;
  alertsOn: boolean;
  onAlertsOn: (on: boolean) => void;
  enabled: boolean;
  onEnabled: (on: boolean) => void;
  /** Lane phase while a fleet run exists: done, running, failed, or skipped. */
  phase?: string;
  /** Saved search / lookup counts and outdated searches (from loadFleet). */
  info?: { saved: number; lookups: number; outdated: number; deployedBy?: string; deployedAt?: string } | null;
  /** Opens the Backups Drawer (⋯ menu of the card). */
  onBackups?: () => void;
  /** Spec 061 D1: opens the Download diagnostics… modal (⋯ menu of the card). */
  onDiagnostics?: () => void;
  /** Spec 062 D1: the lane's first failed step while it is failed; the phase reads `failed at "<step>": <message>`. */
  failure?: { id: string; title: string; msg: string };
  /** Opens the run view at that step. */
  onDetails?: (stepId: string) => void;
};

function notifyLine(s: AppSettings): string {
  const bits = [...s.notify.targets];
  const email = s.notify.email?.trim();
  if (email) bits.push(`email ${email}`);
  return bits.length ? bits.join(', ') : '\u2014';
}

function searchLoadLabel(load: AppSettings['searchLoad']): string {
  return LOAD_ITEMS.find((i) => i.id === load)?.label ?? loadLabel(load);
}

/** Cribl Search alerts on Setup: compact read-only card; search load is edited on the Alerts tab. */
export function SetupAlerts({ settings, alertsOn, onAlertsOn, enabled, onEnabled, phase: lanePhase, info, onBackups, onDiagnostics, failure, onDetails }: Props) {
  // Spec 062 D1: a failed lane with a known step reads `failed at "<step>": <message> — details` (a link to the run view).
  const failedAt = lanePhase === 'failed' && failure && onDetails ? failure : undefined;
  const phase = failedAt ? '' : lanePhase;
  return (
    <Section span={12} className="setup-alerts-card" title={
      <span className="setup-alerts-title">
        <Checkbox aria-label="include Search in this deploy" checked={alertsOn} onChange={() => onAlertsOn(!alertsOn)} />
        <Text variant="body-md-semibold">Cribl Search alerts</Text>
        <Text variant="body-sm-normal" color="subtle">saved searches, notifications and lookups {'\u2014'} same plan, after the groups</Text>
        <span className="sp" />
        {info && info.outdated > 0 ? <Tag size="sm" color="warning">{`${info.outdated} searches outdated`}</Tag> : null}
        {failedAt && onDetails ? <span className="setup-alerts-failure">
          <Link as="button" type="button" onClick={() => onDetails(failedAt.id)}>{`failed at "${failedAt.title}": ${failedAt.msg.slice(0, 160)} — details`}</Link>
        </span> : null}
        {phase ? <Text>{` ${phase}`}</Text> : null}
        {/* The switch sits in the title row with its own label: inside the facts line it shrank to its knob (2026-11-30). */}
        <span className="row setup-alerts-switch">
          <Switch aria-label="Schedules enabled" checked={enabled} onChange={(e) => onEnabled(e.target.checked)} />
          <Text variant="body-sm-normal">Schedules enabled</Text>
        </span>
        {(onBackups || onDiagnostics) && (
          <Menu trigger={<IconButton icon={EllipsisVertical} aria-label="More actions for Cribl Search alerts" variant="tertiary" size="sm" />}>
            {onBackups && <Menu.Item as="button" label={'Backups…'} onPress={onBackups} />}
            {onDiagnostics && <Menu.Item as="button" label={'Download diagnostics…'} onPress={onDiagnostics} />}
          </Menu>)}
      </span>
    }>
      <div className="setup-alerts-line2">
        <Text>{`Reads ${settings.dataset} \u00b7 Notify ${notifyLine(settings)} \u00b7 `}</Text>
        <Link as={RouterLink} to="/settings/alerts">change in Alerts</Link>
        {info ? <><Text>{' \u00b7 '}</Text><Text>{`${info.saved} saved searches \u00b7 ${info.lookups} lookups`}</Text></> : null}
        <Text>{` \u00b7 Search load: ${searchLoadLabel(settings.searchLoad)}`}</Text>
        {info?.deployedBy ? <Text>{` \u00b7 ${deployedLine(info.deployedBy, info.deployedAt)}`}</Text> : null}
      </div>
    </Section>
  );
}