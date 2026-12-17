/* Spec 083 D13: while periodSince is under 24 h old, say Pulse's count restarted and when the restart ends. */
import { Alert } from '@capra/core';
import { usePulse } from '../state';
import { dayTime, restartEnd, OPEN_STAY } from '../lib/accuracy';

export function RestartBanner() {
  const { settings } = usePulse();
  const end = restartEnd(settings.periodSince, Date.now());
  if (end === undefined) return null;
  return (
    <div className="span-12">
      <Alert appearance="info" title="A recent change restarts Pulse's count">
        {`The change restarts Pulse's count. Until ${dayTime(end)}, Pulse lists only the senders it has seen since the change. ${OPEN_STAY}`}
      </Alert>
    </div>
  );
}
