import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Collapse, Radio, RadioGroup, Table, Tag, Text } from '@capra/core';
import { ReloadOutlined } from '@capra/icons';
import { runSearch } from '../lib/api';
import { groupPeriod, normalizeLoad } from '../lib/cadence';
import { loadKeys } from '../lib/deploy';
import { listenQuery, NAMES_FAIL_MAX, NAMES_SORT_MAX, pendingKey, PROBE_EXTEND_MIN, probedRules, readNames, sendersAfter, sourceKeys, splitListenRows, type KeyOption, type KeyTotal, type NameRow, type ProbeRow, type SourceKeys, type SourceTotal } from '../lib/keyProbe';
import { startAutoRefresh, updatedAgo, type ListenWin } from '../lib/listenStep';
import {
  chosenKeys, countNote, currentBySource, eachMinute, highlightSplit, inGroups, keysSummary, NOT_MEASURED, nameLine, nothingLine, ofSample, preselected, rerunNote, tableOptions, sampleKey, senderNamesLink, sourceId, splitSamples,
  STEADY_SLOTS, verdictText,
} from '../lib/keysStep';
import { captureOfSource, type SourceCapture } from '../lib/sourceDrawer';
import { packOfInput } from '../lib/packSources';
import type { AppSettings } from '../lib/settings';
import { sourceKeyOf } from '../lib/novelty';
import { cols, rowsOf, vis } from '../lib/table';
import { Section } from './ui';
import { SetupKeyDrawer } from './SetupKeyDrawer';

const COLS = ['pick', 'rule', 'names', 'named', 'each', 'notes'];
const fmtN = (n: number): string => n.toLocaleString('en-US');

/** The notes of one key, in words. */
const notesOf = (s: SourceKeys, o: KeyOption): string => [
  ...(o.rule === s.used ? ['used today'] : []),
  ...(o.rule === s.recommended ? ['Recommended'] : []),
  ...(o.flags.includes('ip') ? ['IP address'] : []),
  ...(o.flags.includes('port') ? ['carries a port'] : []),
  ...(o.changing ? ['names change'] : []),
].join(', ');

/** At most this many characters of `_raw` on each side of the name. */
const CLIP = 160;
const clipStart = (t: string): string => (t.length > CLIP ? `…${t.slice(-CLIP)}` : t);
const clipEnd = (t: string): string => (t.length > CLIP ? `${t.slice(0, CLIP)}…` : t);

/** One event's `_raw`, the name highlighted where it appears. */
function RawEvent({ raw, name }: { raw: string; name?: string }) {
  const hl = name ? highlightSplit(raw, name) : undefined;
  if (!hl) return <span className="mono">{clipEnd(raw)}</span>;
  return <span className="mono">{clipStart(hl.before)}<mark>{hl.match}</mark>{clipEnd(hl.after)}</span>;
}

/**
 * Spec 088 D2: Sample events for one source's key. The events are the Details drawer's capture (captureOfSource: one
 * capture per source, shared), taken when the panel first opens and again on Capture again, never on the 60 s timer.
 */
function SamplePanel({ s, rule, demo, dataset }: { s: SourceKeys; rule: string; demo: boolean; dataset: string }) {
  // Open by default on a source that needs a rule; collapsed otherwise.
  const [expanded, setExpanded] = useState(() => !s.recommended);
  const [cap, setCap] = useState<SourceCapture | undefined>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const take = (again: boolean) => {
    setBusy(true); setErr('');
    captureOfSource(s, { demo, dataset }, again).then(
      (c) => { if (alive.current) setCap(c); },
      (e: unknown) => { if (alive.current) setErr(e instanceof Error ? e.message : String(e)); },
    ).finally(() => { if (alive.current) setBusy(false); });
  };
  // The first open takes (or reuses) the capture; nothing else does.
  useEffect(() => { if (expanded && !cap && !busy) take(false); }, [expanded]); // eslint-disable-line

  const sp = cap ? splitSamples(rule, cap.preview) : undefined;
  const pack = packOfInput(s.input);
  return (
    <Collapse title={`Sample events for ${rule}`} isExpanded={expanded} onExpandedChange={setExpanded}
      headerTrailingContentSlot={expanded ? <Button size="sm" variant="tertiary" leadingIcon={ReloadOutlined} pending={busy} onClick={() => take(true)}>Capture again</Button> : undefined}>
      <div className="stack-sm">
        {err && <Alert appearance="danger" title="Capture failed">{`Could not capture events from ${s.input}: ${err}`}</Alert>}
        {!cap && busy && <Text variant="body-sm-normal" color="subtle">Capturing events…</Text>}
        {cap?.origin === 'probe' && <Text variant="body-sm-normal" color="subtle">{`The capture after pack ${pack ?? ''} was empty, so these are Pulse's probe samples from the last 24 h.`}</Text>}
        {sp && !sp.total && <Text variant="body-sm-normal" color="subtle">No events captured. The source may be quiet right now: try Capture again.</Text>}
        {sp && sp.total > 0 && (
          <div className="keys-samples">
            <div className="stack-sm">
              <Text variant="body-sm-semibold">{`Named · ${ofSample(sp.namedCount, sp.total)}`}</Text>
              {sp.named.map((e, i) => {
                const line = nameLine(rule, e);
                return (
                  <div key={`n${i}`} className="keys-sample">
                    {line && <Text variant="body-xs-normal" color="subtle">{line}</Text>}
                    <RawEvent raw={e.sample.raw} name={e.value} />
                  </div>);
              })}
              {!sp.named.length && <Text variant="body-sm-normal" color="subtle">No event in this sample gets a name.</Text>}
            </div>
            <div className="stack-sm">
              <Text variant="body-sm-semibold">{`No name · ${ofSample(sp.unnamedCount, sp.total)}`}</Text>
              {sp.unnamed.map((u, i) => (
                <div key={`u${i}`} className="keys-sample">
                  <RawEvent raw={u.sample.raw} />
                  {u.why && <Text variant="body-xs-normal" color="subtle">{u.why}</Text>}
                </div>))}
              {!sp.unnamed.length && <Text variant="body-sm-normal" color="subtle">Every event in this sample gets a name.</Text>}
            </div>
          </div>)}
      </div>
    </Collapse>
  );
}

/** What the step reports upward: the sources and the keys on the groups today. */
export type KeysState = { sources: SourceKeys[]; current: Record<string, Record<string, string>> };

/**
 * Spec 080 D6, step 3 of the Setup guide (mockup B). One row per source with every probed key, the recommendation
 * preselected. Reads (GET and one ad-hoc search) only: the chosen keys are written by the final Deploy plan.
 */
export function SetupKeys({ demo, settings, win, onWin, readWin, groups, source, picks, onPick, onState, onDetails, onListenMore, nav, extraRules, onExtraRules, writeRules, rerun }: {
  /** Spec 089: a re-run of the guide preselects the key each source uses today, and says how to switch. */
  rerun?: boolean;
  /** Review fix: the drawer only in the guide, where step 5 deploys the pick. Measure keys results link to the Key Advisor. */
  writeRules?: boolean;
  extraRules: Record<string, string[]>; onExtraRules: (f: (r: Record<string, string[]>) => Record<string, string[]>) => void;
  /** Spec 082 D9: only this source (`syslog:in_x`), from the Overview's Measure keys. */
  source?: string;
  demo: boolean; settings: AppSettings; win: ListenWin | null; onWin: (w: ListenWin) => void; readWin: () => Promise<ListenWin | null>;
  /** Picks by sourceId (`<group>/<input>`), not by input: the same input id exists on every group. */
  groups: string[]; picks: Record<string, string>; onPick: (source: string, rule: string) => void;
  onState: (s: KeysState | null) => void;
  /** F8 opens the source Drawer from here. */
  onDetails?: (s: SourceKeys) => void;
  /** D7: back to the Listen step, its *Listen 10 min more?* confirmation open (the extend is a deploy, confirmed there). */
  onListenMore?: () => void;
  nav: () => ReactNode;
}) {
  const [rows, setRows] = useState<ProbeRow[]>([]);
  const [totals, setTotals] = useState<SourceTotal[]>([]);
  const [keyTotals, setKeyTotals] = useState<KeyTotal[]>([]);
  const [names, setNames] = useState<NameRow[]>([]);
  const [namesTop, setNamesTop] = useState(true);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [ruleFor, setRuleFor] = useState<SourceKeys | null>(null);
  /** B3: rules picked in the drawer that the window had not probed, by group: Not measured yet until probe rows come. */
  const [pending, setPending] = useState<Record<string, string[]>>({});
  /** When each pending rule was picked (pendingKey → epoch s): past PENDING_GRACE_S with no row, it names nothing. */
  const [pendingAt, setPendingAt] = useState<Record<string, number>>({});
  const onExtra = (g: string, r: string) => {
    onExtraRules((x) => ({ ...x, [g]: [r, ...(x[g] ?? []).filter((y) => y !== r)] }));
    if (win?.rules && !(win.rules[g] ?? []).includes(r)) {
      setPending((p) => ({ ...p, [g]: [...(p[g] ?? []).filter((y) => y !== r), r] }));
      setPendingAt((p) => ({ ...p, [pendingKey(g, r)]: Math.floor(Date.now() / 1000) }));
    }
  };
  /** sum(senders) of the last read: it picks the sorted names query of the next one. */
  const lastSum = useRef(0);
  /** D1 fallback: a names read has succeeded; how many reads in a row failed only with the names part. */
  const namesRead = useRef(false);
  const namesFails = useRef(0);
  const [namesErr, setNamesErr] = useState('');
  const [current, setCurrent] = useState<Record<string, Record<string, string>>>({});
  const [updatedMs, setUpdatedMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const alive = useRef(true);

  const refresh = async (manual = false) => {
    if (!win || demo) return;
    setLoading(true);
    try {
      const end = Math.min(Math.floor(Date.now() / 1000) + 60, win.endS + 60);
      const sorted = lastSum.current < NAMES_SORT_MAX;
      // D1: names only when readNames says so (T0-1 fallback). If the job with names fails, the same job again without
      // them, so the table still shows. Only when that one works is the failure the names part's; NAMES_FAIL_MAX such
      // failures in a row and the names wait for a manual Refresh. A job that fails both ways is a plain read error.
      let withNames = readNames({ manual, first: !namesRead.current, failed: namesFails.current >= NAMES_FAIL_MAX });
      let namesErrNow = '';
      let all: ReturnType<typeof splitListenRows> | null = null;
      while (!all) {
        try {
          all = splitListenRows(await runSearch(listenQuery(settings.dataset, win.startS, end, sorted, withNames), String(win.startS - 60), String(end), 120_000, 10_000));
        } catch (e) {
          if (!withNames) throw e;
          withNames = false;
          namesErrNow = e instanceof Error ? e.message : String(e);
        }
      }
      if (namesErrNow) {
        namesFails.current += 1;
        if (alive.current) setNamesErr(namesFails.current >= NAMES_FAIL_MAX ? namesErrNow : '');
      }
      const only = <T extends { input: string }>(l: T[]): T[] => (source ? l.filter((r) => sourceKeyOf(r.input) === source) : l);
      const res = { rows: only(inGroups(all.rows, groups)), totals: only(inGroups(all.totals, groups)), keyTotals: only(inGroups(all.keyTotals, groups)), names: only(inGroups(all.names, groups)) };
      lastSum.current = res.rows.reduce((n, r) => n + r.senders, 0);
      const gs = groups.length ? groups : [...new Set(res.totals.map((t) => t.worker_group))];
      const cur: Record<string, Record<string, string>> = {};
      // loadKeys, not kvGet(…, {}): a failed read is not "no keys", so the table never shows today's rules as auto.
      for (const g of gs) cur[g] = await loadKeys(g);
      if (!alive.current) return;
      // A read without the names part keeps the names of the last one that had it.
      if (withNames) { setNames(res.names); setNamesTop(sorted); namesRead.current = true; namesFails.current = 0; setNamesErr(''); }
      setRows(res.rows); setTotals(res.totals); setKeyTotals(res.keyTotals); setCurrent(cur); setUpdatedMs(Date.now()); setErr('');
    } catch (e) {
      if (alive.current) setErr(`Could not read the sender keys: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      if (alive.current) setLoading(false);
    }
  };
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    alive.current = true;
    if (demo) void import('../lib/demo').then((d) => { if (alive.current) { const r = d.probeResult(); setRows(r.rows as unknown as ProbeRow[]); setTotals(r.totals as unknown as SourceTotal[]); setKeyTotals(r.keyTotals as unknown as KeyTotal[]); setNames((r.names ?? []) as unknown as NameRow[]); setUpdatedMs(Date.now()); } });
    if (!demo && !win) void readWin().then((w) => {
      if (alive.current && w && typeof w.startS === 'number' && typeof w.endS === 'number') onWin(w);
    }, () => undefined);
    return () => { alive.current = false; };
  }, []); // eslint-disable-line
  useEffect(() => { const t = setInterval(() => setNowMs(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => (win && !demo ? startAutoRefresh(() => { void refreshRef.current(); }) : undefined), [win?.startS, win?.endS, demo]); // eslint-disable-line

  // Per group and input: the same input id (syslog:in_syslog) on two groups keeps each group's own rule.
  const sources = sourceKeys(rows, totals, currentBySource(current), names, namesTop, { keyTotals, picks, ...(win?.rules ? { probed: probedRules(win.rules, pending, rows, { since: pendingAt }) } : {}) });
  const sig = JSON.stringify([rows, totals, keyTotals, current, names]);
  useEffect(() => { onState(updatedMs ? { sources, current } : null); }, [sig, updatedMs]); // eslint-disable-line

  const chosen = chosenKeys(sources, picks, !!rerun);
  const sum = sendersAfter(sources, chosen);

  const namesCell = (s: SourceKeys, o: KeyOption) => {
    if (o.measured === false) return <Text variant="body-sm-normal" color="subtle">{NOT_MEASURED}</Text>;
    // A key with events always has names: none in hand means they were not read yet (D1 fallback), never "none".
    if (!o.names.length) {
      return demo ? <Text color="subtle">not read yet</Text> : (
        <div className="row">
          <Text variant="body-sm-normal" color="subtle">not read yet</Text>
          <Button size="sm" variant="tertiary" pending={loading} onClick={() => { void refresh(true); }}>Read names</Button>
        </div>);
    }
    const extra = Math.max(0, o.senders - Math.min(3, o.names.length));
    return (
      <div className="stack-sm">
        {!o.namesTop && <Text variant="body-xs-normal" color="subtle">for example</Text>}
        {o.names.slice(0, 3).map((n) => <Text key={n.value} variant="body-sm-normal">{`${n.value} · ${fmtN(n.events)} events`}</Text>)}
        {extra > 0 && <div><Button size="sm" variant="tertiary" onClick={() => onDetails?.(s)}>{`+ ${fmtN(extra)} more`}</Button></div>}
      </div>);
  };
  const tableRow = (s: SourceKeys, o: KeyOption) => ({
    id: o.rule, rule: o.rule, o, s, pick: o.rule, names: o.rule, named: o.matched, each: o.measured === false ? '' : eachMinute(o, s.slots), notes: notesOf(s, o),
  });

  return (
    <>
      <Section span={12} title="Sender keys" description="One row per source with every probed key and the senders it gave. Pulse preselects the steadiest key; you confirm it, and the Deploy step applies it.">
        <div className="stack">
          <Text variant="body-sm-normal" color="subtle">{'To read the counts and flags, see '}<Link className="lk" to="/docs/sender-keys">Choosing sender keys</Link>.</Text>
          {demo && <Alert appearance="info" title="Demo">The demo has no Cribl behind it, so these are canned counts and names.</Alert>}
          {!demo && !win && <Alert appearance="info" title="Listen first">The sender keys come from what Pulse hears in the Listen step. Go back and start listening.</Alert>}
          {(win || demo) && <>
            <div className="setup-listen-bar">
              <Text variant="body-sm-semibold">{keysSummary(sum.before, sum.after, sources.length)}</Text>
              <span className="sp" />
              {!demo && <Text variant="body-sm-normal" color="subtle">{updatedMs ? updatedAgo(updatedMs, nowMs) : loading ? 'Reading…' : 'Not read yet'}</Text>}
              {!demo && <Button variant="secondary" leadingIcon={ReloadOutlined} pending={loading} onClick={() => { void refresh(true); }}>Refresh</Button>}
            </div>
            {err && <Alert appearance="danger" title="Refresh failed">{err}</Alert>}
            {!err && namesErr && <Alert appearance="warning" title="Names not read">{`The names part of the read failed ${NAMES_FAIL_MAX} times in a row while the rest worked, so the keys show without names. Refresh tries again. ${namesErr}`}</Alert>}
            {!sources.length && updatedMs && <Text variant="body-sm-normal" color="subtle">No source heard yet. Go back to the Listen step.</Text>}
            {sources.map((s) => {
              const id = sourceId(s);
              const sel = picks[id] ?? preselected(s, !!rerun) ?? '';
              const verdict = rerun ? [verdictText(s), rerunNote(s)].filter(Boolean).join(' ') : verdictText(s);
              // Keys that found nothing are text, not radios; the key used today stays in the table.
              const inTable = tableOptions(s, picks[id]);
              const nl = nothingLine(s, picks[id]);
              const shownRules = new Set(inTable.map((o) => o.rule));
              const zero = s.options.filter((o) => o.measured !== false && o.matched === 0 && !shownRules.has(o.rule)).map((o) => o.rule);
              const expanded = !!open[id];
              const sampleRule = sampleKey(s, sel || undefined);
              const short = s.slots < STEADY_SLOTS;
              const note = countNote(s, groupPeriod(normalizeLoad(settings.searchLoad), settings.accuracy?.[s.worker_group]));
              const status = short ? { label: 'Listening', color: 'info' as const }
                : !s.recommended ? { label: 'Needs a rule', color: 'warning' as const }
                : s.recommended === s.used ? { label: 'Keep', color: 'success' as const }
                : { label: 'Change', color: 'info' as const };
              return (
                <div key={`${s.worker_group}/${s.input}`} className="stack-sm" data-source={s.input}>
                  <div className="row">
                    <Text variant="body-sm-semibold">{s.input}</Text>
                    <Text variant="body-sm-normal" color="subtle">{`${s.worker_group} · ${fmtN(s.events)} events`}</Text>
                    <Tag size="sm" color={status.color}>{status.label}</Tag>
                    <Text variant="body-sm-normal" color="subtle">{`heard ${s.slots} min`}</Text>
                    <span className="sp" />
                    <Button size="sm" variant="tertiary" onClick={() => onDetails?.(s)}>Details</Button>
                  </div>
                  {short && (
                    <div className="keys-warn row">
                      <Text variant="body-sm-normal">{`Heard for ${s.slots} minute${s.slots === 1 ? '' : 's'} only. Senders that speak every few minutes look like they change in a short window.`}</Text>
                      {!demo && onListenMore && <Button size="sm" variant="secondary" onClick={onListenMore}>{`Listen ${PROBE_EXTEND_MIN} min more…`}</Button>}
                    </div>)}
                  {note && <Text variant="body-sm-normal" color="subtle">{note}</Text>}
                  <Text variant="body-sm-normal" color={s.recommended ? 'subtle' : 'warning'}>{verdict}</Text>
                  {writeRules && <div><Button size="sm" variant="secondary" onClick={() => setRuleFor(s)}>Write a rule for this source…</Button></div>}
                  {!writeRules && !s.recommended && <Link className="lk" to={senderNamesLink(s)}>Write a rule in Sender names →</Link>}
                  <RadioGroup name={`key-${s.worker_group}-${s.input}`} aria-label={`Sender key for ${s.input}`} value={sel} layout="vertical" onChange={(e) => onPick(id, e.target.value)}>
                    <Table density="compact" appearance="flat" aria-label={`Keys for ${s.input}`} items={rowsOf(inTable.map((o) => tableRow(s, o)), COLS)} visibleColumns={vis(COLS)}
                      columns={cols([
                        { id: 'pick', label: '', render: (_v: string, r: { o: KeyOption }) => <Radio value={r.o.rule} aria-label={`Use ${r.o.rule} for ${s.input}`} /> },
                        { id: 'rule', label: 'Key' },
                        { id: 'names', label: 'Names it found', render: (_v: string, r: { o: KeyOption }) => namesCell(s, r.o) },
                        { id: 'named', label: 'Events named', render: (_v: number, r: { o: KeyOption }) => {
                          if (r.o.measured === false) return <span />;
                          const pc = Math.round(r.o.matched * 100);
                          const low = r.o.matched < 0.95;
                          return (<div className="keys-named"><span className={`meter${low ? ' warn' : ''}`}><i style={{ width: `${pc}%` }} /></span>
                            <span className={low ? 'pct-warn' : undefined}>{`${pc} %`}</span></div>);
                        } },
                        { id: 'each', label: 'Each minute' },
                        { id: 'notes', label: '' },
                      ])} />
                  </RadioGroup>
                  {nl && (
                    <div className="row">
                      <Text variant="body-sm-normal" color="subtle">
                        {`${zero.length} other key${zero.length === 1 ? '' : 's'} found no name in this source: ${(expanded ? zero : nl.shown).join(', ')}${nl.more > 0 && !expanded ? ' and' : ''}`}
                      </Text>
                      {nl.more > 0 && !expanded && <Button size="sm" variant="tertiary" onClick={() => setOpen((p) => ({ ...p, [id]: true }))}>{`${nl.more} more`}</Button>}
                    </div>)}
                  {sampleRule && <SamplePanel s={s} rule={sampleRule} demo={demo} dataset={settings.dataset} />}
                </div>);
            })}
          </>}
        </div>
      </Section>
      {ruleFor && <SetupKeyDrawer key={sourceId(ruleFor)} group={ruleFor.worker_group} input={ruleFor.input} sourceId={sourceId(ruleFor)}
        spec={picks[sourceId(ruleFor)] ?? ruleFor.recommended ?? ''} window={win} extraRules={extraRules[ruleFor.worker_group] ?? []} demo={demo} onWin={onWin}
        onPick={onPick} onExtra={onExtra} onClose={() => setRuleFor(null)} />}
      {nav()}
    </>
  );
}
