import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Button, Checkbox, Collapse, Modal, RadioGroup, RadioTile, Tag, Text } from '@capra/core';
import {
  ACCURACY_LABEL, EXPERIMENTAL_LOADS, LOAD_CEILING, LOAD_LABEL, OFFERED_LOADS, RECOMMENDED_LOAD, SEARCH_ROWS_MAX, alertsText, cadenceOf,
  loadVerdict, normalizeLoad, recommendLoad, recommendRefresh, refreshVerdict, searchesVsRecommended, type Discovery, type SearchLoad,
} from '../lib/cadence';
import type { SourceCensus } from '../lib/census';
import { experimentalGainLine, experimentalWarning } from '../lib/loadLabels';
import type { RollCall } from '../lib/settings';
import { setupPath } from '../lib/nav';
import { RollCallFields } from './RollCallFields';
import { useCensus } from './useCensus';
import { censusAdvice, type CensusAdvice, type CensusState } from '../lib/refreshAdvice';
import { switchConfirmation } from '../lib/accuracy';

const BEST_FOR: Record<SearchLoad, string> = {
  standard: 'Short tests on a small fleet. Not for production.',
  fast: 'Most estates: alerts within about 30 minutes at a moderate load',
  hourly: 'Most estates: alerts within the hour at a light load',
  sixhourly: 'Large fleets: each run as big as every hour, 45 searches a day',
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
const tileAlertsText = (load: SearchLoad): string =>
  load === 'daily' ? 'No incident alerts, a daily brief of missing senders'
    : isExperimental(load) ? `Within ${alertsText(load)}, ${experimentalGainLine(load)}`
      : `Within ${alertsText(load)}`;
const searchText = (load: SearchLoad, runs: number): string =>
  `Search: ${meter(load)} ${runs.toLocaleString('en-US')} ${runs === 1 ? 'search' : 'searches'} a day${isExperimental(load) ? `, about ${searchesVsRecommended(load)}× every 15 minutes` : ''}`;
const dailyText = (r: RollCall): string => `Daily brief of missing senders at ${String(r.hour).padStart(2, '0')}:${String(r.minute).padStart(2, '0')} (${r.tz})`;
const sixHourlyText = (r: RollCall): string => `Runs at 00:05, 06:05, 12:05 and 18:05 (${r.tz})`;

export type LoadChoice = { searchLoad: SearchLoad; searchLoadChosenAt: string; rollCall: RollCall };

/** Save / Next stay off while an experimental load is chosen and its box is not ticked (spec 046 D8 step 5). */
export const loadBlocked = (load: SearchLoad, ack: boolean): boolean => isExperimental(load) && !ack;

const fmtN = (n: number): string => Math.round(n).toLocaleString('en-US');

/** Spec 081 D10: the block above the tiles on page 1 of the first-run deploy Modal. */
export const foundText = (d: Discovery): string =>
  `Found while listening: about ${fmtN(d.senders)} senders after your sender keys (${fmtN(d.sendersBefore ?? d.senders)} before), `
  + `about ${fmtN(d.heartbeatsPerHour)} heartbeats an hour from ${fmtN(d.workers)} worker processes. Volume doesn't change Search cost.`;

/** Spec 081 D11: the tile selected when page 1 opens. A saved choice stays; otherwise the recommendation, in local state only. */
export function preselectLoad(chosenAt: string | undefined, saved: SearchLoad, discovery: Discovery | undefined): SearchLoad {
  if (chosenAt) return saved;
  return (discovery && recommendRefresh(discovery).period) || RECOMMENDED_LOAD;
}

/** Spec 078 D3: the Once a day tile is off above its ceiling (also when the count is beyond what Search can hold). */
export const dailyOff = (senders: number | undefined): boolean =>
  senders !== undefined && senders > (LOAD_CEILING.daily.disabledAbove ?? Infinity);

/** The reusable content: tiles, notes, the roll-call time and zone. Controlled by the parent (also page 1 of the first-deploy Modal).
 *  The experimental tiles sit under a collapsed Advanced section that opens on its own when `current` is one of them.
 *  Spec 078: it runs the sender census when it opens (useCensus; `census` overrides it in tests). The recommendation is
 *  advice only: a Tag and a line of text, never a call to onChange. */
export function LoadChoiceBody({ value, onChange, rollCall, onRollCallChange, groups, sources, current, ack, onAckChange, census, discovery, recommendation, onKeysLink, liveCensus, restartNote }: {
  /** Spec 083 D13: a refresh period was chosen and deployed before, so picking another one shows the switch
   *  confirmation (the button that saves the pick is the confirmation). */
  restartNote?: boolean;
  discovery?: Discovery;
  /** Called when the Sender keys link is followed (the first-run Modal closes itself). */
  onKeysLink?: () => void;
  recommendation?: { period?: SearchLoad; basis: number; why: string };
  value: SearchLoad; onChange: (l: SearchLoad) => void;
  rollCall: RollCall; onRollCallChange: (r: RollCall) => void;
  groups: number; sources: number;
  current?: SearchLoad;
  ack: boolean; onAckChange: (v: boolean) => void;
  census?: SourceCensus[];
  /** Overrides what useCensus returns (tests, e.g. an errored census). */
  liveCensus?: CensusState;
}) {
  const hook = useCensus();
  const live: CensusState = liveCensus ?? hook;
  // Spec 081 F8: with no census, discovery or recommendation passed in, the 078 census of the last hour is the advice
  // (discoveryFromCensus → recommendRefresh). Advice only: the Tag and the why line, never onChange. An error shows no Tag.
  const adv: CensusAdvice = !census && !discovery && !recommendation ? censusAdvice(live) : { kind: 'none' };
  const seen = census ?? (!live.loading && !live.error ? live.sources : []);
  const rec = recommendLoad(seen);
  const known = seen.length > 0 && rec.total > 0 ? rec : undefined;
  const beyond = !!known && known.total > SEARCH_ROWS_MAX;
  const disc = discovery ?? (adv.kind === 'advice' ? adv.discovery : undefined);
  const rec2 = recommendation ?? (disc ? recommendRefresh(disc) : undefined);
  const recommended: SearchLoad | undefined = adv.kind === 'error' ? undefined
    : rec2 ? (rec2.period ?? RECOMMENDED_LOAD) : known ? known.load : RECOMMENDED_LOAD;
  const recCount = rec2 ? rec2.basis : known ? (known.suspect.length ? known.totalClean : known.total) : 0;
  const haveCount = !!rec2 || !!known;
  const tile = (id: SearchLoad) => {
    const c = cadenceOf(id, rollCall);
    const verdict = disc ? refreshVerdict(id, disc) : known ? loadVerdict(id, known.total) : undefined;
    const off = id === 'daily' && (disc ? verdict?.level === 'over' || verdict?.level === 'beyond' : dailyOff(known?.total));
    const overReason = off && verdict?.level !== 'over' ? loadVerdict('daily', SEARCH_ROWS_MAX).text : undefined;
    return (
      <RadioTile key={id} value={id} description={`Best for: ${BEST_FOR[id]}`} disabled={off}>
        {LOAD_LABEL[id]}
        {id === recommended && <> <Tag size="sm" color="default">{haveCount ? `Recommended for about ${fmtN(recCount)} senders` : 'Recommended'}</Tag></>}
        {isExperimental(id) && <> <Tag size="sm" color="warning">Experimental</Tag></>}
        <div>
          {verdict && <><Text variant="body-sm-normal" color={verdict.level === 'ok' ? 'subtle' : 'warning'}>{verdict.text}</Text><br /></>}
          {overReason && <><Text variant="body-sm-normal" color="warning">{overReason}</Text><br /></>}
          <Text variant="body-sm-normal" color="subtle">{`Alerts: ${tileAlertsText(id)}`}</Text><br />
          <Text variant="body-sm-normal" color="subtle">{`Accuracy: ${ACCURACY_LABEL[id]}`}</Text><br />
          <Text variant="body-sm-normal" color="subtle">{searchText(id, c.runsPerDay)}</Text><br />
          <Text variant="body-sm-normal" color="subtle">{`Overview: at most ${humanAge(c.snapshotMaxAgeS)} old`}</Text>
          {id === 'daily' && <><br /><Text variant="body-sm-normal" color="subtle">{dailyText(rollCall)}</Text></>}
          {id === 'sixhourly' && <><br /><Text variant="body-sm-normal" color="subtle">{sixHourlyText(rollCall)}</Text></>}
        </div>
      </RadioTile>
    );
  };
  const main = OFFERED_LOADS.filter((id) => !isExperimental(id));
  const advanced = OFFERED_LOADS.filter(isExperimental);
  const pick = (v: string) => { const l = normalizeLoad(v); if (l !== value || isExperimental(l)) onAckChange(false); onChange(l); };
  return (
    <div className="stack">
      {discovery?.from === 'listen' && (
        <div>
          <Text>{foundText(discovery)}</Text>
          {discovery.changing.length > 0 && (
            <div>
              <Text color="warning">{`Still changing: ${discovery.changing.map((s) => `${s.input} (${s.worker_group}, ${fmtN(s.senders)})`).join(', ')}.`}</Text>
              {' '}<RouterLink className="lk" to={setupPath('keys')} onClick={onKeysLink}>Sender keys</RouterLink>
            </div>
          )}
        </div>
      )}
      {known && !discovery && (
        <div>
          {adv.kind === 'advice' && adv.why
            ? <><Text color={adv.discovery.changing.length ? 'warning' : 'subtle'}>{adv.why}</Text><br /></>
            : known.suspect.length > 0 && <><Text color="warning">{known.why}</Text><br /></>}
          <Text>{known.suspect.length > 0
            ? `Senders seen in the last hour: about ${fmtN(known.totalClean)} senders, not counting the sources whose names change.`
            : `Senders seen in the last hour: about ${fmtN(known.total)} senders.`}</Text>
          {beyond && <><br /><Text color="warning">{`More than ${fmtN(SEARCH_ROWS_MAX)} senders: beyond what one Pulse count can hold in Search.`}</Text></>}
          {(known.suspect.length > 0 || beyond) && <>{' '}<RouterLink className="lk" to="/sender-names">Sender names</RouterLink></>}
        </div>
      )}
      <RadioGroup name="load-choice" aria-label="How often should Pulse refresh?" value={value} layout="vertical" onChange={(e) => pick(e.target.value)}>
        {main.map(tile)}
        <Collapse title="Advanced" defaultExpanded={isExperimental(current ?? value)}>
          {advanced.map(tile)}
        </Collapse>
      </RadioGroup>
      <Text color="subtle">Volume doesn't change Search cost: a run costs the same however many events a sender sends.</Text>
      {value === 'daily' && <RollCallFields rollCall={rollCall} onChange={onRollCallChange} />}
      {isExperimental(value) && (
        <Alert appearance="warning" title="Experimental">
          {experimentalWarning()}
          <div><Button variant="secondary" size="sm" onClick={() => { onAckChange(false); onChange(RECOMMENDED_LOAD); }}>Use every 15 minutes</Button></div>
          <Checkbox checked={ack} onChange={(e) => onAckChange(e.target.checked)}>I understand every 5 minutes is experimental</Checkbox>
        </Alert>
      )}
      {restartNote && current && value !== current && (
        <Alert appearance="warning" title="This switch restarts the count">{switchConfirmation('refresh period', Date.now())}</Alert>
      )}
      <Text color="subtle">{`Your worker group and source selection (${groups} groups, ${sources} sources) stays as it is.`}</Text>
    </div>
  );
}

/** Standalone Modal. onSave writes searchLoad and searchLoadChosenAt to the settings only, never to Cribl. */
export function LoadChoiceModal({ current, chosen, rollCall, groups, sources, onSave, onClose, census, liveCensus }: {
  current: SearchLoad; chosen: boolean; rollCall: RollCall; groups: number; sources: number; census?: SourceCensus[]; liveCensus?: CensusState;
  onSave: (c: LoadChoice) => Promise<void> | void; onClose: () => void;
}) {
  const start = chosen && (OFFERED_LOADS as readonly SearchLoad[]).includes(current) ? current : RECOMMENDED_LOAD; // keeps the 078 behaviour
  const [load, setLoad] = useState<SearchLoad>(start);
  const [rc, setRc] = useState<RollCall>(rollCall);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await onSave({ searchLoad: load, searchLoadChosenAt: new Date().toISOString(), rollCall: rc }); } finally { setBusy(false); }
  };
  return (
    <Modal isOpen size="lg" title="How often should Pulse refresh?" onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={busy || loadBlocked(load, ack)} onClick={save}>{`Use ${LOAD_LABEL[load].toLowerCase()}`}</Button></>}>
      <LoadChoiceBody value={load} onChange={setLoad} rollCall={rc} onRollCallChange={setRc} groups={groups} sources={sources} current={current} ack={ack} onAckChange={setAck} census={census} liveCensus={liveCensus} restartNote={chosen} />
    </Modal>
  );
}
