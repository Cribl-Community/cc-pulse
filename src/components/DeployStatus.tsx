// Spec 043 §1/§5 UI: the version line and the upgrade banner (Setup, General settings, Overview). Read-only.
import { Alert, Button, Text } from '@capra/core';
import type { DeployStatus } from './useDeployStatus';

/** Subtle `Running Pulse … · deployed: … · Search: …` line, with Review changes when something waits. */
export function VersionLine({ status, onReview }: { status: DeployStatus | null; onReview: () => void }) {
  if (!status) return null;
  return (
    <div className="row">
      <Text variant="body-sm-normal" color="subtle">{status.line}</Text>
      {status.waiting > 0 ? <Button variant="secondary" size="sm" onClick={onReview}>Review changes</Button> : null}
    </div>
  );
}

/** Info Alert after an upgrade whose releases change Search or the pack (hidden when only `action: 'none'`). */
export function UpgradeBanner({ status, onReview }: { status: DeployStatus | null; onReview: () => void }) {
  if (!status?.banner) return null;
  return (
    <div className="span-12">
      <Alert appearance="info" title={`Pulse ${status.banner.to} is not deployed yet`} action={{ label: 'Review changes', onClick: onReview }}>
        {status.banner.text}
      </Alert>
    </div>
  );
}
