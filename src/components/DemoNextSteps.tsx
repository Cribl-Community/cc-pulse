import { useMemo, useState } from 'react';
import { Text, ToggleButtonGroup, type Key } from '@capra/core';
import { nudges, type Nudge } from '../lib/guidance';
import { DEMO_NUDGE_SCENARIOS, demoNudgeScenarios, type DemoNudgeId } from '../lib/demo';
import { NextStepsCard } from './NextStepsCard';

/**
 * Demo only (spec 044 T6): the demo install is in the 'demo' setup state, where nudges() shows nothing.
 * This picks one of the demo scenarios (a waiting or ready install) and shows its nudge in the real
 * Next steps card. It reads and writes nothing; Dismiss hides the nudge for this visit.
 */
export function DemoNextSteps({ onAction }: { onAction?: (n: Nudge) => boolean | void }) {
  const [now] = useState(() => Date.now());
  const [pick, setPick] = useState<DemoNudgeId>('wait-heartbeats');
  const [hidden, setHidden] = useState<Record<string, { key: string }>>({});
  const scenarios = useMemo(() => demoNudgeScenarios(now), [now]);
  const items = useMemo(() => nudges({ ...scenarios[pick], dismissed: hidden }), [scenarios, pick, hidden]);
  return (
    <>
      <div className="span-12 row" data-demo-nudges>
        <Text variant="body-sm-normal" color="subtle">Demo data · Next steps for</Text>
        <ToggleButtonGroup aria-label="Demo scenario" size="sm" disallowEmptySelection selectedKeys={new Set<Key>([pick])}
          onSelectionChange={(keys) => { const k = [...keys][0]; if (k) setPick(k as DemoNudgeId); }}
          items={DEMO_NUDGE_SCENARIOS.map((s) => ({ key: s.id, text: s.label }))} />
      </div>
      <NextStepsCard items={items} onAction={onAction}
        onDismiss={async (n) => { setHidden((d) => ({ ...d, [n.id]: { key: n.key } })); }} />
    </>
  );
}
