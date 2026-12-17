import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Button, Drawer, EmptyState, Modal, Skeleton, Table, Tag, Text, TextArea, TextField } from '@capra/core';
import { SetupPulseButton } from '../components/SetupPulseButton';
import { useSnapshotGap } from '../components/useSnapshotGap';
import { PlanRunner } from '../components/PlanRunner';
import { IdTag, Metric, Page, Section, groupPath, srcName } from '../components/ui';
import { runSearch, type Row } from '../lib/api';
import { CaptureError, captureEvents } from '../lib/capture';
import { keyFor, keyPlan, loadKeys, nextKeys } from '../lib/deploy';
import { markKeyApplied } from '../lib/noveltyKnown';
import { settleKeyLoad, specsIfReady, type KeyLoad } from '../lib/scanKeys';
import { refusedDisplayName, saveAssetInfo, saveInventory, type AssetInfo, type ClassRule, type Clusters, type Inventory } from '../lib/inventory';
import { PRESETS, applyJsonFieldHint, jsonFieldHint, keyRuleHelp, candidates, describeRule, describeSpec, keyVerdict, namesWouldChange, noSamplesText, resolve, rulesFor, samplesFromCapture, scanSamplesFinal, showNoSamplesCopy, sourceIdentity, type Candidate, type KeyVerdict, type Sample } from '../lib/identity';
import { scanEstimate, scanRenamedTotal, scanSources, scanSummaryLine, type ScanResult } from '../lib/identityScan';
import { beginScanRows, commitScanRows, noteScanRow, scanRows, staleScanRow, subscribeScanRows } from '../lib/scanKeep';
import { lookbackSeconds, retiredQuery, samplesQuery } from '../lib/kql';
import { fmtDur, type Entity } from '../lib/model';
import { knownSeen, nameConflict, parseNamesCsv, senderLabel, stampLastInput } from '../lib/senderNames';
import { cols, rowsOf, vis } from '../lib/table';
import { usePulse } from '../state';
import { useTimeScope } from '../scopeContext';
import { KeyChangeNotice } from '../components/KeyChangeNotice';
import { beforeChangeText, countedView, gapSources, keyChangeStatus, loadKeyChanges, loadKeyCounts, oldNames, oldNamesLine, pendingChangeText, splitAtChange, packCount, savedCountFor, saveKeyCount, type KeyChange, type KeyRow, type SavedCount } from '../lib/keyChange';
import { normalizeLoad } from '../lib/cadence';
import { capturePointOf } from '../lib/packSources';
import { noAfterPackText, probeSamplesQuery, sampleFromProbeRow, sourceSending } from '../lib/keyProbe';
import { CensusRowsSection } from '../components/CensusRows';
import { MeasureKeysModal } from '../components/MeasureKeys';
import { MEASURE_KEYS } from '../lib/measureKeys';

const CENSUS_DAILY_DESCRIPTION = 'Counted from the last hour of heartbeats, because the daily count did not finish';

const NOT_COUNTED = 'Not counted yet';

type Src = { id: string; group: string; input: string; list: Entity[]; health: ReturnType<typeof sourceIdentity>; how: string };

/** Spec 003: how each source's assets are identified, and a Key Advisor to fix the ones that are not. */
const ORPHAN_S = 86400;

export function Identity() {
  const { fleet, demo, loading, error, updatedAt, refresh, setup, rawInventory, setInventory, inventory, clusters, rules, entities, settings, deployments } = usePulse();
  const [quiet, setQuiet] = useState<{ asset: string; input: string }[]>([]);
  useEffect(() => {
    if (demo || !settings) {
      setQuiet(demo ? [{ asset: 'sw-old-core-01', input: 'syslog:in_syslog:tcp' }] : []);
      return;
    }
    const ac = new AbortController();
    runSearch(retiredQuery(settings), '-7d', 'now', 180_000, 2000, { signal: ac.signal })
      .then((rows) => {
        if (ac.signal.aborted) return;
        setQuiet(rows.flatMap((r) => {
          const asset = String(r.asset ?? '').trim();
          const input = String(r.input ?? '').trim();
          return asset && input ? [{ asset, input }] : [];
        }));
      })
      .catch(() => { if (!ac.signal.aborted) setQuiet([]); });
    const stop = () => ac.abort();
    return stop;
  }, [demo, settings]);
  const busy = loading && !updatedAt;
  const gap = useSnapshotGap(); // R1: rejected snapshot, no rows: the reason and Compute now, not "No source yet"
  const [params, setParams] = useSearchParams();
  const [keyLoad, setKeyLoad] = useState<KeyLoad<Record<string, Record<string, string>>>>({ status: 'loading', stamp: '' });
  const [keysAttempt, setKeysAttempt] = useState(0);
  const { stateAsOf, stateSource } = usePulse();
  const { scope } = useTimeScope();
  // When the counts on screen were computed: the snapshot's computed_at, or the moment a Compute now (or a live
  // fallback) produced them. A rejected snapshot with nothing computed is not known.
  // Demo mode has no snapshot schedule: its key change stays 'waiting' so the notice can be seen.
  const countsAsOf = demo ? undefined : countsComputedAt(stateSource, stateAsOf, updatedAt);
  const [changes, setChanges] = useState<Record<string, Record<string, KeyChange>>>({});
  // Retired in this visit: the notice stays (with its "N names retired") although every old name is muted now.
  const [justRetired, setJustRetired] = useState<Set<string>>(() => new Set());
  // Count now rows per source (in memory only): the table shows them until Pulse's own count has the change.
  const [countedRows, setCountedRows] = useState<Record<string, KeyRow[]>>({});
  // Count now rows kept in KV across a reload, per group and source.
  const [saved, setSaved] = useState<Record<string, Record<string, SavedCount>>>({});
  const noteCounted = (id: string) => (rows: KeyRow[]) => {
    setCountedRows((cur) => ({ ...cur, [id]: rows }));
    const [group = '', input = ''] = id.split('|');
    const change = changes[group]?.[input];
    const packed = change && group && !demo ? packCount(rows, change, Math.floor(Date.now() / 1000)) : undefined;
    if (packed && change && group) {
      setSaved((cur) => ({ ...cur, [group]: { ...cur[group], [change.input]: packed } }));
      // A failed save is ignored: the rows still show in memory.
      try { saveKeyCount(group, change.input, packed).catch(() => undefined); } catch { /* ignored */ }
    }
  };
  const keyGen = useRef(0);
  // The fleet is empty in a snapshot gap, so the deployments/<group> records name the groups too.
  const groups = useMemo(() => [...new Set([...fleet.map((e) => e.group), ...(deployments ?? []).map((d) => d.group)].filter((g): g is string => !!g))].sort(), [fleet, deployments]);
  const stamp = `${demo ? 'demo' : 'live'}|${groups.join(',')}`;
  // Spec 080 D7: the Measure keys confirmation, open with these groups preselected ([] = every group).
  const [measureFor, setMeasureFor] = useState<string[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const out: Record<string, Record<string, KeyChange>> = {};
      const counts: Record<string, Record<string, SavedCount>> = {};
      if (demo) Object.assign(out, (await import('../lib/demo')).keyChanges());
      else await Promise.all(groups.map(async (g) => {
        try { out[g] = await loadKeyChanges(g); } catch { /* a failed read shows no notice */ }
        try { counts[g] = await loadKeyCounts(g); } catch { /* no saved counts */ }
      }));
      if (!cancelled) { setSaved(counts); setChanges(out); }
    })().catch(() => { if (!cancelled) setChanges({}); });
    return () => { cancelled = true; };
  }, [stamp]); // eslint-disable-line react-hooks/exhaustive-deps -- stamp is demo plus the sorted group list
  const savedKeys = keyLoad.status === 'ready' && keyLoad.stamp === stamp ? keyLoad.keys : undefined;
  const keysReady = savedKeys !== undefined;
  useEffect(() => {
    const ticket = ++keyGen.current;
    let cancelled = false;
    setKeyLoad({ status: 'loading', stamp });
    (async () => {
      let load: { status: 'ready'; keys: Record<string, Record<string, string>> } | { status: 'error' };
      try {
        if (import.meta.env.DEV && demo) {
          const all = (await import('../lib/demo')).keys();
          load = await settleKeyLoad(groups, async (g) => all[g] ?? {});
        } else {
          load = await settleKeyLoad(groups, loadKeys);
        }
      } catch {
        load = { status: 'error' };
      }
      if (cancelled || keyGen.current !== ticket) return;
      setKeyLoad(load.status === 'ready' ? { status: 'ready', stamp, keys: load.keys } : { status: 'error', stamp });
    })();
    return () => { cancelled = true; };
  }, [stamp, keysAttempt]); // eslint-disable-line react-hooks/exhaustive-deps -- stamp is demo plus the sorted group list

  const srcs = useMemo<Src[]>(() => [...new Set(fleet.map((e) => `${e.group}|${e.input}`))].sort().map((id) => {
    const [group, input] = id.split('|'); const list = fleet.filter((e) => e.group === group && e.input === input);
    const by: Record<string, number> = {}; list.forEach((e) => { by[e.key_src || 'unknown'] = (by[e.key_src || 'unknown'] ?? 0) + 1; });
    const how = Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k === 'unknown' ? 'pack older than 1.2' : describeRule(k)}${Object.keys(by).length > 1 ? ` (${n})` : ''}`).join(', ');
    return { id, group, input, list, health: sourceIdentity(list.map((e) => ({ asset: e.asset, key_src: e.key_src }))), how };
  }).sort((a, b) => ['weak', 'source', 'fallback', 'strong'].indexOf(a.health.health) - ['weak', 'source', 'fallback', 'strong'].indexOf(b.health.health)), [fleet]);
  // Snapshot gap (D7): no fleet rows, so the changed sources come from keychanges/<group>.
  const gapSrcs = useMemo<Src[]>(() => !gap || srcs.length ? [] : gapSources(new Set(srcs.map((s) => s.id)), changes).map(({ group, input }) => (
    { id: `${group}|${input}`, group, input, list: [], health: sourceIdentity([]), how: NOT_COUNTED }
  )), [gap, srcs, changes]);
  const inGap = gapSrcs.length > 0;
  const tableSrcs = inGap ? gapSrcs : srcs;
  const [censusPick, setCensusPick] = useState<Src | undefined>();
  const dailyLoad = normalizeLoad(settings?.searchLoad) === 'daily';
  const open = tableSrcs.find((s) => s.id === params.get('source')) ?? (!tableSrcs.length && gap && censusPick?.id === params.get('source') ? censusPick : undefined);
  const highlightScan = params.get('scan') === '1';
  const n = (h: string) => srcs.filter((s) => s.health.health === h).length;

  const [advisorScanSamples, setAdvisorScanSamples] = useState<{ sourceId: string; samples: Sample[] } | undefined>(undefined);
  const [scanResults, setScanResults] = useState<Map<string, ScanResult>>(() => scanRows());
  const [scanRunning, setScanRunning] = useState(false);
  const [scanProgress, setScanProgress] = useState<{ done: number; total: number }>();
  const scanAbort = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    return subscribeScanRows(setScanResults);
  }, []);
  useEffect(() => () => { scanAbort.current?.abort(); }, []);

  const startSourceCheck = () => {
    // Spec 080 D15: each source is checked at its capture point, and keyVerdict knows its pack and whether it is sending.
    const list = specsIfReady(srcs.map((s) => ({ id: s.id, group: s.group, input: s.input, point: capturePointOf(s.input), sending: sourceSending(s.list) })), keyLoad, stamp, keyFor);
    if (!list) return;
    scanAbort.current?.abort();
    const ac = new AbortController();
    scanAbort.current = ac;
    const total = list.length;
    const gen = beginScanRows();
    setScanRunning(true);
    setScanProgress({ done: 0, total });
    void (async () => {
      try {
        if (demo) {
          const demoMod = await import('../lib/demo');
          let done = 0;
          for (const s of list) {
            if (ac.signal.aborted) break;
            const rows = demoMod.samples(s.input);
            const samples = rows.map(sampleFromRow);
            noteScanRow(gen, s.id, { verdict: keyVerdict(s.spec, samples, { pack: s.point.pack, sending: s.sending }), samples });
            done++;
            setScanProgress({ done, total });
          }
        } else {
          const map = await scanSources(list, { concurrency: 2, durationS: 10, signal: ac.signal }, (p) => {
            if (p.phase === 'done') {
              setScanProgress({ done: p.done, total: p.total });
              if (p.result) noteScanRow(gen, p.id, p.result);
            }
          });
          // Finished rows stay on Cancel and when leaving the page. scanSources already omits in-flight sources.
          commitScanRows(gen, map);
        }
      } finally {
        if (scanAbort.current === ac) {
          setScanRunning(false);
          setScanProgress(undefined);
          scanAbort.current = undefined;
        }
      }
    })();
  };

  const cancelSourceCheck = () => { scanAbort.current?.abort(); };
  const renamedTotal = scanRenamedTotal(scanResults);

  // Spec 074 D2/D3: changed sources still shown, newest first.
  const nowKc = Math.floor(Date.now() / 1000);
  const loadKc = normalizeLoad(settings.searchLoad);
  const rollKc = settings.rollCall;
  const changed = tableSrcs.flatMap((s) => {
    const change = changes[s.group]?.[s.input];
    if (!change) return [];
    const status = keyChangeStatus({ change, stateAsOf: countsAsOf, load: loadKc, rollCall: rollKc, nowS: nowKc, tz: scope.tz });
    const old = oldNames(s.list.map((e) => ({ asset: e.asset, key_src: e.key_src, last_seen: e.last_seen })), change, nowKc);
    const retired = !justRetired.has(s.id) && old.length > 0 && old.every((o) => s.list.find((e) => e.asset === o.asset)?.state === 'muted');
    const expired = status.phase === 'counted' && nowKc >= change.atS + 86400;
    return expired || retired ? [] : [{ s, change, status, counted: status.phase === 'counted', savedRows: savedCountFor(saved[s.group]?.[s.input], change, status.phase === 'counted') }];
  }).sort((a, b) => b.change.atS - a.change.atS);
  const notCounted = new Set(changed.filter((c) => !c.counted).map((c) => c.s.id));
  const before = new Map(changed.filter((c) => !c.counted).map((c) => [c.s.id, beforeChangeText(c.status, scope.tz)] as const));
  // Spec 074 follow-up: once Count now has answered, the row shows its senders, how they were found and their names,
  // until a Pulse count newer than the change replaces them.
  const counted = new Map(changed.flatMap((c) => {
    const rows = countedRows[c.s.id] ?? c.savedRows;
    if (c.counted || !rows) return [];
    const v = countedView(rows, c.change);
    return v.n ? [[c.s.id, { ...v, health: sourceIdentity(v.rows.map((r) => ({ asset: r.asset, key_src: r.key_src }))) }] as const] : [];
  }));

  // Spec 076: a counted change splits the snapshot rows at the change (from the changes record, so it works after the notice hides).
  const lookbackKc = lookbackSeconds(settings.learning.LOOKBACK);
  const splits = new Map(tableSrcs.flatMap((s) => {
    const change = changes[s.group]?.[s.input];
    if (!change) return [];
    const status = keyChangeStatus({ change, stateAsOf: countsAsOf, load: loadKc, rollCall: rollKc, nowS: nowKc, tz: scope.tz });
    if (status.phase !== 'counted') return [];
    const split = splitAtChange(s.list.map((e) => ({ asset: e.asset, key_src: e.key_src, last_seen: e.last_seen })), change, lookbackKc, nowKc);
    return split ? [[s.id, { split, change, health: sourceIdentity(split.rows.map((r) => ({ asset: r.asset, key_src: r.key_src }))) }] as const] : [];
  }));
  const waitingEmpty = (id: string) => notCounted.has(id) && !counted.has(id);

  const openAdvisor = (s: Src, scanSamples?: Sample[]) => {
    setAdvisorScanSamples(scanSamples !== undefined ? { sourceId: s.id, samples: scanSamples } : undefined);
    setParams((prev) => { const next = new URLSearchParams(prev); next.set('source', s.id); return next; });
  };

  return (
    <Page crumbs={[{ label: 'Sender names' }]} sub={<>How Pulse finds each sender's name in every Cribl source — and how to fix it when the host field is missing or useless. <Link className="lk" to="/docs/sender-names">Learn more</Link>. To choose a key, see <Link className="lk" to="/docs/sender-keys">Choosing sender keys</Link>.</>}>
      <Metric label="Cribl sources watched" value={srcs.length} loading={busy} />
      <Metric label="Identified" value={n('strong')} loading={busy} hint="a name, not an IP" />
      <Metric label="By sender IP only" value={n('fallback')} loading={busy} tag={n('fallback') ? { label: "Relays and NAT", color: "info" } : undefined} hint="relays and NAT can hide senders" />
      <Metric label="Needs a key" value={n('weak') + n('source')} loading={busy} tag={n('weak') + n('source') ? { label: "Action", color: "warning" } : undefined} hint="placeholder names or one entity for the whole Cribl source" />

      <Section title="Cribl sources" description={!tableSrcs.length && gap ? (dailyLoad ? CENSUS_DAILY_DESCRIPTION : gap.description) : 'worst first'} loading={busy} error={error} onRetry={refresh}
        action={srcs.length ? <div className="row wrap stack-sm" style={{ alignItems: 'center' }}>
          {scanRunning && scanProgress
            ? <Text variant="body-sm-normal">{scanSummaryLine(`${scanProgress.done} of ${scanProgress.total} finished`, renamedTotal)}</Text>
            : <Text variant="body-sm-normal" color="subtle">{scanSummaryLine(scanEstimate(srcs.length), renamedTotal)}</Text>}
          {keyLoad.status === 'error' && keyLoad.stamp === stamp && <Text variant="body-sm-normal">Saved sender keys did not load.</Text>}
          {scanRunning
            ? <Button size="sm" variant="secondary" onClick={cancelSourceCheck}>Cancel</Button>
            : keyLoad.status === 'error' && keyLoad.stamp === stamp
              ? <Button size="sm" variant="secondary" onClick={() => setKeysAttempt((n) => n + 1)}>Retry saved keys</Button>
              : keysReady
                ? <Button size="sm" variant={highlightScan ? 'primary' : 'secondary'} autoFocus={highlightScan} onClick={startSourceCheck}>Check all sources</Button>
                : <Button size="sm" variant={highlightScan ? 'primary' : 'secondary'} disabled>Check all sources</Button>}
          <Button size="sm" variant="secondary" disabled={!groups.length} onClick={() => setMeasureFor([])}>{MEASURE_KEYS}</Button>
        </div> : undefined}>
        {measureFor && <MeasureKeysModal groups={groups} initial={measureFor} demo={demo} onClose={() => setMeasureFor(null)} />}
        {!tableSrcs.length && gap ? <div className="stack-sm">
            <Alert appearance="warning" title={gap.title}><div className="stack-sm"><Text>{gap.description}</Text>{gap.cta}</div></Alert>
            <CensusRowsSection labels={{ sample: 'Sample names', choose: 'Choose key', changing: 'Changing' }} onMeasure={(c) => setMeasureFor([c.worker_group])} onChoose={(c) => {
              const id = `${c.worker_group}|${c.input}`;
              setCensusPick({ id, group: c.worker_group, input: c.input, list: [], health: sourceIdentity([]), how: NOT_COUNTED });
              setAdvisorScanSamples(undefined);
              setParams((prev) => { const next = new URLSearchParams(prev); next.set('source', id); return next; });
            }} />
          </div>
          :!tableSrcs.length ? <EmptyState title="No Cribl source yet" description="Deploy Pulse to a worker group first." size="md">{setup === 'not-deployed' ? <SetupPulseButton /> : null}</EmptyState>
          : <>
            {inGap && gap && <Alert appearance="warning" title={gap.title}><div className="stack-sm"><Text>{gap.description}</Text>{gap.cta}</div></Alert>}
            {changed.slice(0, 5).map((c) => (
              <KeyChangeNotice key={`${c.s.id}:${c.savedRows ? 's' : ''}`} savedRows={c.savedRows} change={c.change} sourceName={srcName(c.s.input)} stateAsOf={countsAsOf} load={loadKc}
                rollCall={rollKc} tz={scope.tz} shownN={c.s.list.length} group={c.s.group} onOpen={() => openAdvisor(c.s)}
                onRetired={() => setJustRetired((cur) => new Set(cur).add(c.s.id))} onCounted={noteCounted(c.s.id)} />
            ))}
            {changed.length > 5 && <Text variant="body-sm-normal" color="subtle">{`and ${changed.length - 5} more`}</Text>}
          <Table density="compact" appearance="flat" items={rowsOf(tableSrcs, ['input', 'health', 'assets', 'how', 'examples', 'key', 'check', 'act'])} visibleColumns={vis(['input', 'health', 'assets', 'how', 'examples', 'key', 'check', 'act'])}
            columns={cols([
              { id: 'input', label: 'Cribl source', render: (_, s: Src) => <div className="cell2"><Link className="lk" to={groupPath(s.group, s.input)}>{srcName(s.input)}</Link><Text variant="body-xs-normal" color="subtle">{s.group}</Text></div> },
              { id: 'health', label: 'Name quality', render: (_, s: Src) => { const h = counted.get(s.id)?.health ?? splits.get(s.id)?.health ?? s.health; return <span title={h.why}><IdTag health={h.health} /></span>; } },
              { id: 'assets', label: 'Senders', render: (_, s: Src) => { const cv = counted.get(s.id);
                return cv ? <span className="num" title={`From Count now. Pulse counted ${s.list.length} before the change.`}>{cv.n} <Tag size="sm" color="info">Counted now</Tag></span>
                  : inGap ? <Text color="subtle">{NOT_COUNTED}</Text>
                  : splits.has(s.id) ? <span className="num">{splits.get(s.id)!.split.n}<br /><Text variant="body-xs-normal" color="subtle">{oldNamesLine(splits.get(s.id)!.split, splits.get(s.id)!.change, scope.tz)}</Text></span>
                  : waitingEmpty(s.id) ? <span className="num"><Text color="subtle">{s.list.length}</Text> <Tag size="sm" color="warning">Key changed</Tag></span>
                  : <span className="num">{s.list.length}{notCounted.has(s.id) && <> <Tag size="sm" color="warning">Key changed</Tag></>}</span>; } },
              { id: 'how', label: 'Found by', render: (_, s: Src) => <span className="why-cell">{waitingEmpty(s.id) ? <Text color="subtle">{s.how}</Text> : (counted.get(s.id)?.how ?? splits.get(s.id)?.split.how ?? s.how)}{!counted.has(s.id) && before.get(s.id) ? <><br /><Text variant="body-xs-normal" color="subtle">{before.get(s.id)}</Text></> : null}</span> },
              { id: 'examples', label: 'Sender names', render: (_, s: Src) => counted.has(s.id) || splits.has(s.id) ? <span className="why-cell">{(counted.get(s.id)?.names ?? splits.get(s.id)!.split.names).slice(0, 3).map((a, i) => {
                const named = senderLabel(a, inventory);
                return <span key={a}>{i ? ', ' : ''}{named.label}{named.received ? <> <Text variant="body-xs-normal" color="subtle">{named.received}</Text></> : null}</span>;
              })}{(counted.get(s.id)?.names ?? splits.get(s.id)!.split.names).length > 3 ? '…' : ''}</span> : inGap ? <Text color="subtle">{NOT_COUNTED}</Text> : <span className="why-cell">{s.list.slice(0, 3).map((e, i) => {
                const named = senderLabel(e.asset, inventory);
                return <span key={e.asset}>{i ? ', ' : ''}{waitingEmpty(s.id) ? <Text color="subtle">{named.label}</Text> : named.label}{named.received ? <> <Text variant="body-xs-normal" color="subtle">{named.received}</Text></> : null}</span>;
              })}{s.list.length > 3 ? '…' : ''}{before.get(s.id) ? <><br /><Text variant="body-xs-normal" color="subtle">{before.get(s.id)}</Text></> : null}</span> },
              { id: 'key', label: 'Key rule', render: (_, s: Src) => <span className="why-cell">{savedKeys ? describeSpec(keyFor(savedKeys[s.group] ?? {}, s.input)) : keyLoad.status === 'error' && keyLoad.stamp === stamp ? 'Keys did not load' : '…'}</span> },
              { id: 'check', label: 'Check', render: (_, s: Src) => <CheckVerdictCell result={scanResults.get(s.id)} onVerdict={() => {
                const r = scanResults.get(s.id);
                if (r && !('error' in r) && 'verdict' in r) openAdvisor(s, r.samples);
              }} /> },
              { id: 'act', label: '', render: (_, s: Src) => <Button size="sm" variant={s.health.health === 'strong' ? 'tertiary' : 'secondary'} disabled={!keysReady} onClick={() => openAdvisor(s)}>{s.health.health === 'strong' ? 'Change' : 'Choose key'}</Button> }])} /></>}
      </Section>

      <SenderNamesCard busy={busy} demo={demo} fleet={fleet} entities={entities} quiet={quiet} rawInventory={rawInventory} setInventory={setInventory} clusters={clusters} rules={rules} />

      <Section span={12} title="When the host field is missing" description="the rules Pulse tries, in order, for every event">
        <div className="row2">
          <ol className="stack-sm" style={{ paddingLeft: 18 }}>
            <li><Text><b>host</b>, unless it is a placeholder such as localhost, 127.0.0.1 or unknown</Text></li>
            <li><Text>Common host fields: hostname, host.name, ComputerName, Computer, device_name, dvchost, devname, agent.hostname</Text></li>
            <li><Text>The hostname in a syslog header, for raw TCP/UDP sources that do not parse it</Text></li>
            <li><Text>devname= or dvchost= inside the raw event (Fortinet, CEF)</Text></li>
            <li><Text>The sender IP address</Text></li>
            <li><Text>Nothing found: the Cribl source is watched as one entity, so it still alerts when it goes quiet</Text></li>
          </ol>
          <div className="stack-sm"><Text>A key rule per Cribl source replaces this order: a CSV column (Palo Alto serial), a key=value field, a JSON path, a field, a regular expression, or a chain such as <span className="mono">kv:devname | ip</span>. Example JSON path: <span className="mono">json:observer.hostname</span>.</Text>
            <Text color="subtle">Every heartbeat records which rule matched (<code>asset_src</code>), so this page shows how each sender was found. The Key Advisor listens to the Cribl source when the drawer opens, and uses dataset samples only for groups still on pack 1.3 or older.</Text></div>
        </div>
      </Section>

      {open && <KeyAdvisor src={open} current={savedKeys ? (savedKeys[open.group] ?? {}) : undefined}
        change={changes[open.group]?.[open.input]}
        onCounted={noteCounted(open.id)} hasCountRows={counted.has(open.id)}
        onChange={(c) => setChanges((cur) => ({ ...cur, [open.group]: { ...cur[open.group], [open.input]: c } }))}
        keysError={keyLoad.status === 'error' && keyLoad.stamp === stamp}
        scanSamples={advisorScanSamples?.sourceId === open.id ? advisorScanSamples.samples : undefined}
        onClose={() => { setParams({}); setAdvisorScanSamples(undefined); }}
        onSaved={(next) => {
          setKeyLoad((cur) => (
            cur.status === 'ready' && cur.stamp === stamp
              ? { status: 'ready', stamp, keys: { ...cur.keys, [open.group]: next } }
              : cur
          ));
          // Scored against the previous rule. Drop it so Check and the renamed summary follow the saved key.
          staleScanRow(open.id);
        }} />}
    </Page>);
}

type NameRow = { asset: string; name: string; sources: string; lastSeen: number | null; orphan: boolean };

type PendingWrite =
  | { kind: 'one'; asset: string; info: AssetInfo }
  | { kind: 'many'; next: Inventory };

export function SenderNamesCard({ busy, demo, fleet, entities, quiet = [], rawInventory, setInventory, clusters, rules }: {
  busy: boolean; demo: boolean; fleet: Entity[]; entities: Row[];
  /** Gone-quiet rows and any other (asset, input) pairs outside the live fleet. */
  quiet?: { asset: string; input: string }[];
  rawInventory: Inventory; setInventory: (i: Inventory) => void;
  clusters: Clusters; rules: ClassRule[];
}) {
  const seen = useMemo(() => knownSeen(
    entities.map((x) => ({ asset: String(x.asset), input: String(x.input) })),
    quiet,
    rawInventory,
  ), [entities, quiet, rawInventory]);
  const fleetByAsset = useMemo(() => {
    const m = new Map<string, { inputs: Set<string>; lastSeen: number }>();
    fleet.forEach((e) => {
      const cur = m.get(e.asset) ?? { inputs: new Set<string>(), lastSeen: 0 };
      cur.inputs.add(e.input);
      cur.lastSeen = Math.max(cur.lastSeen, e.last_seen);
      m.set(e.asset, cur);
    });
    return m;
  }, [fleet]);
  const rows = useMemo<NameRow[]>(() => {
    const now = Date.now() / 1000;
    return Object.entries(rawInventory)
      .flatMap(([asset, info]) => {
        const dn = info.name?.trim();
        if (!dn) return [];
        const f = fleetByAsset.get(asset);
        const inputs = f ? [...f.inputs].sort() : [];
        const lastSeen = f?.lastSeen ?? null;
        const orphan = !f || (lastSeen !== null && now - lastSeen > ORPHAN_S);
        return [{ asset, name: dn, sources: inputs.map(srcName).join(', '), lastSeen, orphan }];
      })
      .sort((a, b) => a.asset.localeCompare(b.asset));
  }, [rawInventory, fleetByAsset]);

  const [edit, setEdit] = useState<{ mode: 'add' | 'edit'; asset: string; name: string }>();
  const [editErr, setEditErr] = useState<string>();
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pastePreview, setPastePreview] = useState<ReturnType<typeof parseNamesCsv>>();
  const [pending, setPending] = useState<PendingWrite>();
  const [busySave, setBusySave] = useState(false);
  const [saveErr, setSaveErr] = useState<string>();

  const validate = (asset: string, name: string) => {
    const t = name.trim();
    if (!t) return 'Enter a display name.';
    const refusal = refusedDisplayName(t);
    if (refusal) return refusal;
    return nameConflict(rawInventory, seen, asset, t) ?? undefined;
  };

  const applyWrite = async (w: PendingWrite) => {
    if (w.kind === 'one' && w.info.name) {
      const err = validate(w.asset, w.info.name);
      if (err) { setEditErr(err); return; }
    }
    setBusySave(true); setSaveErr(undefined);
    try {
      if (w.kind === 'one') {
        const info = stampLastInput(w.info, w.asset, seen);
        if (demo) setInventory({ ...rawInventory, [w.asset]: { ...info, updatedAt: new Date().toISOString() } });
        else {
          const r = await saveAssetInfo(rawInventory, w.asset, info, { clusters, rules, seen });
          setInventory(r.inv);
          if (r.lookupError) setSaveErr(r.lookupError);
        }
      } else if (demo) setInventory(w.next);
      else {
        const r = await saveInventory(w.next, { clusters, rules, seen });
        setInventory(r.inv);
        if (r.lookupError) setSaveErr(r.lookupError);
      }
      setEdit(undefined); setPasteOpen(false); setPasteText(''); setPastePreview(undefined); setPending(undefined);
    } catch (e) { setSaveErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusySave(false); }
  };

  const queueWrite = (w: PendingWrite) => {
    setSaveErr(undefined);
    if (demo) void applyWrite(w);
    else setPending(w);
  };

  const remove = (asset: string) => {
    const prev = rawInventory[asset] ?? {};
    const { name: _n, ...rest } = prev;
    queueWrite({ kind: 'one', asset, info: { ...rest } });
  };

  const tryEditSave = () => {
    if (!edit) return;
    const asset = edit.asset.trim();
    if (!asset) { setEditErr('Enter the received sender name.'); return; }
    const err = validate(asset, edit.name);
    if (err) { setEditErr(err); return; }
    const prev = rawInventory[asset] ?? {};
    queueWrite({ kind: 'one', asset, info: { ...prev, name: edit.name.trim() } });
  };

  // A preview belongs to the text that produced it. Editing the box drops it so Save
  // stays disabled until Preview runs again, and Save parses the box rather than that preview.
  const onPasteText = (text: string) => { setPasteText(text); setPastePreview(undefined); };

  const previewPaste = () => setPastePreview(parseNamesCsv(pasteText, rawInventory, seen));

  const applyPaste = () => {
    const p = parseNamesCsv(pasteText, rawInventory, seen);
    if (!p.rows.length) { setSaveErr('No valid rows to save.'); return; }
    const next: Inventory = { ...rawInventory };
    p.rows.forEach((row) => { next[row.asset] = stampLastInput({ ...next[row.asset], name: row.name }, row.asset, seen); });
    queueWrite({ kind: 'many', next });
  };

  const now = Date.now() / 1000;

  return (
    <>
      <Section span={12} title="Display names" description="override unreadable received names; alerts and the app show the display name" loading={busy}
        action={<div className="row">
          <Button size="sm" variant="secondary" onClick={() => { setEdit({ mode: 'add', asset: '', name: '' }); setEditErr(undefined); }}>Add</Button>
          <Button size="sm" variant="tertiary" onClick={() => { setPasteOpen((o) => !o); setPastePreview(undefined); }}>Paste CSV</Button>
        </div>}>
        {!rows.length && !pasteOpen
          ? <EmptyState title="No display names yet" description="Add a name for a sender, or paste received,name lines from a spreadsheet." size="md" />
          : <Table density="compact" appearance="flat" items={rowsOf(rows, ['received', 'source', 'display', 'last', 'act'])} visibleColumns={vis(['received', 'source', 'display', 'last', 'act'])}
            columns={cols([
              { id: 'received', label: 'Received name', render: (_, r: NameRow) => <span className="mono">{r.asset}</span> },
              { id: 'source', label: 'Cribl source', render: (_, r: NameRow) => <span className="why-cell">{r.sources || '—'}</span> },
              { id: 'display', label: 'Display name', render: (_, r: NameRow) => <Text variant="body-sm-semibold">{r.name}</Text> },
              { id: 'last', label: 'Last seen', render: (_, r: NameRow) => r.orphan
                ? <Text variant="body-xs-normal" color="subtle">not seen in 24 h</Text>
                : <Text variant="body-xs-normal" color="subtle">{r.lastSeen !== null ? `${fmtDur(now - r.lastSeen)} ago` : '—'}</Text> },
              { id: 'act', label: '', render: (_, r: NameRow) => <div className="row">
                <Button size="sm" variant="tertiary" onClick={() => { setEdit({ mode: 'edit', asset: r.asset, name: r.name }); setEditErr(undefined); }}>Edit</Button>
                <Button size="sm" variant="tertiary" onClick={() => remove(r.asset)} pending={busySave}>Remove</Button>
              </div> },
            ])} />}
        {pasteOpen && <div className="stack-sm" style={{ marginTop: 12 }}>
          <TextArea label="Paste CSV" value={pasteText} onChange={onPasteText} autoSize={{ minRows: 4, maxRows: 10 }} placeholder={'received,name\n10.1.2.3,fw-paris-01'} helperText="One received name and display name per line. A header row received,name is ignored." />
          <div className="row">
            <Button size="sm" variant="secondary" onClick={previewPaste}>Preview</Button>
            <Button size="sm" variant="primary" disabled={!pastePreview?.rows.length} pending={busySave} onClick={applyPaste}>Save valid rows</Button>
          </div>
          {pastePreview && <div className="stack-sm">
            {pastePreview.rows.length > 0 && <Table density="compact" appearance="flat" items={rowsOf(pastePreview.rows, ['asset', 'name', 'notSeen'])} visibleColumns={vis(['asset', 'name', 'notSeen'])}
              columns={cols([
                { id: 'asset', label: 'Received', render: (_, row) => <span className="mono">{row.asset}</span> },
                { id: 'name', label: 'Display name', render: (_, row) => row.name },
                { id: 'notSeen', label: 'In fleet', render: (_, row) => <Text color="subtle">{row.notSeen ? 'not in fleet' : 'yes'}</Text> },
              ])} />}
            {pastePreview.errors.length > 0 && <div className="stack-sm">{pastePreview.errors.map((e) => (
              <Text key={e.line} variant="body-xs-normal" color="subtle">Line {e.line}: {e.reason}</Text>
            ))}</div>}
          </div>}
        </div>}
        {saveErr && <Alert appearance="warning" title="Lookup not updated">{saveErr}</Alert>}
      </Section>

      {edit && <Drawer isOpen onClose={() => setEdit(undefined)} title={edit.mode === 'add' ? 'Add display name' : 'Edit display name'} width={440}
        footer={<div className="row"><Button variant="secondary" onClick={() => setEdit(undefined)}>Cancel</Button>
          <Button variant="primary" pending={busySave} onClick={tryEditSave}>Save</Button></div>}>
        <div className="stack">
          <TextField label="Received name" value={edit.asset} onChange={(v) => setEdit((p) => p ? { ...p, asset: v } : p)} disabled={edit.mode === 'edit'}
            helperText="The sender key Pulse receives in heartbeats — unchanged in searches and links." />
          <TextField label="Display name" value={edit.name} onChange={(v) => { setEdit((p) => p ? { ...p, name: v } : p); setEditErr(undefined); }}
            helperText={editErr ?? 'Shown in alerts and across the app. Up to 80 characters. A comma is not allowed.'} />
        </div>
      </Drawer>}

      <Modal isOpen={!!pending} title="Replace Search lookups?" confirmButtonText="Save" onClose={() => setPending(undefined)}
        onConfirm={() => { const w = pending!; setPending(undefined); void applyWrite(w); }}>
        <Text>Pulse writes the inventory to app storage and replaces the Search lookups pulse_names.csv and pulse_assets.csv. Existing lookup rows not in this inventory are removed.</Text>
      </Modal>
    </>
  );
}

function CheckVerdictCell({ result, onVerdict }: { result?: ScanResult; onVerdict?: () => void }) {
  if (!result) return <Text color="subtle">—</Text>;
  if ('error' in result) return <Tag size="sm" color="warning">Capture failed</Tag>;
  if ('stale' in result) return <Tag size="sm" color="warning">Check again</Tag>;
  return (
    <button type="button" className="check-verdict-hit" onClick={onVerdict} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left' }}>
      <CheckVerdictTag verdict={result.verdict} />
    </button>
  );
}

function CheckVerdictTag({ verdict }: { verdict: KeyVerdict }) {
  const extra = (verdict.status === 'better' || verdict.status === 'relay') && verdict.best
    ? <Text variant="body-xs-normal" color="subtle">{`${verdict.best.spec}, ${verdict.best.distinct} sender${verdict.best.distinct === 1 ? '' : 's'}`}</Text>
    : null;
  const renamed = verdict.renamed > 0
    ? <Text variant="body-xs-normal" color="subtle">{namesWouldChange(verdict.renamed)}</Text>
    : null;
  const tag = (() => {
    switch (verdict.status) {
      case 'ok': return <Tag size="sm" color="success">OK</Tag>;
      case 'better': return <Tag size="sm" color="warning">Better key</Tag>;
      case 'relay': return <Tag size="sm" color="info">Looks like a relay</Tag>;
      case 'none': return <Tag size="sm" color="default">No events</Tag>;
      case 'measure': return <Tag size="sm" color="info">Measure keys</Tag>;
      default: return <Tag size="sm" color="default">No events</Tag>;
    }
  })();
  return extra || renamed ? <div className="stack-sm" style={{ gap: 4 }}>{tag}{extra}{renamed}</div> : tag;
}

function sampleFromRow(r: Row): Sample {
  let fields: Record<string, unknown> = {};
  try { fields = JSON.parse(String(r.fields_json ?? '{}')); } catch { /* keep empty */ }
  return { raw: String(r.raw_sample ?? ''), fields, src_ip: String(r.src_ip ?? '') };
}

/** Spec 074 D2: when the counts on screen were computed (epoch s). A Compute now or a live fallback has no stateAsOf,
 *  but its rows were computed at updatedAt. */
function countsComputedAt(source: 'snapshot' | 'live' | 'stale', asOf: number | undefined, updatedAt: Date | undefined): number | undefined {
  if (source === 'live') return updatedAt ? Math.floor(updatedAt.getTime() / 1000) : undefined;
  return asOf;
}

/** Spec 074 D2: a change stops showing once it is counted and 24 h old (the Advisor drops already-muted names itself). */
function keyChangeShown(change: KeyChange, countsAsOf: number | undefined, settings: { searchLoad: unknown; rollCall: { hour: number; minute?: number; tz: string } }, tz: 'local' | 'utc'): boolean {
  const nowS = Math.floor(Date.now() / 1000);
  const st = keyChangeStatus({ change, stateAsOf: countsAsOf, load: normalizeLoad(settings.searchLoad), rollCall: settings.rollCall, nowS, tz });
  return !(st.phase === 'counted' && nowS >= change.atS + 86400);
}

function KeyAdvisor({ src, current, keysError = false, scanSamples, change, hasCountRows = false, onChange, onCounted, onClose, onSaved }: {
  src: Src; current: Record<string, string> | undefined; keysError?: boolean; scanSamples?: Sample[]; change?: KeyChange; hasCountRows?: boolean; onChange: (c: KeyChange) => void; onCounted?: (rows: KeyRow[]) => void;
  onClose: () => void; onSaved: (k: Record<string, string>) => void;
}) {
  const { settings, demo, refresh, deployments, stateAsOf, stateSource, updatedAt, fleet } = usePulse();
  const advisorAsOf = demo ? undefined : countsComputedAt(stateSource, stateAsOf, updatedAt);
  const { scope } = useTimeScope();
  const pendingStatus = change ? keyChangeStatus({ change, stateAsOf: advisorAsOf, load: normalizeLoad(settings.searchLoad), rollCall: settings.rollCall, nowS: Math.floor(Date.now() / 1000), tz: scope.tz }) : undefined;
  const pendingWarning = change && pendingStatus && pendingStatus.phase !== 'counted' && !hasCountRows ? pendingChangeText(change, pendingStatus, scope.tz) : '';
  const pack = useMemo(() => {
    const rec = deployments?.find((d) => d.group === src.group);
    const p = rec?.pack;
    return typeof p === 'string' ? p : undefined;
  }, [deployments, src.group]);
  // Spec 080 D13: the source's capture point. A pack source is captured after its pack, a global source as today.
  const point = useMemo(() => capturePointOf(src.input), [src.input]);
  const srcPack = point.pack;
  const sending = sourceSending(src.list);
  const [samples, setSamples] = useState<Sample[]>();
  const [err, setErr] = useState<string>();
  // Capture fallback copy (zero events, node-refused, any other failure). Kept off `err` so a
  // dataset result still renders the suggestion list, and a later search failure cannot replace it.
  const [captureMsg, setCaptureMsg] = useState<string>();
  const [origin, setOrigin] = useState<'live' | 'dataset' | 'check' | 'probe'>();
  // True only after live capture returned no events and the dataset query also returned none.
  const [bothEmpty, setBothEmpty] = useState(false);
  const [liveMeta, setLiveMeta] = useState<{ duration: number; n: number }>();
  const [listening, setListening] = useState<{ left: number; seen: number }>();
  const [lastCaptureS, setLastCaptureS] = useState(10);
  // current is undefined until keys/<group> has loaded. Seed the rule from that map once it arrives
  // (a Check verdict can open this drawer while the load is still in flight; keyFor({}) would show auto).
  const [seededId, setSeededId] = useState(() => (current !== undefined ? src.id : ''));
  const [spec, setSpec] = useState(() => (current !== undefined ? keyFor(current, src.input) : ''));
  const [rulePick, setRulePick] = useState<{ text: string; list: Candidate[] }>();
  // Content, not object identity: a missing group is `?? {}`, a new object on every parent render.
  const loadedKeysKey = current === undefined ? undefined : JSON.stringify(current);
  // Keyed on the loaded keys and this source id. Not during render — that set state while painting.
  useEffect(() => {
    if (current === undefined) return;
    setSeededId(src.id);
    setSpec(keyFor(current, src.input));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loaded keys by content (loadedKeysKey) and this source id
  }, [loadedKeysKey, src.id, src.input]);
  const specReady = current !== undefined && seededId === src.id;
  const gen = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const stopTimer = () => { if (timer.current) { clearInterval(timer.current); timer.current = undefined; } };

  const loadDataset = async (ticket: number, message: string, opts?: { captureEmpty?: boolean }) => {
    if (ticket !== gen.current) return;
    const captureEmpty = opts?.captureEmpty === true;
    setCaptureMsg(message);
    setOrigin('dataset');
    setLiveMeta(undefined);
    setErr(undefined);
    setSamples(undefined);
    setBothEmpty(false);
    try {
      const rows: Row[] = await runSearch(samplesQuery(settings, src.input), '-24h', 'now', 120_000, 300);
      if (ticket !== gen.current) return;
      setSamples(rows.map(sampleFromRow));
      setBothEmpty(captureEmpty && rows.length === 0);
      setErr(undefined);
      setCaptureMsg(message);
    } catch (e) {
      if (ticket !== gen.current) return;
      setSamples([]);
      setBothEmpty(false);
      setCaptureMsg(message);
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  /**
   * Spec 080 D14: the after-pack capture was empty while the source is sending. Never capture before the pack:
   * read the probe samples (pulse.keysample, taken where Pulse runs), or say why there are none.
   */
  const loadProbeSamples = async (ticket: number, pack: string) => {
    if (ticket !== gen.current) return;
    setOrigin('probe');
    setLiveMeta(undefined);
    setErr(undefined);
    setSamples(undefined);
    setBothEmpty(false);
    setCaptureMsg(undefined);
    const endS = Math.floor(Date.now() / 1000);
    try {
      const rows: Row[] = await runSearch(probeSamplesQuery(settings.dataset, src.input, endS - 86400, endS), '-24h', 'now', 120_000, 25);
      if (ticket !== gen.current) return;
      setSamples(rows.map(sampleFromProbeRow));
      setCaptureMsg(rows.length ? undefined : noAfterPackText(pack));
    } catch (e) {
      if (ticket !== gen.current) return;
      setSamples([]);
      setCaptureMsg(noAfterPackText(pack));
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const startCapture = (durationS: number) => {
    if (import.meta.env.DEV && demo) return;
    setLastCaptureS(durationS);
    const ticket = ++gen.current;
    stopTimer();
    setSamples(undefined);
    setErr(undefined);
    setCaptureMsg(undefined);
    setOrigin(undefined);
    setLiveMeta(undefined);
    setBothEmpty(false);
    setListening({ left: durationS, seen: 0 });
    const started = Date.now();
    const tick = setInterval(() => {
      if (ticket !== gen.current) return;
      const left = Math.max(0, durationS - Math.floor((Date.now() - started) / 1000));
      setListening((cur) => (ticket === gen.current && cur ? { left, seen: cur.seen } : cur));
      if (left <= 0 && timer.current === tick) stopTimer();
    }, 1000);
    timer.current = tick;
    const opts = durationS === 25 ? { durationS: 25, maxEvents: 100, point } : { durationS: 10, maxEvents: 100, point };
    const onEvent = (count: number) => {
      if (ticket !== gen.current) return;
      setListening((cur) => (ticket === gen.current && cur ? { ...cur, seen: count } : cur));
    };
    void (async () => {
      try {
        const events = await captureEvents(src.group, src.input, opts, onEvent);
        if (ticket !== gen.current) return;
        stopTimer();
        setListening(undefined);
        if (events.length) {
          setSamples(samplesFromCapture(events));
          setLiveMeta({ duration: durationS, n: events.length });
          setOrigin('live');
          setCaptureMsg(undefined);
          setErr(undefined);
          return;
        }
        if (srcPack && sending) { await loadProbeSamples(ticket, srcPack); return; }
        await loadDataset(ticket, `No events from ${src.input} in ${durationS} s.`, { captureEmpty: true });
      } catch (e) {
        if (ticket !== gen.current) return;
        stopTimer();
        setListening(undefined);
        if (e instanceof CaptureError && e.kind === 'node-refused') {
          await loadDataset(ticket, `A worker in ${src.group} refuses live capture (\`CRIBL_DISABLE_FEATURES=remote_capture\`).`);
          return;
        }
        await loadDataset(ticket, e instanceof Error ? e.message : String(e));
      }
    })();
  };

  useEffect(() => {
    if (scanSamples !== undefined) {
      // No events passes []. That list is not final: capture again, then query dataset samples.
      if (scanSamplesFinal(scanSamples)) {
        ++gen.current;
        stopTimer();
        setListening(undefined);
        setSamples(scanSamples);
        setErr(undefined);
        setCaptureMsg(undefined);
        setOrigin('check');
        setLiveMeta(undefined);
        setBothEmpty(false);
        return () => { gen.current += 1; stopTimer(); };
      }
    }
    if (import.meta.env.DEV && demo) {
      const ticket = ++gen.current;
      stopTimer();
      setListening(undefined);
      setSamples(undefined);
      setErr(undefined);
      setCaptureMsg(undefined);
      setOrigin(undefined);
      setLiveMeta(undefined);
      setBothEmpty(false);
      void (async () => {
        try {
          const rows: Row[] = (await import('../lib/demo')).samples(src.input);
          if (ticket !== gen.current) return;
          setSamples(rows.map(sampleFromRow));
          setErr(undefined);
        } catch (e) {
          if (ticket !== gen.current) return;
          setErr(e instanceof Error ? e.message : String(e));
          setSamples([]);
        }
      })();
      return () => { gen.current += 1; stopTimer(); };
    }
    startCapture(10);
    return () => { gen.current += 1; stopTimer(); };
  }, [src.id, demo, scanSamples]); // eslint-disable-line react-hooks/exhaustive-deps

  const cands = useMemo(() => (samples ? candidates(samples) : []), [samples]);
  const jsonHint = useMemo(() => (samples && specReady ? jsonFieldHint(spec, samples) : undefined), [samples, spec, specReady]);
  const preview = useMemo(() => (samples ?? []).slice(0, 8).map((s) => ({ s, r: resolve({ ...s.fields, _raw: s.raw, src_ip: s.src_ip }, spec) })), [samples, spec]);
  const distinct = new Set(preview.map((p) => p.r.asset)).size;
  const steps = useMemo(() => (specReady && current ? keyPlan(src.group, src.input, spec, current) : []), [specReady, current, src, spec]);
  const changed = specReady && current !== undefined && spec !== keyFor(current, src.input);
  const emptyCopy = noSamplesText({ input: src.input, durationS: lastCaptureS, pack });
  const ruleList = (list: Candidate[], key: string) => (
    <div className="stack-sm">{list.slice(0, 5).map((c) => (
      <button key={`${key}-${c.spec}`} type="button" className={`cand ${spec === c.spec ? 'on' : ''}`} disabled={!specReady} onClick={() => setSpec(c.spec)}>
        <span className="stack-sm" style={{ gap: 2 }}><Text variant="body-sm-semibold">{c.label}</Text>
          <span className="mono muted">{c.examples.join(', ')}</span><Text variant="body-xs-normal" color="subtle">{c.note}</Text></span>
        <span className="stack-sm" style={{ alignItems: 'flex-end', gap: 4 }}><span className="meter"><i style={{ width: `${Math.round(c.coverage * 100)}%` }} /></span>
          <Text variant="body-xs-normal" color="subtle">{Math.round(c.coverage * 100)}% of events</Text></span>
      </button>))}</div>
  );

  return (
    <Drawer isOpen onClose={onClose} title={`Sender key · ${srcName(src.input)}`} width={620}>
      <div className="stack">
        <Alert appearance={src.health.health === 'strong' ? 'success' : 'warning'} title={src.health.health === 'strong' ? 'Senders are identified' : 'Sender names are not reliable'}>{src.health.why}</Alert>
        {listening && <Text>{`Listening to ${src.input} on ${src.group} for ${listening.left} s…`}</Text>}
        {listening && <Text variant="body-xs-normal" color="subtle">{`${listening.seen} events`}</Text>}
        {origin === 'live' && liveMeta && <Text variant="body-xs-normal" color="subtle">{`Live, ${liveMeta.duration} s, ${liveMeta.n} events`}</Text>}
        {origin === 'live' && <Text variant="body-xs-normal" color="subtle">{`Live sample from ${src.group} (not stored)`}</Text>}
        {origin === 'check' && <Text variant="body-xs-normal" color="subtle">{`Check sample from ${src.group} (not stored)`}</Text>}
        {origin === 'dataset' && <Text variant="body-xs-normal" color="subtle">Samples from the dataset, last 24 h</Text>}
        {origin === 'probe' && srcPack && samples && samples.length > 0 && <Text variant="body-xs-normal" color="subtle">{`No live events after pack ${srcPack}. Samples from Measure keys, after the pack, last 24 h`}</Text>}
        {captureMsg && <Alert appearance="warning">{captureMsg}{err && !(samples && samples.length) ? <div>{err}</div> : null}</Alert>}
        {!(import.meta.env.DEV && demo) && <div className="row">
          <Button size="sm" variant="secondary" onClick={() => startCapture(10)}>Capture again</Button>
          <Button size="sm" variant="secondary" onClick={() => startCapture(25)}>Capture 25 s</Button>
        </div>}
        <Text variant="heading-xs">Suggested from {samples ? `${samples.length} samples` : 'samples'}</Text>
        {!samples ? <Skeleton /> : samples.length ? ruleList(cands, 'suggest')
          : err && !captureMsg ? <Alert appearance="warning" title="Samples not available">{err}</Alert>
          : err ? null
          : origin === 'probe' ? null
          : showNoSamplesCopy(emptyCopy, bothEmpty) ? <Text color="subtle">{emptyCopy}</Text> : null}

        <Text variant="heading-xs">Or a known format</Text>
        <div className="chips">{PRESETS.map((p) => <button key={p.spec} className="chip" title={p.hint} disabled={!specReady} onClick={() => setSpec(p.spec)}>{p.label}</button>)}</div>
        <TextField label="Key rule" value={specReady ? spec : ''} onChange={setSpec} disabled={!specReady} helperText={specReady ? keyRuleHelp(spec) : keysError ? 'Saved sender keys did not load.' : 'Loading saved sender keys…'} />
        {jsonHint && <Alert appearance="warning">
          <div className="stack-sm">
            <Text>{jsonHint.text}</Text>
            {jsonHint.replacement && <div><Button onClick={() => setSpec(applyJsonFieldHint(spec, jsonHint))}>{`Use ${jsonHint.replacement}`}</Button></div>}
          </div>
        </Alert>}

        {preview.length > 0 && <div className="stack-sm"><Text variant="heading-xs">Preview on samples</Text>
          <Text variant="body-xs-normal" color="subtle">{distinct} distinct sender{distinct === 1 ? '' : 's'} in {preview.length} samples</Text>
          {preview.slice(0, 4).map(({ s, r }, i) => <div key={i} className="stack-sm" style={{ gap: 4 }}>
            <div className="row"><Text variant="body-sm-semibold">{r.asset}</Text><Text variant="body-xs-normal" color="subtle">via {describeRule(r.src)}</Text></div>
            <div className="sample mono" onMouseUp={(ev) => {
              const rawSel = window.getSelection()?.toString() ?? '';
              if (!rawSel.trim() || !samples?.length) return;
              const text = rawSel.slice(0, 253);
              let start: number | undefined;
              const winSel = window.getSelection();
              if (winSel?.rangeCount) {
                const range = winSel.getRangeAt(0);
                const pre = document.createRange();
                pre.selectNodeContents(ev.currentTarget);
                pre.setEnd(range.startContainer, range.startOffset);
                start = pre.toString().length;
              }
              const e = { ...s.fields, _raw: s.raw, src_ip: s.src_ip };
              setRulePick({ text, list: rulesFor({ text, start }, e, samples) });
            }}>{highlight(s.raw.slice(0, 400), r.asset)}</div>
            {Object.keys(s.fields).length ? <div className="chips">{Object.entries(s.fields).map(([k, v]) => {
              const val = v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
              if (!val) return null;
              return <button key={k} type="button" className="chip" title={k} onClick={() => {
                if (!samples?.length) return;
                const text = val.slice(0, 253);
                const e = { ...s.fields, _raw: s.raw, src_ip: s.src_ip };
                setRulePick({ text, list: rulesFor({ text, field: k }, e, samples) });
              }}><span className="mono">{k}=</span>{val.length > 48 ? `${val.slice(0, 45)}…` : val}</button>;
            })}</div> : null}
          </div>)}</div>}

        {rulePick && samples?.length ? <div className="stack-sm">
          <Text variant="heading-xs">{`Which rule finds ${rulePick.text}?`}</Text>
          {rulePick.list.length ? ruleList(rulePick.list, 'rule') : <Text color="subtle">No rule returns exactly that value on this sample.</Text>}
        </div> : null}

        {keysError && !specReady ? <Alert appearance="warning" title="Saved sender keys did not load">Apply stays off until the keys for this group load, so other sources keep their keys.</Alert>
          : specReady && current ? <>
            {pendingWarning && change && pendingStatus && <Alert appearance="warning">{pendingChangeText(change, pendingStatus, scope.tz)}</Alert>}
            <PlanRunner title="Apply to the worker group" warning={pendingWarning || undefined} steps={changed ? steps : []} onDone={() => {
            // atS comes from the remember step's own result: no KV re-read.
            const atS = steps.find((st) => st.id === 'remember')?.atS;
            if (atS !== undefined) onChange({ input: src.input, spec, prev: keyFor(current, src.input), atS });
            onSaved(nextKeys(current, src.input, spec)); void refresh();
            // Spec 082 D7: the applied key replaces this source's known sender names (and a new source is acknowledged).
            if (!demo) void markKeyApplied(src.group, src.input, spec, fleet ?? src.list)
              .catch((e: unknown) => console.error('[Pulse] could not update the known senders', e));
          }} /></>
          : <div className="stack-sm"><Skeleton /><Text>Loading saved sender keys…</Text></div>}
        {change && keyChangeShown(change, advisorAsOf, settings, scope.tz) && <KeyChangeNotice change={change} sourceName={srcName(src.input)}
          stateAsOf={advisorAsOf} load={normalizeLoad(settings.searchLoad)}
          rollCall={settings.rollCall} tz={scope.tz} shownN={src.list.length} group={src.group} onCounted={onCounted} />}
        <Text variant="body-xs-normal" color="subtle">Existing senders on this source keep their history under the old names.</Text>
      </div>
    </Drawer>);
}

function highlight(text: string, needle: string) {
  if (!needle || needle === '(source)') return text;
  const i = text.indexOf(needle);
  return i < 0 ? text : <>{text.slice(0, i)}<span className="mark">{needle}</span>{text.slice(i + needle.length)}</>;
}
