import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Button, Checkbox, Collapse, Modal, RadioGroup, RadioTile, Tag, Text } from '@capra/core';
import {
  EXPERIMENTAL_LOADS, LOAD_CEILING, LOAD_LABEL, OFFERED_LOADS, RECOMMENDED_LOAD, SEARCH_ROWS_MAX, alertDelayMaxS, cadenceOf,
  loadVerdict, normalizeLoad, recommendLoad, searchesVsRecommended, type SearchLoad,
} from '../lib/cadence';
import type { SourceCensus } from '../lib/census';
import { experimentalGainLine, experimentalWarning } from '../lib/loadLabels';
import type { RollCall } from '../lib/settings';
import { EconomyFields } from './EconomyFields';
import { useCensus } from './useCensus';

const BEST_FOR: Record<SearchLoad, string> = {
  standard: 'Short tests on a small fleet. Not for production.',
  fast: 'Most estates: alerts within about 30 minutes at a moderate load',
  hourly: 'Most estates: alerts within the hour at a light load',
  daily: 'A daily roll call and the lightest load, for fleets of up to 5,000 to 10,000 senders',
};
const METER_STEPS = 4;

const isExperimental = (l: SearchLoad): boolean => EXPERIMENTAL_LOADS.includes(l);
const meterSteps = (load: SearchLoad): number => {
  const max = Math.max(...OFFERED_LOADS.map((l) => cadenceOf(l).runsPerDay));
  return Math.max(1, Math.ceil((METER_STEPS * cadenceOf(load).runsPerDay) / max));
};
const meter = (load: SearchLoad): string => {
  const n = meterSteps(load);
  return '●'.repeat(n) + '○'.repeat(METER_STEPS - n);
};
const humanAge = (s: number): string => (s >= 7200 ? `${Math.round(s / 3600)} hours` : `${Math.round(s / 60)} minutes`);
const alertsText = (load: SearchLoad): string =>
  load === 'daily' ? 'No incident alerts, one roll call a day'
    : isExperimental(load) ? `Within about ${Math.round(alertDelayMaxS(load) / 600) * 10} minutes, ${experimentalGainLine(load)}`
      : `Within about ${Math.round(alertDelayMaxS(load) / 600) * 10} minutes`;
const searchText = (load: SearchLoad, runs: number): string =>
  `Search: ${meter(load)} ${runs.toLocaleString('en-US')} ${runs === 1 ? 'search' : 'searches'} a day${isExperimental(load) ? `, about ${searchesVsRecommended(load)}× every 15 minutes` : ''}`;
const economyText = (r: RollCall): string => `One roll call a day at ${String(r.hour).padStart(2, '0')}:${String(r.minute).padStart(2, '0')} (${r.tz})`;

export type LoadChoice = { searchLoad: SearchLoad; searchLoadChosenAt: string; rollCall: RollCall };

/** Save / Next stay off while an experimental load is chosen and its box is not ticked (spec 046 D8 step 5). */
export const loadBlocked = (load: SearchLoad, ack: boolean): boolean => isExperimental(load) && !ack;

const fmtN = (n: number): string => Math.round(n).toLocaleString('en-US');

/** Spec 078 D3: the Economy tile is off above its ceiling (also when the count is beyond what Search can hold). */
export const economyOff = (senders: number | undefined): boolean =>
  senders !== undefined && senders > (LOAD_CEILING.daily.disabledAbove ?? Infinity);

/** The reusable content: tiles, notes, the roll-call time and zone. Controlled by the parent (also page 1 of the first-deploy Modal).
 *  The experimental tiles sit under a collapsed Advanced section that opens on its own when `current` is one of them.
 *  Spec 078: it runs the sender census when it opens (useCensus; `census` overrides it in tests). The recommendation is
 *  advice only: a Tag and a line of text, never a call to onChange. */
export function LoadChoiceBody({ value, onChange, rollCall, onRollCallChange, groups, sources, current, ack, onAckChange, census }: {
  value: SearchLoad; onChange: (l: SearchLoad) => void;
  rollCall: RollCall; onRollCallChange: (r: RollCall) => void;
  groups: number; sources: number;
  current?: SearchLoad;
  ack: boolean; onAckChange: (v: boolean) => void;
  census?: SourceCensus[];
}) {
  const live = useCensus();
  const seen = census ?? (!live.loading && !live.error ? live.sources : []);
  const rec = recommendLoad(seen);
  const known = seen.length > 0 && rec.total > 0 ? rec : undefined;
  const beyond = !!known && known.total > SEARCH_ROWS_MAX;
  const recommended: SearchLoad = known ? known.load : RECOMMENDED_LOAD;
  const recCount = known ? (known.suspect.length ? known.totalClean : known.total) : 0;
  const tile = (id: SearchLoad) => {
    const c = cadenceOf(id, rollCall);
    const verdict = known ? loadVerdict(id, known.total) : undefined;
    const off = id === 'daily' && economyOff(known?.total);
    const overReason = off && verdict?.level !== 'over' ? loadVerdict('daily', SEARCH_ROWS_MAX).text : undefined;
    return (
      <RadioTile key={id} value={id} description={`Best for: ${BEST_FOR[id]}`} disabled={off}>
        {LOAD_LABEL[id]}
        {id === recommended && <> <Tag size="sm" color="default">{known ? `Recommended for about ${fmtN(recCount)} senders` : 'Recommended'}</Tag></>}
        {isExperimental(id) && <> <Tag size="sm" color="warning">Experimental</Tag></>}
        <div>
          {verdict && <><Text variant="body-sm-normal" color={verdict.level === 'ok' ? 'subtle' : 'warning'}>{verdict.text}</Text><br /></>}
          {overReason && <><Text variant="body-sm-normal" color="warning">{overReason}</Text><br /></>}
          <Text variant="body-sm-normal" color="subtle">{`Alerts: ${alertsText(id)}`}</Text><br />
          <Text variant="body-sm-normal" color="subtle">{searchText(id, c.runsPerDay)}</Text><br />
          <Text variant="body-sm-normal" color="subtle">{`Overview: at most ${humanAge(c.snapshotMaxAgeS)} old`}</Text>
          {id === 'daily' && <><br /><Text variant="body-sm-normal" color="subtle">{economyText(rollCall)}</Text></>}
        </div>
      </RadioTile>
    );
  };
  const main = OFFERED_LOADS.filter((id) => !isExperimental(id));
  const advanced = OFFERED_LOADS.filter(isExperimental);
  const pick = (v: string) => { const l = normalizeLoad(v); if (l !== value || isExperimental(l)) onAckChange(false); onChange(l); };
  return (
    <div className="stack">
      {known && (
        <div>
          {known.suspect.length > 0 && <><Text color="warning">{known.why}</Text><br /></>}
          <Text>{known.suspect.length > 0
            ? `Senders seen in the last hour: about ${fmtN(known.totalClean)} senders, not counting the sources whose names change.`
            : `Senders seen in the last hour: about ${fmtN(known.total)} senders.`}</Text>
          {beyond && <><br /><Text color="warning">{`More than ${fmtN(SEARCH_ROWS_MAX)} senders: beyond what one Pulse count can hold in Search.`}</Text></>}
          {(known.suspect.length > 0 || beyond) && <>{' '}<RouterLink className="lk" to="/sender-names">Sender names</RouterLink></>}
        </div>
      )}
      <RadioGroup name="load-choice" aria-label="How often should Pulse check?" value={value} layout="vertical" onChange={(e) => pick(e.target.value)}>
        {main.map(tile)}
        <Collapse title="Advanced" defaultExpanded={isExperimental(current ?? value)}>
          {advanced.map(tile)}
        </Collapse>
      </RadioGroup>
      {value === 'daily' && <EconomyFields rollCall={rollCall} onChange={onRollCallChange} />}
      {isExperimental(value) && (
        <Alert appearance="warning" title="Experimental">
          {experimentalWarning()}
          <div><Button variant="secondary" size="sm" onClick={() => { onAckChange(false); onChange(RECOMMENDED_LOAD); }}>Use every 15 minutes</Button></div>
          <Checkbox checked={ack} onChange={(e) => onAckChange(e.target.checked)}>I understand every 5 minutes is experimental</Checkbox>
        </Alert>
      )}
      <Text color="subtle">{`Your worker group and source selection (${groups} groups, ${sources} sources) stays as it is.`}</Text>
    </div>
  );
}

/** Standalone Modal. onSave writes searchLoad and searchLoadChosenAt to the settings only, never to Cribl. */
export function LoadChoiceModal({ current, chosen, rollCall, groups, sources, onSave, onClose }: {
  current: SearchLoad; chosen: boolean; rollCall: RollCall; groups: number; sources: number;
  onSave: (c: LoadChoice) => Promise<void> | void; onClose: () => void;
}) {
  const start = chosen && (OFFERED_LOADS as readonly SearchLoad[]).includes(current) ? current : RECOMMENDED_LOAD;
  const [load, setLoad] = useState<SearchLoad>(start);
  const [rc, setRc] = useState<RollCall>(rollCall);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await onSave({ searchLoad: load, searchLoadChosenAt: new Date().toISOString(), rollCall: rc }); } finally { setBusy(false); }
  };
  return (
    <Modal isOpen size="lg" title="How often should Pulse check?" onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={busy || loadBlocked(load, ack)} onClick={save}>{`Use ${LOAD_LABEL[load].toLowerCase()}`}</Button></>}>
      <LoadChoiceBody value={load} onChange={setLoad} rollCall={rc} onRollCallChange={setRc} groups={groups} sources={sources} current={current} ack={ack} onAckChange={setAck} />
    </Modal>
  );
}
