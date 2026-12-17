#!/usr/bin/env node
// Spec 083 D6 / AC3 (review R4): on Every 15 minutes with a coarser group, the 5-minute rollup buckets each row in the
// 5-minute bucket it arrived in, not at its slot start. Simulates the scheduled pulse_rollup runs and the pulse_state
// cut by evaluating the generated query's own expressions, so a slot-start bucket (`bin(bin(_time, SLOT), 300)`) fails:
// a 3600 s heartbeat after about :33 is never written, and the cut counts it twice.
// Run: node scripts/test-rollup-slot-bucket.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rollup-slot-'));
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

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } else console.log(`ok ${msg}`); };

/** A KQL scalar expression of the generated query, as a JS function of the named columns. */
const js = (e) => e.replace(/coalesce\(hb_period_s, 60\)/g, 'HB').replace(/\bbin\(/g, 'B(').replace(/now\(\)/g, 'NOW')
  .replace(/\bmax_of\(/g, 'Math.max(').replace(/\band\b/g, '&&');
const fn = (e, args) => new Function(...args, `const B = (x, n) => Math.floor(x / n) * n; return (${js(e)});`);
const pick = (q, re, what) => { const m = q.match(re); if (!m) throw new Error(`no ${what} in:\n${q}`); return m; };

/** Cron "a-59/n * * * *" → the run times (epoch s) in [from, to). */
const runsOf = (cron, from, to) => {
  const m = cron.match(/^(\d+)-59\/(\d+) \* \* \* \*$/);
  if (!m) throw new Error(`cron ${cron}`);
  const out = [];
  for (let h = from; h < to; h += 3600) for (let mi = Number(m[1]); mi < 60; mi += Number(m[2])) out.push(h + mi * 60);
  return out;
};
const stateRunsOf = (cron, from, to) => {
  const m = cron.match(/^\*\/(\d+) \* \* \* \*$/);
  if (!m) throw new Error(`cron ${cron}`);
  const out = [];
  for (let x = from; x < to; x += Number(m[1]) * 60) out.push(x);
  return out;
};

const H0 = 1797400800; // a whole hour (UTC)
const HOURS = 8;

for (const period of [900, 3600]) {
  const s = S.normalizeSettings({ searchLoad: 'fast', rollup: 'auto', accuracy: { prod: period } });
  const defs = K.savedSearches(s);
  const ru = defs.find((d) => d.id === 'pulse_rollup');
  const st = defs.find((d) => d.id === 'pulse_state');
  const tag = `fast + prod at ${period} s`;
  t(`${tag}: pulse_rollup buckets on the arrival time, not the slot start`, ru.query.includes('bucket = bin(_time, 300)') && !ru.query.includes('bin(bin('));

  const [, minuteE, bucketE] = pick(ru.query, /\| extend minute = (.+?), bucket = (.+)\n/, 'minute / bucket');
  const [, whereE] = pick(ru.query, /\| where (bucket >= .+)\n/, 'window');
  const [, oE] = pick(ru.query, /\| extend o = (.+)\n/, 'o');
  const minuteOf = fn(minuteE, ['_time', 'HB']);
  const bucketOf = fn(bucketE, ['_time', 'HB']);
  const inWindow = fn(whereE, ['bucket', 'NOW']);
  const oOf = fn(oE, ['minute', 'bucket']);
  const earliestS = K.lookbackSeconds(ru.earliest ?? C.cadenceOf('fast').rollup.earliest);

  // Senders: one heartbeat per slot at a fixed phase in the slot, plus a 60 s sender (the group that follows the period).
  const phases = period === 3600 ? [7, 5 * 60 + 7, 20 * 60, 33 * 60, 34 * 60 + 30, 50 * 60 + 11, 59 * 60 + 30] : [7, 4 * 60 + 50, 9 * 60 + 1, 14 * 60 + 59];
  const rows = [];
  for (const ph of phases) for (let x = H0; x < H0 + HOURS * 3600; x += period) rows.push({ id: `p${ph}`, _time: x + ph, HB: period });
  for (let x = H0; x < H0 + HOURS * 3600; x += 60) rows.push({ id: 'sixty', _time: x + 13, HB: 60 });

  // The scheduled rollup runs: each writes the buckets its window keeps, from the rows already arrived.
  const written = new Map(); // id|bucket → Set of row times (the copies' union; readers keep the max copy)
  for (const NOW of runsOf(C.cadenceOf('fast').crons.pulse_rollup, H0, H0 + HOURS * 3600)) {
    for (const r of rows) {
      if (r._time > NOW || r._time < NOW - earliestS) continue;
      const b = bucketOf(r._time, r.HB);
      if (!inWindow(b, NOW)) continue;
      const k = `${r.id}|${b}`;
      if (!written.has(k)) written.set(k, new Set());
      written.get(k).add(r._time);
    }
  }
  const settled = rows.filter((r) => r._time >= H0 + 3600 && r._time < H0 + (HOURS - 1) * 3600);
  const lost = settled.filter((r) => ![...written.entries()].some(([k, ts]) => k.startsWith(`${r.id}|`) && ts.has(r._time)));
  t(`${tag}: every heartbeat is written to the rollup (lost: ${lost.slice(0, 4).map((r) => `${r.id}@${(r._time - H0) % 3600}s`).join(', ')})`, lost.length === 0);

  // One slot per sender per bucket: a coarse row sets f0 only (no negative offset), a 60 s row keeps its minute flag.
  const flags = rows.slice(0, 400).map((r) => { const m = minuteOf(r._time, r.HB); const b = bucketOf(r._time, r.HB); return { r, o: oOf(m, b) }; });
  t(`${tag}: a coarse slot's offset is 0 (f0, one active slot, no inner gap)`, flags.filter((f) => f.r.HB > 60).every((f) => f.o === 0));
  t(`${tag}: a 60 s row's offset stays its minute in the bucket`, flags.filter((f) => f.r.HB === 60).every((f) => [0, 60, 120, 180, 240].includes(f.o) && f.o === f.r._time - 13 - bucketOf(f.r._time, 60)));

  // pulse_state: the rollup up to the cut, the raw tail from it. Each row is on exactly one side.
  const [, cutRollE] = pick(st.query, /\| where bucket < (.+)\n/, 'rollup cut');
  const [, cutTailE] = pick(st.query, /\| where _time >= (.+)\n/, 'tail cut');
  t(`${tag}: pulse_state cuts rollup and tail at the same time`, cutRollE === cutTailE);
  const cutOf = fn(cutRollE, ['NOW']);
  const both = [], none = [];
  for (const NOW of stateRunsOf(C.cadenceOf('fast').crons.pulse_state, H0 + 2 * 3600, H0 + (HOURS - 1) * 3600)) {
    const cut = cutOf(NOW);
    for (const r of rows) {
      if (r._time > NOW || r._time < H0 + 3600) continue;
      const inRoll = bucketOf(r._time, r.HB) < cut && written.has(`${r.id}|${bucketOf(r._time, r.HB)}`);
      const inTail = r._time >= cut;
      if (inRoll && inTail) both.push(r); else if (!inRoll && !inTail) none.push(r);
    }
  }
  t(`${tag}: pulse_state counts each heartbeat once (twice: ${both.length}, never: ${none.length})`, both.length === 0 && none.length === 0);
}

/* ── Spec 083 T10: several worker processes per slot, one slot counted once ──
 * A sender's worker processes each send a heartbeat for the slot, at different times in it. When the slot is longer
 * than the rollup bucket (Every 15 minutes with a group on 900 / 3600 s, Every hour with one on 3600 s), those land in
 * several buckets, each with active_min 1. The rollup path must count the slot once, like rawHead's dcount(minute).
 * Simulates the writer runs and every pulse_state run (rollup up to the cut + raw tail) from the generated text. */
/** Cron "m h * * *" with m = a | *\/n | a-59/n and h = * | a,b,… → run times (epoch s) in [from, to). */
const cronTimes = (cron, from, to) => {
  const [mi, hr] = cron.trim().split(/\s+/);
  const mins = /^\d+$/.test(mi) ? [Number(mi)] : (() => { const m = mi.match(/^(\*|\d+-59)\/(\d+)$/); if (!m) throw new Error(`cron ${cron}`);
    const out = []; for (let x = m[1] === '*' ? 0 : parseInt(m[1], 10); x < 60; x += Number(m[2])) out.push(x); return out; })();
  const hours = hr === '*' ? null : hr.split(',').map(Number);
  const out = [];
  for (let h = from - (from % 3600); h < to; h += 3600) {
    if (hours && !hours.includes((h % 86400) / 3600)) continue;
    for (const m of mins) { const x = h + m * 60; if (x >= from && x < to) out.push(x); }
  }
  return out;
};
const fn2 = (e, args) => new Function(...args, `const B = (x, n) => Math.floor(x / n) * n; const iff = (c, a, b) => (c ? a : b); const coalesce = (a, b) => a ?? b; return (${js(e)});`);
const uniq = (xs) => new Set(xs).size;

for (const [load, period, longer] of [['fast', 900, true], ['fast', 3600, true], ['hourly', 3600, true], ['hourly', undefined, false], ['sixhourly', undefined, false], ['fast', undefined, false]]) {
  const s = S.normalizeSettings({ searchLoad: load, rollup: 'auto', ...(period ? { accuracy: { prod: period } } : {}) });
  const cad = C.cadenceOf(load);
  const defs = K.savedSearches(s);
  const ru = defs.find((d) => d.id === 'pulse_rollup');
  const st = defs.find((d) => d.id === 'pulse_state');
  const span = load === 'hourly' ? 900 : load === 'sixhourly' ? 3600 : 300;
  const hbP = period ?? C.hbPeriodOf(load);
  const tag = `T10 ${load}${period ? ` + prod at ${period} s` : ''}`;
  t(`${tag}: pulse_state reads the rollup`, st.query.startsWith(`dataset="${s.dataset}_`));

  // The writer, from its own text.
  const [, minuteE, bucketE] = pick(ru.query, /\| extend minute = (.+?), bucket = (.+)\n/, 'writer minute / bucket');
  const [, whereE] = pick(ru.query, /\| where (bucket >= .+)\n/, 'writer window');
  const minuteOf = fn(minuteE, ['_time', 'HB']);
  const bucketOf = fn(bucketE, ['_time', 'HB']);
  const inWindow = fn(whereE, ['bucket', 'NOW']);
  const flagged = ru.query.includes('| extend active_min = f0 + f1 + f2 + f3 + f4');
  const counted = ru.query.includes('active_min=count()');
  t(`${tag}: the writer's active_min is the slot flags or count() of its minutes`, flagged !== counted);
  const oOf = flagged ? fn(pick(ru.query, /\| extend o = (.+)\n/, 'o')[1], ['minute', 'bucket']) : null;
  const writerActive = (minutes, b) => (flagged ? uniq(minutes.map((m) => oOf(m, b)).filter((o) => [0, 60, 120, 180, 240].includes(o))) : uniq(minutes));
  const earliestS = K.lookbackSeconds(ru.earliest ?? cad.rollup.earliest);

  // The reader, from its own text: the cut, the tail's minute / bucket, and the slot key when there is one.
  const [, cutE] = pick(st.query, /\| where bucket < (.+)\n/, 'rollup cut');
  const cutOf = fn(cutE, ['NOW']);
  const tailPart = st.query.slice(st.query.indexOf('| union ('));
  const [, tMinuteE, tBucketE] = pick(tailPart, /\| extend minute = (.+?), bucket = (.+)\n/, 'tail minute / bucket');
  const tMinuteOf = fn(tMinuteE, ['_time', 'HB']);
  const tBucketOf = fn(tBucketE, ['_time', 'HB']);
  const skM = st.query.match(/, sk = (.+)\n/);
  const skTail = st.query.match(/\n {2}\| extend sk = (.+)\n/);
  const keyed = !!skM;
  t(`${tag}: ${longer ? 'a slot key on both sides of the cut, one copy kept per key' : 'no slot key (text unchanged)'}`, longer
    ? keyed && !!skTail && skTail[1] === skM[1] && st.query.includes('active_min=max(active_min)') && st.query.includes('by worker_group, input, asset, sk\n| summarize') && st.query.includes('active_min=sum(active_min)')
    : !keyed && !skTail && !st.query.includes(' sk'));
  const skOf = keyed ? fn2(skM[1], ['slot_s', 'first_min', 'bucket']) : null;

  // Senders: "multi" (prod) has several worker processes per slot, spread over it; "base" has two per slot at the load's period.
  const procs = hbP === 3600 ? [7, 20 * 60 + 3, 47 * 60 + 30, 59 * 60 + 40] : hbP === 900 ? [7, 5 * 60 + 1, 11 * 60 + 40] : [13, 41];
  const rows = [];
  for (let x = H0; x < H0 + HOURS * 3600; x += hbP) for (const ph of procs) rows.push({ id: 'multi', _time: x + ph, HB: hbP });
  const bP = C.hbPeriodOf(load);
  for (let x = H0; x < H0 + HOURS * 3600; x += bP) for (const ph of [11, Math.floor(bP / 2) + 3]) rows.push({ id: 'base', _time: x + ph, HB: bP });
  if (longer) {
    const spread = rows.filter((r) => r.id === 'multi' && minuteOf(r._time, r.HB) === minuteOf(H0, hbP)).map((r) => bucketOf(r._time, r.HB));
    t(`${tag}: one slot's processes land in several rollup buckets (${uniq(spread)})`, uniq(spread) > 1);
  }

  const writerRuns = cronTimes(cad.crons.pulse_rollup, H0, H0 + HOURS * 3600);
  const bad = [];
  let summed = 0, raws = 0;
  const stateRuns = cronTimes(cad.crons.pulse_state, H0 + 3 * 3600, H0 + HOURS * 3600);
  for (const NOW of stateRuns) {
    // What the writer runs up to NOW have written (copies only grow; the readers keep the max).
    const written = new Map();
    for (const W of writerRuns) {
      if (W > NOW) break;
      for (const r of rows) {
        if (r._time > W || r._time < W - earliestS) continue;
        const b = bucketOf(r._time, r.HB);
        if (!inWindow(b, W)) continue;
        const k = `${r.id}|${b}`;
        if (!written.has(k)) written.set(k, { id: r.id, bucket: b, rows: new Map() });
        written.get(k).rows.set(r._time, r);
      }
    }
    const cut = cutOf(NOW);
    const parts = [];
    for (const w of written.values()) {
      if (w.bucket >= cut) continue;
      const rs = [...w.rows.values()];
      const minutes = rs.map((r) => minuteOf(r._time, r.HB));
      parts.push({ id: w.id, bucket: w.bucket, active_min: writerActive(minutes, w.bucket), first_min: Math.min(...minutes), slot_s: Math.max(...rs.map((r) => r.HB)) });
    }
    const tail = new Map();
    for (const r of rows) {
      if (r._time > NOW || r._time < cut) continue;
      const b = tBucketOf(r._time, r.HB);
      const k = `${r.id}|${b}`;
      if (!tail.has(k)) tail.set(k, { id: r.id, bucket: b, rs: [] });
      tail.get(k).rs.push(r);
    }
    for (const g of tail.values()) {
      const minutes = g.rs.map((r) => tMinuteOf(r._time, r.HB));
      parts.push({ id: g.id, bucket: g.bucket, active_min: uniq(minutes), first_min: Math.min(...minutes), slot_s: Math.max(...g.rs.map((r) => r.HB)) });
    }
    for (const id of ['multi', 'base']) {
      const mine = parts.filter((p) => p.id === id);
      let got;
      if (keyed) {
        const per = new Map();
        for (const p of mine) { const k = skOf(p.slot_s, p.first_min, p.bucket); per.set(k, Math.max(per.get(k) ?? 0, p.active_min)); }
        got = [...per.values()].reduce((a, b) => a + b, 0);
      } else got = mine.reduce((a, p) => a + p.active_min, 0);
      const want = uniq(rows.filter((r) => r.id === id && r._time <= NOW).map((r) => tMinuteOf(r._time, r.HB)));
      if (id === 'multi') { summed += mine.reduce((a, p) => a + p.active_min, 0); raws += want; }
      if (got !== want) bad.push(`${id}@+${(NOW - H0) / 60}m ${got} vs ${want}`);
    }
  }
  t(`${tag}: pulse_state's active_min equals rawHead's dcount(minute) at every run (${stateRuns.length} runs${bad.length ? `; off: ${bad.slice(0, 3).join(', ')}` : ''})`, stateRuns.length > 0 && bad.length === 0);
  if (longer) t(`${tag}: summing every bucket's active_min would count a slot more than once (${summed} vs ${raws})`, summed > raws);
}

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all passed');
