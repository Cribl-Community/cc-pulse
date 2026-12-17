import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, Card, Table, Tag, Text, type TagColor } from '@capra/core';
import { ReloadOutlined } from '@capra/icons';
import { hostMode } from '../lib/host';
import { lookbackSeconds } from '../lib/kql';
import { healthChecks, summarize, type HealthCheck, type HealthInput, type HealthStatus } from '../lib/health';
import { loadHealthInput, type HealthLoaderArgs } from '../lib/healthData';
import { warmupEndsS } from '../lib/rollup';
import { formatTs } from '../lib/timefmt';
import type { Tz } from '../lib/timescope';
import { demoHealthInput } from '../lib/demo';
import { lanes, orderRows, STATUS_LABEL, summaryLine, LANE_LABEL } from '../lib/healthView';
import { cols, vis } from '../lib/table';

const COLS = ['status', 'title', 'detail', 'fix'];
import { useMountedLoad } from './useMountedLoad';
import { DiagnosticsModal } from './DiagnosticsModal';

const TONE: Record<HealthStatus, TagColor> = { ok: 'success', warn: 'warning', fail: 'danger', unknown: 'default' };

export type HealthSectionArgs = Omit<HealthLoaderArgs, 'nowMs'> & {
  rollupOldestS?: number;
  rollup?: 'auto' | 'off';
  lookback?: string;
  tz?: Tz;
};

/**
 * Spec 044 §4 (mockup C): the Health check section, id "health". Reads only (GET); it never starts a search job,
 * and loads on mount and on "Check again", never on a timer. (The census in `args` is the page's: Settings → Health
 * counts it, spec 078 D1.)
 */
function useHealthChecks(args: HealthSectionArgs, reloadKey = 0, onLoaded?: (at: number) => void) {
  const [input, setInput] = useState<HealthInput | null>(null);
  const [busy, setBusy] = useState(false);
  const demo = hostMode() === 'demo';
  const run = async (alive: () => boolean) => {
    setBusy(true);
    try {
      // Demo (plain npm run dev): the five demo groups' input, built locally. No request at all.
      const next = hostMode() === 'demo' ? demoHealthInput(Date.now()) : await loadHealthInput({ ...args, nowMs: Date.now() });
      if (alive()) { setInput(next); onLoaded?.(Date.now()); }
    } catch { /* loadHealthInput does not throw; keep the old rows */ }
    if (alive()) setBusy(false);
  };
  // Live: the snapshot is the page's own (the Overview's rows), which can land after the GETs. The newest one is
  // used at render, so it shows without another request.
  const snapshot = args.snapshot;
  // Spec 063: the deployed mode and the warm-up end come from the same page state, so they follow it too.
  const { rollupMode, rollupReadyAtMs } = args;
  // Spec 078 D1/D4: the census too. It is counted on demand and can land after the GETs (or be counted again on
  // Check again), so the newest one, with its `at`, is used at render, not the one the checks loaded with.
  const { census, censusAt, censusRows } = args;
  const checks = useMemo(() => {
    if (!input) return null;
    const withRollup = (i: HealthInput): HealthInput => ({ ...i, rollupMode, ...(rollupReadyAtMs !== undefined ? { rollupReadyAtMs } : {}) });
    const withCensus = (i: HealthInput): HealthInput => {
      const rest: HealthInput = { ...i };
      delete rest.census; delete rest.censusAt; delete rest.censusRows;
      return census ? { ...rest, census, ...(censusAt !== undefined ? { censusAt } : {}), ...(censusRows ? { censusRows } : {}) } : rest;
    };
    return healthChecks(demo ? input : withCensus(withRollup({ ...input, snapshot })));
  }, [input, demo, snapshot, rollupMode, rollupReadyAtMs, census, censusAt, censusRows]);
  const mounted = useMountedLoad((alive) => { void run(alive); });
  const firstKey = useRef(reloadKey);
  useEffect(() => { if (reloadKey !== firstKey.current) { firstKey.current = reloadKey; void run(mounted); } }, [reloadKey]); // eslint-disable-line
  return { checks, busy, run, mounted };
}

/** Setup's one-line summary ("Health: 2 problems, 1 warning"), linking to Settings → Health. Reads only (GET). */
export function HealthSummary({ args }: { args: HealthSectionArgs }) {
  const { checks } = useHealthChecks(args);
  const { hash } = useLocation();
  useEffect(() => { if (hash === '#health') document.getElementById('health')?.scrollIntoView({ block: 'start' }); }, [hash, checks]);
  return (
    <div className="span-12 row" id="health">
      <Text variant="body-md-semibold">Health:</Text>
      <Text>{checks ? summaryLine(summarize(checks)) : 'Checking…'}</Text>
      <Link className="lk" to="/settings/health">See the checks</Link>
    </div>
  );
}

export function HealthSection({ args, bare, reloadKey, onLoaded }: { args: HealthSectionArgs; bare?: boolean; reloadKey?: number; onLoaded?: (at: number) => void }) {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const { checks, busy, run, mounted } = useHealthChecks(args, reloadKey, onLoaded);
  const [showAll, setShowAll] = useState(false);
  const [diag, setDiag] = useState(false);
  const loaded = checks !== null;
  useEffect(() => { if (hash === '#health') document.getElementById('health')?.scrollIntoView({ block: 'start' }); }, [hash, loaded]);

  const all = checks ?? [];
  const rows = orderRows(all, showAll);
  const sum = summarize(all);
  const nowS = Date.now() / 1000;
  const lookbackS = args.lookback ? lookbackSeconds(args.lookback) : 0;
  const warmupEnd = args.rollupOldestS !== undefined ? warmupEndsS(args.rollupOldestS, lookbackS) : undefined;
  const warmupRow = args.rollup === 'auto' && args.load !== 'daily' && args.lookback && args.tz && warmupEnd !== undefined && nowS < warmupEnd
    ? <Text color="subtle">{`Learning until ${formatTs(warmupEnd, args.tz)}`}</Text> : null;
  const rollupReadyAtMs = args.rollupReadyAtMs;
  return (
    <div className="span-12" id="health"><Card>
      {!bare && <Card.Header><Card.Title>Health check</Card.Title>
        <Card.Description><Link className="lk" to="/docs/health-check">Learn more</Link></Card.Description>
        {/* Spec 061 D1: the same diagnostics bundle as Setup's Search card menu and the error page. */}
        <Card.Action><Button variant="secondary" size="sm" onClick={() => setDiag(true)}>Download diagnostics…</Button></Card.Action>
      </Card.Header>}
      {diag && <DiagnosticsModal onClose={() => setDiag(false)} rollupReadyAtS={rollupReadyAtMs !== undefined ? rollupReadyAtMs / 1000 : undefined} />}
      <Card.Content>
        <div className="stack">
          {/* On the Health tab the page header carries "Checked N minutes ago" and Check again. */}
          {!bare && <div className="row">
            <Text variant="body-md-semibold">{checks ? summaryLine(sum) : 'Checking…'}</Text>
            <span className="sp" />
            <Button variant="secondary" size="sm" leadingIcon={ReloadOutlined} disabled={busy} onClick={() => { void run(mounted); }}>Check again</Button>
          </div>}
          <div className="row" data-lanes>
            {lanes(all).map((l) => (
              <div key={l.lane} className="stack-sm" data-lane={l.lane}>
                <div className="row"><Text variant="body-sm-semibold">{l.label}</Text><Tag color={TONE[l.status]}>{STATUS_LABEL[l.status]}</Tag></div>
                <Text variant="body-xs-normal" color="subtle">{l.line}</Text>
              </div>))}
          </div>
          {warmupRow}
          {checks && <Table density="compact" appearance="flat" aria-label="Health checks" items={rows.map((r) => ({ ...r, key: r.id }))}
            visibleColumns={vis(COLS)} columns={cols([
              { id: 'status', label: 'Status', render: (_v: string, r: HealthCheck) => <Tag color={TONE[r.status]}>{STATUS_LABEL[r.status]}</Tag> },
              { id: 'title', label: 'Checked', render: (_v: string, r: HealthCheck) => <Text>{`${LANE_LABEL[r.lane]}: ${r.title}`}</Text> },
              { id: 'detail', label: 'Found', render: (_v: string, r: HealthCheck) => <Text>{r.detail}</Text> },
              { id: 'fix', label: 'Fix', render: (_v: string, r: HealthCheck) => (r.fix
                ? <Button variant="tertiary" size="sm" onClick={() => navigate(r.fix!.to)}>{r.fix.label}</Button> : null) },
            ])} />}
          {checks && all.length > 0 && <div className="row">
            <Button variant="tertiary" size="sm" onClick={() => setShowAll((v) => !v)}>{showAll ? 'Show problems and warnings only' : `Show all ${all.length} checks`}</Button>
          </div>}
        </div>
      </Card.Content>
    </Card></div>
  );
}
