import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Drawer, Text } from '@capra/core';
import { KeyRuleEditor } from './KeyRuleEditor';
import { PlanRunner } from './PlanRunner';
import { probeRulePlan, type ListenWindow } from '../lib/deploy';
import { senderNamesLink } from '../lib/keysStep';

type Props = {
  group: string; input: string; sourceId: string; spec: string;
  window: ListenWindow | null | undefined; extraRules: string[];
  onPick: (sourceId: string, spec: string) => void;
  onExtra: (group: string, rule: string) => void;
  /** Receives the listen window probeRulePlan saved in KV setup/listen (with the new rules), so the step's table
   *  knows the rule is not measured yet (spec 090 B3) without a reload. */
  onWin: (w: ListenWindow) => void;
  demo: boolean; onClose: () => void;
};

export function SetupKeyDrawer({ group, input, sourceId, spec: initial, window: win, extraRules, onPick, onExtra, onWin, demo, onClose }: Props) {
  const [spec, setSpec] = useState(initial);
  const [steps, setSteps] = useState<ReturnType<typeof probeRulePlan>>([]);
  const [ended, setEnded] = useState(false);
  const [used, setUsed] = useState(false);

  const use = () => {
    const rule = spec.trim();
    onPick(sourceId, rule);
    onExtra(group, rule);
    setUsed(true);
    if (demo) { onClose(); return; }
    const nowS = Math.floor(Date.now() / 1000);
    if (win && nowS < win.endS) {
      setSteps(probeRulePlan(group, [rule, ...extraRules.filter((r) => r !== rule)], { window: win, nowS, clock: () => Math.floor(Date.now() / 1000), onWindow: onWin }));
    } else {
      setEnded(true);
    }
  };

  const footer = (
    <>
      <Button variant="primary" onClick={use} disabled={!spec.trim() || steps.length > 0}>Use this rule</Button>
      <Button onClick={onClose}>{used ? 'Close' : 'Cancel'}</Button>
    </>
  );

  return (
    <Drawer isOpen title={`Sender key · ${input}`} onClose={onClose} footer={footer}>
      {/* /sender-names?source=<group>|<input>: Sender names ids use `|`, not the step's sourceId `<group>/<input>`. */}
      <Link className="lk" to={senderNamesLink({ worker_group: group, input })}>Open in Sender names</Link>
      <KeyRuleEditor group={group} input={input} spec={spec} onSpec={setSpec} demo={demo} />
      {ended && <Text variant="body-sm-normal" color="subtle">Listen again to measure this rule.</Text>}
      {steps.length > 0 && <PlanRunner title="Measure this rule" steps={steps} onDone={onClose} />}
    </Drawer>
  );
}
