import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Collapse, Radio, RadioGroup, Text } from '@capra/core';
import { ReloadOutlined } from '@capra/icons';
import { runSearch } from '../lib/api';
import { loadKeys } from '../lib/deploy';
import { listenQuery, sendersAfter, sourceKeys, splitListenRows, type KeyOption, type ProbeRow, type SourceKeys, type SourceTotal } from '../lib/keyProbe';
import { startAutoRefresh, updatedAgo, type ListenWin } from '../lib/listenStep';
import { chosenKeys, currentBySource, inGroups, keysSummary, LISTEN_LONGER, NOT_SEEN, sourceId, STEADY_SLOTS } from '../lib/keysStep';
import type { AppSettings } from '../lib/settings';
import { sourceKeyOf } from '../lib/novelty';
import { Section } from './ui';

const FLAG_TEXT: Record<string, string> = {
  ip: 'IP address', port: 'values carry a port: every new connection is a new sender', 'one-name': 'every event gets the same name',
};

/** What the step reports upward: the sources and the keys on the groups today. */
export type KeysState = { sources: SourceKeys[]; current: Record<string, Record<string, string>> };

/**
 * Spec 080 D6, step 3 of the Setup guide (mockup B). One row per source with every probed key, the recommendation
 * preselected. Reads (GET and one ad-hoc search) only: the chosen keys are written by the final Deploy plan.
 */
export function SetupKeys({ demo, settings, win, onWin, readWin, groups, source, picks, onPick, onState, onDetails, nav }: {
  /** Spec 082 D9: only this source (`syslog:in_x`), from the Overview's Measure keys. */
  source?: string;
  demo: boolean; settings: AppSettings; win: ListenWin | null; onWin: (w: ListenWin) => void; readWin: () => Promise<ListenWin | null>;
  /** Picks by sourceId (`<group>/<input>`), not by input: the same input id exists on every group. */
  groups: string[]; picks: Record<string, string>; onPick: (source: string, rule: string) => void;
  onState: (s: KeysState | null) => void;
  /** F8 opens the source Drawer from here. */
  onDetails?: (s: SourceKeys) => void;
  nav: () => ReactNode;
}) {
  const [rows, setRows] = useState<ProbeRow[]>([]);
  const [totals, setTotals] = useState<SourceTotal[]>([]);
  const [current, setCurrent] = useState<Record<string, Record<string, string>>>({});
  const [updatedMs, setUpdatedMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const alive = useRef(true);

  const refresh = async () => {
    if (!win || demo) return;
    setLoading(true);
    try {
      const end = Math.min(Math.floor(Date.now() / 1000) + 60, win.endS + 60);
      const all = splitListenRows(await runSearch(listenQuery(settings.dataset, win.startS, end), String(win.startS - 60), String(end), 120_000, 10_000));
      const only = <T extends { input: string }>(l: T[]): T[] => (source ? l.filter((r) => sourceKeyOf(r.input) === source) : l);
      const res = { rows: only(inGroups(all.rows, groups)), totals: only(inGroups(all.totals, groups)) };
      const gs = groups.length ? groups : [...new Set(res.totals.map((t) => t.worker_group))];
      const cur: Record<string, Record<string, string>> = {};
      // loadKeys, not kvGet(…, {}): a failed read is not "no keys", so the table never shows today's rules as auto.
      for (const g of gs) cur[g] = await loadKeys(g);
      if (!alive.current) return;
      setRows(res.rows); setTotals(res.totals); setCurrent(cur); setUpdatedMs(Date.now()); setErr('');
    } catch (e) {
      if (alive.current) setErr(`Could not read what Pulse has heard: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      if (alive.current) setLoading(false);
    }
  };
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    alive.current = true;
    if (demo) void import('../lib/demo').then((d) => { if (alive.current) { const r = d.probeResult(); setRows(r.rows as unknown as ProbeRow[]); setTotals(r.totals as unknown as SourceTotal[]); setUpdatedMs(Date.now()); } });
    if (!demo && !win) void readWin().then((w) => {
      if (alive.current && w && typeof w.startS === 'number' && typeof w.endS === 'number') onWin(w);
    }, () => undefined);
    return () => { alive.current = false; };
  }, []); // eslint-disable-line
  useEffect(() => { const t = setInterval(() => setNowMs(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => (win && !demo ? startAutoRefresh(() => { void refreshRef.current(); }) : undefined), [win?.startS, win?.endS, demo]); // eslint-disable-line

  // Per group and input: the same input id (syslog:in_syslog) on two groups keeps each group's own rule.
  const sources = sourceKeys(rows, totals, currentBySource(current));
  const sig = JSON.stringify([rows, totals, current]);
  useEffect(() => { onState(updatedMs ? { sources, current } : null); }, [sig, updatedMs]); // eslint-disable-line

  const chosen = chosenKeys(sources, picks);
  const sum = sendersAfter(sources, chosen);
  const slots = sources.length ? Math.min(...sources.map((s) => s.slots)) : 0;
  const shortWindow = sources.some((s) => s.slots < STEADY_SLOTS);

  const optionRow = (s: SourceKeys, o: KeyOption) => (
    <Radio key={o.rule} value={o.rule}>{[
      o.rule,
      `${o.senders.toLocaleString('en-US')} sender${o.senders === 1 ? '' : 's'}`,
      `${o.perSlot.toFixed(1)} per slot`,
      `matched ${Math.round(o.matched * 100)} %`,
      ...(o.rule === s.used ? ['used today'] : []),
      ...(o.rule === s.recommended ? ['recommended'] : []),
      ...(o.changing ? ['names change'] : []),
      ...o.flags.map((f) => FLAG_TEXT[f] ?? f),
    ].join(' · ')}</Radio>
  );

  return (
    <>
      <Section span={12} title="Sender keys" description="One row per source with every probed key and the senders it gave. Pulse preselects the steadiest key; you confirm it, and the Deploy step applies it.">
        <div className="stack">
          <Text variant="body-sm-normal" color="subtle">{'To read the counts and flags, see '}<Link className="lk" to="/docs/sender-keys">Choosing sender keys</Link>.</Text>
          {demo && <Alert appearance="info" title="Demo">The demo has no Cribl behind it, so these are canned counts for six sources.</Alert>}
          {!demo && !win && <Alert appearance="info" title="Listen first">The sender keys come from what Pulse hears in the Listen step. Go back and start listening.</Alert>}
          {(win || demo) && <>
            <div className="setup-listen-bar">
              <Text variant="body-sm-semibold">{keysSummary(sum.before, sum.after)}</Text>
              <span className="sp" />
              {!demo && <Text variant="body-sm-normal" color="subtle">{updatedMs ? updatedAgo(updatedMs, nowMs) : loading ? 'Reading…' : 'Not read yet'}</Text>}
              {!demo && <Button variant="secondary" leadingIcon={ReloadOutlined} pending={loading} onClick={() => { void refresh(); }}>Refresh</Button>}
            </div>
            {shortWindow && <Alert appearance="info" title={LISTEN_LONGER}>
              {`Pulse has heard ${slots} minute${slots === 1 ? '' : 's'} so far. Senders that speak every few minutes look like they change in a short window. Go back to the Listen step and choose Listen 10 min more.`}
            </Alert>}
            {err && <Alert appearance="danger" title="Refresh failed">{err}</Alert>}
            {!sources.length && updatedMs && <Text variant="body-sm-normal" color="subtle">No source heard yet. Go back to the Listen step.</Text>}
            {sources.map((s) => {
              const seen = s.options.filter((o) => o.matched > 0);
              const folded = s.options.filter((o) => o.matched === 0);
              const id = sourceId(s);
              const sel = picks[id] ?? s.recommended ?? '';
              return (
                <div key={`${s.worker_group}/${s.input}`} className="stack-sm" data-source={s.input}>
                  <div className="row">
                    <Text variant="body-sm-semibold">{s.input}</Text>
                    <Text variant="body-sm-normal" color="subtle">{`${s.worker_group} · ${s.events.toLocaleString('en-US')} events · ${s.slots} min heard`}</Text>
                    <span className="sp" />
                    <Button size="sm" variant="tertiary" onClick={() => onDetails?.(s)}>Details</Button>
                  </div>
                  {s.recommended
                    ? <Text variant="body-sm-normal" color="subtle">{`Recommended: ${s.why}`}</Text>
                    : <Text variant="body-sm-normal" color="warning">{`${s.why}. `}<Link className="lk" to={`/sender-names?source=${encodeURIComponent(s.input)}`}>Open the Key Advisor on this source</Link></Text>}
                  <RadioGroup name={`key-${s.worker_group}-${s.input}`} aria-label={`Sender key for ${s.input}`} value={sel} layout="vertical" onChange={(e) => onPick(id, e.target.value)}>
                    {seen.map((o) => optionRow(s, o))}
                  </RadioGroup>
                  {folded.length > 0 && (
                    <Collapse title={`${folded.length} ${NOT_SEEN}`}>
                      <RadioGroup name={`key-${s.worker_group}-${s.input}-folded`} aria-label={`Keys not seen for ${s.input}`} value={sel} layout="vertical" onChange={(e) => onPick(id, e.target.value)}>
                        {folded.map((o) => optionRow(s, o))}
                      </RadioGroup>
                    </Collapse>)}
                </div>);
            })}
          </>}
        </div>
      </Section>
      {nav()}
    </>
  );
}
