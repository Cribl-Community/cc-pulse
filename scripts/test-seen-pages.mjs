// Spec 084 D11b (pages): the _seen read (range, cache), the not_seen rows, the "not seen since <time>, <duration>" label.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'seen-pages-'));
const bundle = (src, name) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, name)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, name));
};
const NS = await bundle('src/lib/notSeen.ts', 'ns.mjs');
const SN = await bundle('src/lib/seen.ts', 'sn.mjs');
const S = await bundle('src/lib/settings.ts', 's.mjs');
const R = await bundle('src/lib/rollup.ts', 'r.mjs');
const CE = await bundle('src/lib/census.ts', 'c.mjs');

let fail = 0;
const t = (msg, ok) => { if (!ok) { fail++; console.log(`FAIL ${msg}`); } else console.log(`ok ${msg}`); };

const settings = S.normalizeSettings({ dataset: 'pulse_metrics', searchLoad: 'fast' });
const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/084/seen.json'), 'utf8'));

/* ── the read: seenReadQuery over the whole SEEN_READ_S, cached in memory for CENSUS_TTL_S (never in KV) ── */
{
  const calls = [];
  let clock = 1_000_000_000_000;
  const deps = {
    search: async (query, earliest, latest) => { calls.push({ query, earliest, latest }); return structuredClone(fx.seen); },
    now: () => clock,
  };
  NS.clearSeenCache();
  const a = await NS.readSeen(settings, deps);
  t('first read searches once', calls.length === 1 && !a.cached && a.rows.length === fx.seen.length);
  t('the search is seenReadQuery', calls[0].query === SN.seenReadQuery(settings));
  t(`earliest is -${R.SEEN_READ_S / 3600}h (the whole 74 h)`, calls[0].earliest === '-74h' && R.SEEN_READ_S === 266400 && calls[0].latest === 'now');
  clock += (CE.CENSUS_TTL_S - 1) * 1000;
  const b = await NS.readSeen(settings, deps);
  t('inside CENSUS_TTL_S: cached, no search', calls.length === 1 && b.cached === true && b.rows.length === fx.seen.length);
  const other = await NS.readSeen(S.normalizeSettings({ dataset: 'pulse_metrics_pq', searchLoad: 'fast' }), deps);
  t('another dataset is not served from the cache', calls.length === 2 && !other.cached && calls[1].query.includes('pulse_metrics_pq_seen'));
  clock += CE.CENSUS_TTL_S * 1000;
  const c = await NS.readSeen(S.normalizeSettings({ dataset: 'pulse_metrics_pq', searchLoad: 'fast' }), deps);
  t('past CENSUS_TTL_S: searches again', calls.length === 3 && !c.cached);
  const err = await NS.readSeen(settings, { ...deps, force: true, search: async () => { throw new Error('boom'); } });
  t('a failed search gives no rows and the error, never throws', err.rows.length === 0 && err.error === 'boom');
  const src = readFileSync(join(root, 'src/lib/notSeen.ts'), 'utf8') + readFileSync(join(root, 'src/components/useNotSeen.ts'), 'utf8');
  t('the _seen rows never go to KV (one row per sender is far over the ~40 KB a KV value holds)', !/\bkvPut\b|\bkvGet\b/.test(src));
}

/* ── the rows: withKnown on fixtures/seen.json, kept to not_seen ── */
{
  const rows = NS.notSeenRows(structuredClone(fx.snapshot), structuredClone(fx.seen), fx.nowS);
  const want = fx.expected.filter((r) => r.state === 'not_seen');
  t(`not_seen rows = the fixture's (${want.length})`, want.length > 0 && rows.length === want.length);
  for (const w of want) {
    const r = rows.find((x) => x.worker_group === w.worker_group && x.input === w.input && x.asset === w.asset);
    t(`${w.worker_group}/${w.asset}: last_seen and silence`, !!r && r.last_seen === w.last_seen && (w.first_seen === undefined || r.first_seen === w.first_seen) && Math.abs(r.silent_s - w.silent_min * 60) < 1e-6);
  }
  t('snapshot senders seen or missing are not listed as not seen', !rows.some((r) => fx.snapshot.some((s) => s.state !== 'not_seen' && s.asset === r.asset && s.worker_group === r.worker_group && s.input === r.input)));
  t('fw-04 (31 days silent) is forgotten', !rows.some((r) => r.asset === 'fw-04'));
  t('most recently seen first', rows.every((r, i) => i === 0 || rows[i - 1].last_seen >= r.last_seen));
  // A roll-call snapshot's own not_seen row is listed too, once.
  const nowS = 1_800_000_000;
  const rc = NS.notSeenRows([{ worker_group: 'g', input: 'i', asset: 'a', state: 'not_seen', last_seen: nowS - 7200, silent_min: 120 }],
    [{ worker_group: 'g', input: 'i', asset: 'a', first_seen: nowS - 86400, last_seen: nowS - 7200 }], nowS);
  t('a roll-call not_seen row is counted once', rc.length === 1 && rc[0].silent_s === 7200);
  const none = NS.notSeenRows(structuredClone(fx.snapshot), [], fx.nowS);
  t('empty _seen: only the roll call\'s own not_seen row (fw-07)', none.length === 1 && none[0].asset === 'fw-07');
  t('no snapshot not_seen and empty _seen: nothing not seen', NS.notSeenRows(fx.snapshot.filter((r) => r.state !== 'not_seen'), [], fx.nowS).length === 0);
}

/* ── the label: "not seen since <time>, <duration>" ── */
{
  const nowS = Date.UTC(2026, 11, 17, 10, 0, 0) / 1000;
  const h2 = nowS - 7200;
  t('2 h ago, UTC', NS.notSeenLabel(h2, nowS, 'utc') === 'not seen since 2026-12-17 08:00:00, 2.0 h');
  const d6 = nowS - 6 * 86400;
  t('6 days ago, UTC', NS.notSeenLabel(d6, nowS, 'utc') === 'not seen since 2026-12-11 10:00:00, 6.0 d');
  const rows = NS.notSeenRows([], [{ worker_group: 'g', input: 'i', asset: 'h2', first_seen: h2, last_seen: h2 }], nowS);
  t('row h2 renders its time and duration', rows.length === 1 && NS.notSeenLabel(rows[0].last_seen, nowS, 'utc') === 'not seen since 2026-12-17 08:00:00, 2.0 h');
}

/* ── the pages use it ── */
{
  const src = (p) => readFileSync(join(root, p), 'utf8');
  const hook = src('src/components/useNotSeen.ts');
  t('the hook reads _seen through readSeen and merges with withKnown (notSeenRows)', /readSeen\(/.test(hook) && /notSeenRows\(/.test(hook));
  for (const p of ['src/pages/Overview.tsx', 'src/pages/Assets.tsx']) {
    const c = src(p);
    t(`${p} lists and counts the not-seen senders`, /useNotSeen\(/.test(c) && /notSeenLabel\(/.test(c) && /notSeen\.length/.test(c));
  }
  const ns = src('src/lib/notSeen.ts');
  t('notSeen.ts calls seenReadQuery and withKnown', /\bseenReadQuery\(/.test(ns) && /\bwithKnown\(/.test(ns));
  const cad = await bundle('src/lib/cadence.ts', 'cad.mjs');
  t("Once a day tile: 'Seen today or not'", cad.ACCURACY_LABEL.daily === 'Seen today or not');
}

process.exit(fail ? 1 : 0);
