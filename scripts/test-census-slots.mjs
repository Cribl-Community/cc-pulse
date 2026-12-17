// Spec 083 review fix T6: the sender census on slots. On slotted settings (kql.ts slotted(s): Every hour, Every 6 hours,
// Once a day, or a coarser group in accuracy) senderCensusQuery bins minutes and sender_minutes on SLOT, and hbOf's
// heartbeatsPerHour is senders × fanout × 3,600 / period (D12). Every 5 / 15 minutes without accuracy keep main's text.
// The census is evaluated in JS over simulated 900 / 3600 s heartbeats (fanout 6) to show fanout and churn are right.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-census-slots-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral',
  '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
build('src/lib/census.ts', 'n.mjs');
build('src/lib/cadence.ts', 'c.mjs');
build('src/lib/settings.ts', 's.mjs');
build('src/lib/kql.ts', 'k.mjs');
build('src/lib/censusRun.ts', 'r.mjs');
const N = await import(join(tmp, 'n.mjs'));
const C = await import(join(tmp, 'c.mjs'));
const S = await import(join(tmp, 's.mjs'));
const K = await import(join(tmp, 'k.mjs'));
const R = await import(join(tmp, 'r.mjs'));

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } else console.log(`ok ${msg}`); };
const set = (searchLoad, accuracy) => ({ ...S.normalizeSettings({ searchLoad, dataset: 'pulse_metrics' }), ...(accuracy ? { accuracy } : {}) });

// ── the query text ──
const MAIN = `dataset="pulse_metrics" _metric=="pulse.heartbeat"
| extend minute = bin(_time, 60)
| summarize senders=dcount(asset), heartbeats=count(), minutes=dcount(minute),
            sender_minutes=dcount(strcat(asset, "|", tostring(minute)))
    by worker_group, input, asset_src`;
t('unslotted query is main\'s text', N.senderCensusQuery('pulse_metrics') === MAIN && N.senderCensusQuery('pulse_metrics', undefined, false) === MAIN);
t('CENSUS_SLOT is kql SLOT', N.CENSUS_SLOT === K.SLOT);
for (const l of ['standard', 'fast']) t(`${l} without accuracy is not slotted`, K.slotted(set(l)) === false);
const slottedCases = [['hourly'], ['sixhourly'], ['daily'], ['fast', { prod: 900 }], ['standard', { prod: 3600 }]];
for (const [l, a] of slottedCases) t(`${l}${a ? ' + coarser group' : ''} is slotted`, K.slotted(set(l, a)) === true);
const qs = N.senderCensusQuery('pulse_metrics', undefined, true);
t('slotted query bins minute on SLOT', qs.includes(`| extend minute = bin(_time, ${K.SLOT})`) && !qs.includes('bin(_time, 60)'));
t('slotted query keeps sender_minutes on that minute and adds period_s', qs.includes('sender_minutes=dcount(strcat(asset, "|", tostring(minute))), period_s=max(coalesce(hb_period_s, 60))'));
t('slotted query keeps its grouping, no sort', /by worker_group, input, asset_src$/.test(qs) && !/sort|eventstats/.test(qs));
const qw = N.senderCensusQuery('pulse_metrics', { startS: 100, endS: 200 }, true);
t('slotted query with a window', qw.startsWith('dataset="pulse_metrics" earliest=100 latest=200 _metric') && qw.includes(K.SLOT));

// ── the census in JS, binned the way the query text says ──
function census(q, hbs) {
  const onSlot = q.includes(`bin(_time, ${N.CENSUS_SLOT})`);
  const withPeriod = q.includes('period_s=max(');
  const groups = new Map();
  for (const h of hbs) {
    const key = `${h.worker_group}|${h.input}|${h.asset_src}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { worker_group: h.worker_group, input: h.input, asset_src: h.asset_src, a: new Set(), n: 0, m: new Set(), sm: new Set(), p: 0 }));
    const step = onSlot ? (h.hb_period_s ?? 60) : 60;
    const minute = Math.floor(h._time / step) * step;
    g.a.add(h.asset); g.n++; g.m.add(minute); g.sm.add(`${h.asset}|${minute}`); g.p = Math.max(g.p, h.hb_period_s ?? 60);
  }
  return [...groups.values()].map((g) => ({ worker_group: g.worker_group, input: g.input, asset_src: g.asset_src, senders: g.a.size,
    heartbeats: g.n, minutes: g.m.size, sender_minutes: g.sm.size, ...(withPeriod ? { period_s: g.p } : {}) }));
}
// `senders` senders × `fanoutN` worker processes, one heartbeat per process per period, over one hour. A sender's
// processes send within the same minute; senders are spread over the period.
function heartbeats(period, senders = 2000, fanoutN = 6) {
  const out = [];
  for (let s = 0; s < senders; s++) {
    const off = (s * 7919) % period;
    for (let w = 0; w < fanoutN; w++) {
      for (let t0 = 0; t0 < 3600; t0 += period) {
        const tt = t0 + Math.min(period - 1, (off - (off % 60)) + w * 5);
        out.push({ worker_group: 'prod', input: 'syslog:in', asset_src: 'host', asset: `h${s}`, _time: tt, hb_period_s: period });
      }
    }
  }
  return out;
}
for (const period of [900, 3600]) {
  const hbs = heartbeats(period);
  const oldRows = census(N.senderCensusQuery('pulse_metrics'), hbs);
  const newRows = census(N.senderCensusQuery('pulse_metrics', undefined, true), hbs);
  const oldSrc = N.bySource(oldRows)[0];
  const newSrc = N.bySource(newRows)[0];
  t(`${period} s: the 60 s census flagged the source (churn ${oldSrc.churn.toFixed(1)})`, oldSrc.suspect === true && oldSrc.churn >= N.CHURN_MAX);
  t(`${period} s: the slot census does not flag it (churn ${newSrc.churn.toFixed(2)})`, newSrc.suspect === false && Math.abs(newSrc.churn - 1) < 0.01);
  t(`${period} s: fanout 6 on slots`, Math.abs(N.fanout(newRows).prod - 6) < 1e-9);
  const d = C.discoveryFromCensus(N.bySource(newRows), newRows);
  t(`${period} s: heartbeatsPerHour = senders × fanout × 3600 / period = the heartbeats in the hour (${d.heartbeatsPerHour} vs ${hbs.length})`,
    Math.abs(d.heartbeatsPerHour - 2000 * 6 * 3600 / period) < 1e-6 && Math.abs(d.heartbeatsPerHour - hbs.length) < 1e-6);
  t(`${period} s: not listed as changing, groups fanout 6, workers 6`, d.changing.length === 0 && Math.abs(d.groups[0].fanout - 6) < 1e-9 && d.workers === 6);
  // D12's rowsPerRun reads the group's fanout per slot: Every hour on 900 s gives 6 × 130 / 15 = 52 rollup rows per sender.
  if (period === 900) {
    const rows = C.rowsPerRun('hourly', d);
    t('900 s: rowsPerRun hourly rollup ≈ 52 per sender', Math.abs(rows.pulse_rollup / 2000 - 52) < 0.01);
  }
}
// A window that does not start on a slot still gives a churn under CHURN_MAX.
{
  const hbs = heartbeats(900).map((h) => ({ ...h, _time: h._time + 100 }));
  const rows = census(N.senderCensusQuery('pulse_metrics', undefined, true), hbs);
  const src = N.bySource(rows)[0];
  t(`900 s, window off the slot: not suspect (churn ${src.churn.toFixed(2)})`, src.suspect === false && src.churn < N.CHURN_MAX);
}
// 60 s heartbeats: the unslotted path is unchanged (× 60), and 60 s rows on a slotted census give the same numbers.
{
  const hbs = heartbeats(60, 500, 3);
  const rows = census(N.senderCensusQuery('pulse_metrics'), hbs);
  const d = C.discoveryFromCensus(N.bySource(rows), rows);
  t('60 s: heartbeatsPerHour = senders × fanout × 60', d.heartbeatsPerHour === 500 * N.fanout(rows).prod * 60 && Math.abs(d.heartbeatsPerHour - hbs.length) < 1e-6);
  const rowsSlot = census(N.senderCensusQuery('pulse_metrics', undefined, true), hbs);
  t('60 s rows on a slotted census: same numbers', C.discoveryFromCensus(N.bySource(rowsSlot), rowsSlot).heartbeatsPerHour === d.heartbeatsPerHour);
}
t('censusPeriods: coarsest period per group, 60 without', JSON.stringify(N.censusPeriods([{ worker_group: 'a', period_s: 900 }, { worker_group: 'a', period_s: 60 }, { worker_group: 'b' }])) === '{"a":900,"b":60}');

// ── runCensus passes slot to the query, and does not reuse a count from the other grid ──
async function run(opts, kv) {
  const posts = []; const store = { ...(kv ? { 'census/latest': kv } : {}) };
  const req = async (path, init) => {
    if (init?.method === 'POST') { posts.push(init.json.query); return { items: [{ id: 'j1' }] }; }
    if (path.endsWith('/status')) return { items: [{ status: 'completed' }] };
    return '';
  };
  await R.runCensus('pulse_metrics', { req, kvGet: async (k, f) => store[k] ?? f, kvPut: async (k, v) => { store[k] = v; }, now: () => 10_000, sleep: async () => {}, demo: false, ...opts });
  return { posts, store };
}
{
  const a = await run({ slot: true });
  t('runCensus slot: true posts the slotted query and marks the cache', a.posts[0] === N.senderCensusQuery('pulse_metrics', undefined, true) && a.store['census/latest'].slot === true);
  const b = await run({});
  t('runCensus without slot posts main\'s query, cache is {at, rows}', b.posts[0] === MAIN && Object.keys(b.store['census/latest']).join() === 'at,rows');
  const c = await run({ slot: true }, { at: 9_000, rows: [] });
  t('a 60 s cached count is not reused on a slotted setting', c.posts.length === 1);
  const d = await run({}, { at: 9_000, rows: [] });
  t('a 60 s cached count is reused without slot', d.posts.length === 0);
  const e = await run({ slot: true }, { at: 9_000, rows: [], slot: true });
  t('a slotted cached count is reused on a slotted setting', e.posts.length === 0);
}
process.exit(fail ? 1 : 0);
