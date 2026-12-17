#!/usr/bin/env node
// Spec 083 T3 (outside-review minors): (a) recommendRefresh wording from alertsText / rowsPerRun, (b) the rollup backfill
// window holds a whole bucket on Every 6 hours, (c) confirmRows names PULSE_HB_PERIOD_S and its value, (d) the Sender
// page caption follows the sender's own period, (e) a coarser slot shows no gap or dip every bin (gaps rollup, fleet,
// Sender activity), with Every 5 / 15 minutes without accuracy unchanged.
// Run: node scripts/test-t3-minors.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-t3-'));
const esbuild = await import('esbuild');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const build = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
};
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/app-ui/cc-pulse', location: { href: 'http://org/', origin: 'http://org' },
  addEventListener() {}, removeEventListener() {}, getCriblUser: async () => ({ id: 'u1', username: 'alice' }) };
const S = await build('src/lib/settings.ts', 'settings');
const K = await build('src/lib/kql.ts', 'kql');
const C = await build('src/lib/cadence.ts', 'cadence');
const R = await build('src/lib/rollup.ts', 'rollup');
const M = await build('src/lib/model.ts', 'model');
const F = await build('src/lib/fleetRun.ts', 'fleetRun');
const src = (p) => readFileSync(join(root, p), 'utf8');

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}${ok && ok !== false ? ` (${ok})` : ''}`); } else console.log(`ok ${msg}`); };
const st = (o) => S.normalizeSettings({ rollup: 'auto', ...o });

/* ── (a) recommendRefresh reasons ── */
{
  const disc = (n) => ({ from: 'census', senders: n, heartbeatsPerHour: n * 60, workers: 2, changing: [] });
  const h = C.recommendRefresh(disc(20000));
  t('(a) 20,000 senders → Every hour', h.period === 'hourly');
  t(`(a) Every hour says alerts within ${C.alertsText('hourly')}, not 90 minutes`, (h.why.includes(`alerts within ${C.alertsText('hourly')}`) && C.alertsText('hourly') === 'about 2 hours' && !/90 minutes/.test(h.why)) || h.why);
  const d6 = disc(45000);
  const six = C.recommendRefresh(d6);
  t('(a) 45,000 senders → Every 6 hours', six.period === 'sixhourly');
  t('(a) Every 6 hours makes no "as big as on Every hour" claim', !/as big as/.test(six.why) || six.why);
  const rows = (l) => Math.max(...Object.values(C.rowsPerRun(l, d6)));
  const m = (r) => `${(r / 1e6).toFixed(r >= 1e7 ? 0 : 1)} M`;
  t('(a) Every 6 hours names its own and Every hour\'s heartbeats per run (rowsPerRun)', six.why.includes(`about ${m(rows('sixhourly'))} heartbeats, against ${m(rows('hourly'))} on Every hour`) || six.why);
  t('(a) Every 6 hours names its alert delay (alertsText) and searches per day', (six.why.includes(`alerts within ${C.alertsText('sixhourly')}`) && six.why.includes('46 searches a day instead of 146')) || six.why);
  t('(a) Every 6 hours still says Not tested above 10,000 (check-081)', /Not tested above 10,000/.test(six.why));
  t('(a) cadence.ts has no hard-coded 90 minutes', !/90 minutes/.test(src('src/lib/cadence.ts')));
}

/* ── (b) the backfill window writes the last complete bucket ── */
{
  for (const l of ['standard', 'fast', 'hourly']) t(`(b) ${l}: prime window stays 3600 s`, R.rollupPrimeS(l) === 3600);
  t('(b) sixhourly: prime window 7200 s', R.rollupPrimeS('sixhourly') === 7200 && R.rollupPrimeText('sixhourly') === 'the last 2 hours');
  // The query bounds, evaluated as written: bucket >= bin(now - P, sp) + sp and bucket < bin(now, sp).
  const bin = (x, n) => Math.floor(x / n) * n;
  for (const l of ['fast', 'hourly', 'sixhourly']) {
    const s = st({ searchLoad: l });
    const sp = R.rollupSpanOf(l), P = R.rollupPrimeS(l);
    const q = K.rollupQuery(s, P);
    const lo = q.match(/where bucket >= bin\(now\(\) - (\d+), (\d+)\) \+ (\d+) and bucket < bin\(now\(\), (\d+)\)/);
    t(`(b) ${l}: the backfill query reads the prime window (${P} s, bucket ${sp})`, !!lo && +lo[1] === P && +lo[2] === sp);
    let empty = 0;
    for (let now = 1_800_000_000; now < 1_800_000_000 + 2 * 86400; now += 137) {
      const from = bin(now - P, sp) + sp, to = bin(now, sp);
      if (to <= from || from < now - P) empty++;
    }
    t(`(b) ${l}: every run writes at least one whole bucket inside the window`, empty === 0 || `${empty} empty`);
  }
  const bin6 = (x) => Math.floor(x / 3600) * 3600;
  t('(b) the old 3600 s window wrote nothing on Every 6 hours', bin6(1_800_001_234 - 3600) + 3600 >= bin6(1_800_001_234));
  const dep = src('src/lib/deploy.ts');
  t('(b) deploy.ts primes with rollupPrimeS', /const PRIME_S = rollupPrimeS\(normalizeLoad\(s\.searchLoad\)\)/.test(dep) && /rollupQuery\(s, PRIME_S\), `-\$\{PRIME_S\}s`/.test(dep));
}

/* ── (c) confirmRows names the heartbeat period write ── */
{
  const step = (id, title, detail) => ({ id, title, detail, run: async () => '' });
  const lanes = [
    { id: 'prod', title: 'prod', steps: [step('prod/pack', 'Install / upgrade pack cribl-pulse 1.5.0'), step('prod/hb-period', 'Heartbeat period on prod: 900 s', 'pack variable PULSE_HB_PERIOD_S = 900 on prod')] },
    { id: 'dmz', title: 'dmz', steps: [step('dmz/hb-period', 'Heartbeat period on dmz: 3600 s', 'pack variable PULSE_HB_PERIOD_S = 3600 on dmz')] },
  ];
  const rows = F.confirmRows(lanes, [{ group: 'prod', installed: '1.4.0', mode: 'all', inputs: [] }], 'pulse_lake');
  const prod = rows.filter((r) => r.where === 'prod'), dmz = rows.filter((r) => r.where === 'dmz');
  t('(c) prod: the pack row and a heartbeat period row', (prod.length === 2 && prod[1].text === 'pack variable PULSE_HB_PERIOD_S set to 900 s on this group (one heartbeat every 15 minutes)') || JSON.stringify(prod));
  t('(c) dmz (only the period step): one row naming 3600, no empty row', (dmz.length === 1 && dmz[0].text.includes('PULSE_HB_PERIOD_S set to 3600') && /every hour/.test(dmz[0].text)) || JSON.stringify(dmz));
  t('(c) the step detail confirmRows reads is the one deploy.ts writes', src('src/lib/deploy.ts').includes('detail: `pack variable PULSE_HB_PERIOD_S = ${p} on ${group}`'));
  const none = F.confirmRows([{ id: 'x', title: 'x', steps: [step('x/pack', 'Install / upgrade pack cribl-pulse 1.5.0')] }], [], 'd');
  t('(c) a lane without the step has no heartbeat row', none.length === 1 && !/PULSE_HB_PERIOD_S/.test(none[0].text));
}

/* ── (d) the Sender page caption follows the sender's own period ── */
{
  t('(d) the sender\'s slot wins over the group (3600 on a 900 group)', C.senderPeriod(3600, 'hourly', undefined) === 3600);
  t('(d) a 60 s sender on a coarser group shows no caption period', C.senderPeriod(60, 'fast', 3600) === 60);
  t('(d) no slot: falls back to groupPeriod', C.senderPeriod(undefined, 'fast', 900) === 900 && C.senderPeriod(undefined, 'sixhourly') === 3600);
  t('(d) a slot outside HB_PERIODS is ignored', C.senderPeriod(77, 'fast') === 60);
  const L = S.normalizeSettings({}).learning;
  t('(d) toEntity keeps slot_s', M.toEntity({ worker_group: 'g', input: 'i', asset: 'a', slot_s: 900 }, L).slot_s === 900);
  t('(d) toEntity without slot_s adds no field', !('slot_s' in M.toEntity({ worker_group: 'g', input: 'i', asset: 'a' }, L)));
  t('(d) entityQuery carries slot_s when slotted, not on plain Every 15 minutes',
    /, slot_s$/.test(K.entityQuery(st({ searchLoad: 'hourly' }))) && !/slot_s/.test(K.entityQuery(st({ searchLoad: 'fast' }))));
  t('(d) Asset.tsx captions from senderPeriod(e.slot_s, …)', /countedEvery\(senderPeriod\(e\.slot_s, normalizeLoad\(settings\.searchLoad\), settings\.accuracy\?\.\[e\.group\]\)\)/.test(src('src/pages/Asset.tsx')));
}

/* ── (e) a coarser slot: no gap or dip every bin ── */
const NOW = 1_800_014_400; // a whole hour
const w = { earliestS: NOW - 86400, latestS: NOW - 7200, nowS: NOW };
const plain = st({ searchLoad: 'fast' }), dmz = st({ searchLoad: 'fast', accuracy: { dmz: 3600 } });
{
  // Unchanged without a coarser slot (the standard texts are hashed in test-kql-load; R1 is check-083's).
  for (const [n, s] of [['standard', st({ searchLoad: 'standard' })], ['fast', plain]]) {
    t(`(e) ${n}: fleet / activity / sender activity bin on the span, no spread`, [K.fleetQuery(s), K.activityQuery(s), K.entityActivityQuery(s, 'i', 'a'), JSON.stringify(K.fleetParts(s, 300, w)), JSON.stringify(K.gapsParts(s, undefined, w))]
      .every((q) => !/b0 = bin|st = max_of|extend j = /.test(q)));
    t(`(e) ${n}: gapsParts rollup steps by the 5-minute bucket`, K.gapsParts(s, undefined, w).rollup.includes('split("0,300", ",")') && K.gapsParts(s, undefined, w).rollup.includes('fm - pl > 120'));
  }
  t('(e) hourly with no accuracy keeps its 900 s step (test-kql-slots)', K.gapsParts(st({ searchLoad: 'hourly' }), undefined, w).rollup.includes('split("0,900", ",")'));

  const g = K.gapsParts(dmz, undefined, w);
  t('(e) fast + dmz 3600: gapsParts rollup steps on the slot grid', g.mode !== 'raw' && g.rollup.includes('st = max_of(300, sl)') && g.rollup.includes('bin(first_min, st) + k')
    && g.rollup.includes('fm - pl > max_of(120, 2 * sl)') && g.rollup.includes('slot_s=max(slot_s)'));

  // The slot-grid edge logic, as the query writes it, over a day of rollup rows (fast, 5-minute buckets).
  const gridEdges = (rows, from, cut, slotted = true) => {
    const by = new Map();
    for (const r of rows) {
      const sl = r.slot_s ?? 60, stp = slotted ? Math.max(300, sl) : 300;
      for (const k of [0, stp]) {
        const b = Math.floor((slotted ? r.first_min : r.bucket) / stp) * stp + k;
        const key = `${r.asset}|${b}`;
        const a = by.get(key) ?? { asset: r.asset, b, own: 0, nb: 0, fm: Infinity, pl: -Infinity, sl: 0, st: 0 };
        if (k === 0) { a.own = 1; a.fm = Math.min(a.fm, r.first_min); } else { a.nb = 1; a.pl = Math.max(a.pl, r.last_min); }
        a.sl = Math.max(a.sl, sl); a.st = Math.max(a.st, stp); by.set(key, a);
      }
    }
    const out = [];
    for (const a of by.values()) {
      const thr = slotted ? Math.max(120, 2 * a.sl) : 120;
      let e = a.own && a.nb && a.fm - a.pl > thr ? 'gap' : a.own && !a.nb ? 'start' : !a.own && a.nb ? 'end' : '';
      const stp = slotted ? a.st : 300;
      if ((e === 'start' && a.b <= from + stp) || (e === 'end' && a.b + 2 * stp > cut)) e = '';
      if (e) out.push({ asset: a.asset, edge: e, b: a.b });
    }
    return out;
  };
  const from = w.earliestS, cut = NOW - 7200;
  const rows = [];
  for (let h = from; h < cut; h += 3600) rows.push({ asset: 'dmz-host', bucket: h + 1200, first_min: h, last_min: h, slot_s: 3600 }); // one row an hour, at :20
  for (let b = from; b < cut; b += 300) rows.push({ asset: 'prod-host', bucket: b, first_min: b, last_min: b + 240, slot_s: 60 });
  const edges = gridEdges(rows, from, cut);
  t('(e) a steady 3600 s sender and a steady 60 s sender: no edge at all', edges.length === 0 || JSON.stringify(edges.slice(0, 4)));
  t('(e) the old 5-minute step put a gap after every hourly row', gridEdges(rows.filter((r) => r.asset === 'dmz-host'), from, cut, false).length >= 20);
  const holed = rows.filter((r) => !(r.asset === 'dmz-host' && r.first_min >= from + 10 * 3600 && r.first_min < from + 13 * 3600));
  const he = gridEdges(holed, from, cut).filter((e) => e.asset === 'dmz-host');
  t('(e) three hours missing: one end and one start, nothing else', (he.length === 2 && he.some((e) => e.edge === 'end' && e.b === from + 10 * 3600) && he.some((e) => e.edge === 'start' && e.b === from + 13 * 3600)) || JSON.stringify(he));

  // fleetQuery / Sender activity: the spread, evaluated as written.
  const fq = K.fleetQuery(dmz, 300);
  const sh = fq.match(/sh = split\("([\d,]+)", ","\)/)?.[1].split(',').map(Number) ?? [];
  t('(e) fleetQuery spreads a slot over its bins (12 copies for 3600 / 300)', sh.length === 12 && fq.includes('n = toint((sl - 1) / 300) + 1') && fq.includes('events=sum(todouble(_value) / n)') && /assets=dcount\(.*\) by b$/.test(fq));
  const spread = (rowsT, span, now) => {
    const bins = new Map();
    for (const r of rowsT) {
      const sl = r.sl, b0 = Math.floor(r.t / sl) * sl, n = Math.trunc((sl - 1) / span) + 1;
      for (const j of sh) {
        if (!(j < n && b0 + j * span < now)) continue;
        const b = Math.floor((b0 + j * span) / span) * span;
        const x = bins.get(b) ?? { ev: 0, assets: new Set() };
        x.ev += r.v / n; x.assets.add(r.asset); bins.set(b, x);
      }
    }
    return bins;
  };
  const raw = [];
  for (let h = NOW - 6 * 3600; h < NOW; h += 3600) raw.push({ asset: 'dmz-host', t: h + 1200, sl: 3600, v: 120 });
  for (let m = NOW - 6 * 3600; m < NOW; m += 60) raw.push({ asset: 'prod-host', t: m + 5, sl: 60, v: 2 });
  const bins = spread(raw, 300, NOW);
  const all = [...Array(72)].map((_, i) => bins.get(NOW - 6 * 3600 + i * 300));
  t('(e) fleet: both senders counted in every 5-minute bin (no dip)', all.every((x) => x && x.assets.size === 2) || all.filter((x) => !x || x.assets.size !== 2).length);
  t('(e) fleet: events keep their total', Math.abs(all.reduce((a, x) => a + x.ev, 0) - raw.reduce((a, r) => a + r.v, 0)) < 1e-6);
  t('(e) no bin after now', [...bins.keys()].every((b) => b < NOW));
  const ea = K.entityActivityQuery(dmz, 'i', 'a', 600);
  t('(e) Sender activity (entityActivityQuery) spreads the slot over its 600 s bins', ea.includes('split("0,1,2,3,4,5", ",")') && ea.includes('events=sum(todouble(_value) / n), max_lag_s=max(event_lag_s) by b'));
  const one = spread(raw.filter((r) => r.asset === 'dmz-host'), 600, NOW);
  t('(e) Sender activity: an hourly sender has no empty 600 s bin', [...Array(36)].every((_, i) => (one.get(NOW - 6 * 3600 + i * 600)?.ev ?? 0) > 0));
  t('(e) activityQuery (group sparks) spreads too', K.activityQuery(dmz, 600, 'dmz').includes('b0 = bin(_time, coalesce(hb_period_s, 60))'));
  const fp = K.fleetParts(dmz, 300, w);
  t('(e) fleetParts rollup spreads from first_min and stops at the cut; the tail starts at it', fp.mode !== 'raw' && fp.rollup.includes('b0 = bin(first_min, coalesce(slot_s, 60))') && /\| where b < bin\(now\(\)/.test(fp.rollup)
    && (!fp.raw || /\| where b >= bin\(now\(\)/.test(fp.raw)));
  t('(e) a span at or above the slot needs no spread', !/b0 = bin/.test(K.fleetQuery(dmz, 3600)));
}

console.log(fail ? `\n${fail} failed` : '\nall passed');
process.exit(fail ? 1 : 0);
