#!/usr/bin/env node
// Spec 079 D5 / AC7 (review R2): pulse_alert_long_silence seeds on its FIRST run only.
// The search dedupes on its own $vt_results (keepLastN 2) and seeds while n_led = 0. It used to drop every sender that
// did not qualify, so a quiet run wrote zero rows; two quiet runs brought n_led back to 0 and the next long silence was
// written `open` (no message), then carried, never `opened`. This test runs the real query text hour by hour over a
// small fleet (top-level `extend` and `where` stages evaluated in order, the joins modelled from the retained runs).
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-long-seed-'));
const esbuild = await import('esbuild');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const build = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
};
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/app-ui/cc-pulse', location: { href: 'http://org/', origin: 'http://org' },
  addEventListener() {}, removeEventListener() {} };
const S = await build('src/lib/settings.ts', 'settings');
const K = await build('src/lib/kql.ts', 'kql');
const R = await build('src/lib/routes.ts', 'routes');
const t = (name, f) => { f(); console.log('ok', name); };

const cls = (alert, waitS, quietM, remindH) => ({ alert, waitS, quietM, remindH });
const EX = { 1: cls(true, 0, 30, 0), 2: cls(false, 0, 0, 0), 3: cls(true, 432000, 0, 6), 4: cls(true, 0, 0, 0) };
const KEEP = 2; // keepLastN of the search's $vt_results
const HOUR = 3600, DAY = 86400;

/* ── A tiny evaluator for the query's top-level stages ── */
const HELPERS = {
  __case: (...a) => { for (let i = 0; i + 1 < a.length; i += 2) if (a[i]) return a[i + 1]; return a.length % 2 ? a[a.length - 1] : null; },
  __iff: (c, a, b) => (c ? a : b),
  isempty: (x) => x === null || x === undefined || x === '',
  isnull: (x) => x === null || x === undefined,
  isnotnull: (x) => !(x === null || x === undefined),
  tostring: (x) => (x === null || x === undefined ? '' : String(x)),
  todouble: (x) => (x === null || x === undefined || x === '' ? null : Number(x)),
  toint: (x) => (x === null || x === undefined || x === '' ? null : Math.trunc(Number(x))),
  strcat: (...a) => a.map((x) => (x === null || x === undefined ? '' : String(x))).join(''),
  split: (x, d) => String(x).split(d),
  round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
};
const inOf = (v, xs) => xs.some((x) => x == v); // eslint-disable-line eqeqeq
function splitTop(s) {
  const out = []; let depth = 0, q = null, cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === '\\') { cur += s[++i] ?? ''; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === '(' || c === '[') depth++;
    if (c === ')' || c === ']') depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out;
}
const parenDelta = (line) => { let d = 0, q = null; for (let i = 0; i < line.length; i++) { const c = line[i]; if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; } if (c === '"' || c === "'") q = c; else if (c === '(') d++; else if (c === ')') d--; } return d; };
/** The top-level `| extend` and `| where` stages, in text order (a join's subquery is skipped). */
function stages(q) {
  const res = []; let depth = 0;
  for (const line of q.split('\n')) {
    if (depth === 0) {
      const e = line.match(/^\|\s*extend\s+(.*)$/);
      const w = line.match(/^\|\s*where\s+(.*)$/);
      if (e) res.push({ kind: 'extend', parts: splitTop(e[1]).map((p) => p.match(/^([A-Za-z_]\w*)\s*=(?!=)\s*([\s\S]+)$/)).filter(Boolean).map((a) => ({ name: a[1], expr: a[2] })) });
      if (w) res.push({ kind: 'where', expr: w[1] });
    }
    depth += parenDelta(line);
  }
  return res;
}
function toJs(e) {
  const strs = [];
  let s = e.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, (m) => { strs.push(m); return `\u0000${strs.length - 1}\u0000`; });
  // `x in (a, b)` → __in(x, [a, b]) for a simple left operand (an identifier or a call with no nested parens)
  s = s.replace(/([A-Za-z_]\w*(?:\([^()]*\))?)\s+in\s*\(([^()]*)\)/g, '__in($1, [$2])')
    .replace(/\bcase\(/g, '__case(').replace(/\b(iff|iif)\(/g, '__iff(')
    .replace(/\band\b/g, '&&').replace(/\bor\b/g, '||').replace(/\bnow\(\)/g, '__now');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => strs[Number(i)]);
}
function evalExpr(expr, row, now) {
  const scope = new Proxy({}, {
    has: (_, k) => typeof k === 'string',
    get: (_, k) => {
      if (k === Symbol.unscopables) return undefined;
      if (k === '__in') return inOf;
      if (k === '__now') return now;
      if (k in HELPERS) return HELPERS[k];
      return row[k];
    },
  });
  return new Function('__s', `with (__s) { return (${toJs(expr)}); }`)(scope);
}
/** One sender's row through the stages; null when a `where` drops it. Columns the stages need but cannot compute
 *  (url_encode, substring, …) are left undefined: the test reads event, opened_at and notified_at only. */
function pipeline(st, row, now) {
  const r = { ...row };
  for (const s of st) {
    if (s.kind === 'where') { if (!evalExpr(s.expr, r, now)) return null; continue; }
    for (const p of s.parts) { try { r[p.name] = evalExpr(p.expr, r, now); } catch { r[p.name] = undefined; } }
  }
  return r;
}

const q = K.savedSearches(S.normalizeSettings({ searchLoad: 'hourly', notify: { classes: EX } })).find((d) => d.id === 'pulse_alert_long_silence').query;
const st = stages(q);
const prevM = q.match(/where alerted_at == mx and event in \(([^)]*)\)/);
assert.ok(prevM, 'the previous-run join keeps the carried events by name (event in (...))');
const PREV = [...prevM[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);

/** One run at `now` over `senders`, given the retained runs (newest last). Models the two joins on $vt_results. */
function runAt(now, senders, retained) {
  const prev = retained.flat();
  const mx = prev.length ? Math.max(...prev.map((r) => r.alerted_at)) : undefined;
  const n_led = prev.filter((r) => r.opened_at !== null && r.opened_at !== undefined).length;
  const rows = [];
  for (const s of senders) {
    const p = prev.find((r) => r.alerted_at === mx && PREV.includes(r.event) && r.asset === s.asset);
    const out = pipeline(st, {
      worker_group: 'default', input: 'in_tcp', asset: s.asset, last_seen: s.last_seen, criticality: s.crit, team: '',
      pe: p ? p.event : null, po: p ? p.opened_at : null, pt: p ? p.notified_at : null, n_led,
      action: s.muted ? 'mute' : null, until_s: null, mw_start: null, mw_end: null, mw: 0, muted: s.muted ? 1 : 0,
    }, now);
    if (out) rows.push({ asset: s.asset, event: out.event, opened_at: out.opened_at, notified_at: out.notified_at, alerted_at: now });
  }
  return rows;
}
/** Hourly runs from t0 to t1; `fleet(now)` gives the senders at each run. Returns every run's rows. */
function simulate(t0, t1, fleet) {
  const retained = []; const runs = [];
  for (let now = t0; now <= t1; now += HOUR) {
    const rows = runAt(now, fleet(now), retained);
    runs.push({ now, rows });
    retained.push(rows);
    if (retained.length > KEEP) retained.shift();
  }
  return runs;
}
const eventsOf = (runs, asset) => runs.map((r) => r.rows.find((x) => x.asset === asset)?.event ?? null);

t('every sender of the rollup gets a row on every run (no top-level where drops a sender)', () => {
  const wheres = st.filter((s) => s.kind === 'where').map((s) => s.expr);
  assert.deepEqual(wheres, [], `top-level where stages drop senders: ${JSON.stringify(wheres)}`);
});

t('the route searches never pass the "none" rows', () => {
  assert.ok(!R.LONG_EVENTS_CLAUSE.includes('"none"') && !R.LONG_EVENTS_CLAUSE.includes('"open"'));
  assert.ok(q.includes('"none"'));
});

const T0 = 1_800_000_000;
t('a quiet fleet for days, then a long silence: one opened (not seeded), reminders, one back', () => {
  const stopAt = T0 + 2 * HOUR; const backAt = stopAt + 5 * DAY + 12 * HOUR;
  const fleet = (now) => [
    { asset: 'web-1', crit: '3', last_seen: now - 300 },
    { asset: 'db-1', crit: '1', last_seen: now - 300 },
    { asset: 'x-3', crit: '3', last_seen: now < backAt ? Math.min(now - 300, stopAt) : now - 300 },
  ];
  const runs = simulate(T0, backAt + 3 * HOUR, fleet);
  assert.ok(runs.every((r) => r.rows.length > 0), 'a quiet run still writes rows, so n_led stays > 0');
  assert.ok(runs.every((r) => r.rows.every((x) => x.opened_at !== null && x.opened_at !== undefined)), 'every row has opened_at (n_led counts it)');
  const ev = eventsOf(runs, 'x-3');
  assert.equal(ev.filter((e) => e === 'opened').length, 1, `x-3 is announced once (events ${JSON.stringify([...new Set(ev)])})`);
  const first = ev.indexOf('opened');
  assert.ok(runs[first].now - stopAt > 432000 && runs[first - 1].now - stopAt <= 432000, 'opened on the first run past the 5 d wait');
  assert.ok(ev.slice(0, first).every((e) => e === 'none'), 'none before the wait, never open (no seeding after run 1)');
  assert.ok(ev.includes('reminder'), 'P3 reminds every 6 h');
  assert.equal(ev.filter((e) => e === 'back').length, 1, 'one back when x-3 returns');
  assert.equal(ev[ev.length - 1], 'none', 'after back, x-3 is a plain row again');
  for (const a of ['web-1', 'db-1']) assert.ok(eventsOf(runs, a).every((e) => e === 'none'), `${a} never alerts`);
});

t('seeding: on the very first run a sender already past its wait is open (no message), then carried', () => {
  const fleet = (now) => [{ asset: 'web-1', crit: '3', last_seen: now - 300 }, { asset: 'old-3', crit: '3', last_seen: T0 - 6 * DAY }];
  const ev = eventsOf(simulate(T0, T0 + 5 * HOUR, fleet), 'old-3');
  assert.deepEqual(ev, ['open', 'open', 'open', 'open', 'open', 'open']);
});

t('seeding happens once: a quiet first run, then a sender crosses its wait → opened', () => {
  const stopAt = T0 - 5 * DAY + 3 * HOUR; // crosses the wait at the 4th run
  const fleet = (now) => [{ asset: 'web-1', crit: '3', last_seen: now - 300 }, { asset: 'x-3', crit: '3', last_seen: stopAt }];
  const ev = eventsOf(simulate(T0, T0 + 6 * HOUR, fleet), 'x-3');
  assert.equal(ev[0], 'none');
  assert.equal(ev.filter((e) => e === 'opened').length, 1, JSON.stringify(ev));
  assert.ok(!ev.includes('back'));
});

t('a muted sender past its wait is a none row, never opened', () => {
  const fleet = (now) => [{ asset: 'web-1', crit: '3', last_seen: now - 300 }, { asset: 'm-3', crit: '3', last_seen: T0 - 6 * DAY, muted: true }];
  const ev = eventsOf(simulate(T0, T0 + 3 * HOUR, fleet), 'm-3');
  assert.ok(ev.every((e) => e === 'none'), JSON.stringify(ev));
});
