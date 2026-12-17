#!/usr/bin/env node
// Spec 081 F4 (D6): every branch on the load outside cadence.ts has a sixhourly case.
// Run: node scripts/test-sixhourly-branches.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(root, 'node_modules/.tmp-sixhourly-entry.mjs');
const out = join(root, 'node_modules/.tmp-sixhourly-bundle.mjs');
writeFileSync(entry, [
  "export { cadenceOf, LOAD_LABEL } from '../src/lib/cadence.ts';",
  "export { resumes, pauses, confirmNotes, RESUME_LINE } from '../src/lib/review.ts';",
  "export { quietPeriodWarning, DEFAULT_SETTINGS } from '../src/lib/settings.ts';",
  "export { savedSearches, entityQuery } from '../src/lib/kql.ts';",
  "export { alertsPlan, savedStatusOf } from '../src/lib/deploy.ts';",
  "export { nextSnapshotRunS, keyChangeStatus, RUN_S, SETTLE_S } from '../src/lib/keyChange.ts';",
  "export { computeNow } from '../src/lib/computeNow.ts';",
  "export { loadLine } from '../src/lib/beforeDeploy.ts';",
  "export { LoadChoiceBody } from '../src/components/LoadChoiceModal.tsx';",
  "export { renderToStaticMarkup } from 'react-dom/server';",
  "export { createElement as h } from 'react';",
].join('\n'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=esm', '--jsx=automatic',
  '--loader:.css=empty', '--loader:.svg=empty', '--loader:.png=empty', '--log-level=error', '--define:window.CRIBL_API_URL="http://pulse.test/api/v1"',
  '--define:window.CRIBL_BASE_PATH="/"', '--define:process.env.NODE_ENV="production"',
  '--define:import.meta.env={"DEV":false,"PROD":true,"MODE":"test","BASE_URL":"/"}',
  `--outfile=${out}`, '--banner:js=import { createRequire } from "node:module"; const require = createRequire(import.meta.url);'], { stdio: 'inherit' });
let M;
try { M = await import(`${out}?t=${Date.now()}`); } finally { rmSync(entry, { force: true }); rmSync(out, { force: true }); }

let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const S = (searchLoad, extra = {}) => ({ ...M.DEFAULT_SETTINGS, searchLoad, ...extra });

/* ── AC1: deploy plan and the 033 make-before-break switch ── */
ok(!M.pauses('hourly', 'sixhourly') && !M.resumes('hourly', 'sixhourly'), 'hourly → sixhourly: no pause, no resume');
ok(!M.pauses('sixhourly', 'hourly') && !M.resumes('sixhourly', 'hourly'), 'sixhourly → hourly: no pause, no resume');
ok(M.resumes('daily', 'sixhourly') && !M.pauses('daily', 'sixhourly'), 'daily → sixhourly resumes incidents (as daily → hourly)');
ok(M.resumes('daily', 'hourly') === M.resumes('daily', 'sixhourly'), 'daily → sixhourly resumes exactly as daily → hourly');
ok(M.pauses('sixhourly', 'daily') && !M.resumes('sixhourly', 'daily'), 'sixhourly → daily pauses incidents (as hourly → daily)');
const notes = (installed, target) => M.confirmNotes({ search: true, counts: null, groups: [], installed, target, open: 3 });
ok(notes('hourly', 'sixhourly').length === 0 && notes('sixhourly', 'hourly').length === 0, 'hourly ↔ sixhourly: the confirmation has no resume or pause line');
ok(notes('daily', 'sixhourly').includes(M.RESUME_LINE), 'daily → sixhourly: the confirmation says alerting resumes');
ok(notes('sixhourly', 'daily').some((l) => /open incidents are paused/.test(l)), 'sixhourly → daily: the confirmation says 3 open incidents are paused');

// hourly ↔ sixhourly only changes crons and the digest window (D4): same saved searches, same plan steps.
for (const rollup of ['off', 'auto']) {
  const h = M.savedSearches(S('hourly', { rollup })), six = M.savedSearches(S('sixhourly', { rollup }));
  const win = (d) => (d.id === 'pulse_source_digest' ? { ...d, query: d.query.replaceAll('now() - 23400', 'now() - 1800') } : d);
  const strip = (d) => JSON.stringify({ ...win(d), cron: undefined });
  ok(h.map((d) => d.id).join() === six.map((d) => d.id).join(), `rollup ${rollup}: same saved search ids`);
  // Spec 083 D10: pulse_rollup and pulse_state also differ by the rollup bucket (900 vs 3600 s) and dataset (_15m vs _1h).
  const asSix = (d) => JSON.stringify({ ...win(d), cron: undefined, desc: undefined, query: d.query.replaceAll('_15m', '_1h').replaceAll(', 900)', ', 3600)').replaceAll(' 900 and ', ' 3600 and ').replaceAll('+ 900\n', '+ 3600\n').replaceAll('<= 4800', '<= 8400') });
  const stripSix = (d) => JSON.stringify({ ...win(d), cron: undefined, desc: undefined });
  const diff = h.filter((d, i) => (['pulse_rollup', 'pulse_state'].includes(d.id) ? asSix(d) !== stripSix(six[i]) : strip(d) !== strip(six[i]))).map((d) => d.id);
  ok(diff.length === 0, `rollup ${rollup}: hourly → sixhourly changes only crons and the digest window${diff.length ? ` (also differ: ${diff.join(', ')})` : ''}`);
  ok(h.some((d, i) => d.cron !== six[i].cron), `rollup ${rollup}: the crons do change`);
}
const ids = (load) => M.alertsPlan(S(load), true).map((s) => s.id).join();
ok(ids('hourly') === ids('sixhourly'), 'alertsPlan: hourly and sixhourly have the same steps (no pause step, roll call turned off)');
ok(M.alertsPlan(S('sixhourly'), true).some((s) => s.id === 'pulse_roll_call'), 'alertsPlan sixhourly: pulse_roll_call is turned off as from hourly');
const st = M.savedStatusOf(S('sixhourly'), []);
ok(st.some((r) => r.id === 'pulse_roll_call' && r.extra), 'savedStatusOf sixhourly: pulse_roll_call is an extra row (as on hourly)');

/* ── AC2: the quiet-period helper ── */
const W = 'A quiet period under 360 minutes does nothing on Every 6 hours.';
ok(M.quietPeriodWarning('sixhourly', 30) === W, `sixhourly, 30 min: "${W}"`);
ok(M.quietPeriodWarning('sixhourly', 359) === W, 'sixhourly, 359 min: warns');
ok(M.quietPeriodWarning('sixhourly', 360) === null && M.quietPeriodWarning('sixhourly', 720) === null, 'sixhourly, 360 min and more: no warning');
ok(M.quietPeriodWarning('sixhourly', 0) === null, 'sixhourly, off: no warning');
ok(['standard', 'fast', 'hourly', 'daily'].every((l) => M.quietPeriodWarning(l, 30) === null), 'other loads: no warning');
const alerts = readFileSync(join(root, 'src/pages/Alerts.tsx'), 'utf8');
const qpf = alerts.slice(alerts.indexOf('function QuietPeriodField'), alerts.indexOf('function QuietPeriodField') + 1200);
ok(/quietPeriodWarning\(load, m\)/.test(qpf) && /helperText=\{help\}/.test(qpf), 'Alerts: the Quiet period field shows quietPeriodWarning in its helper text');

/* ── AC3: loadDescription and the meter: 45 searches a day ── */
ok(M.cadenceOf('sixhourly').runsPerDay === 46, 'cadenceOf(sixhourly).runsPerDay = 46');
const ld = alerts.slice(alerts.indexOf('function loadDescription'), alerts.indexOf('const loadTiles'));
ok(/\$\{c\.runsPerDay\} searches a day/.test(ld) && /cadenceOf\(load, rc\)/.test(ld), 'loadDescription writes cadenceOf(load).runsPerDay searches a day (45 for sixhourly)');
const rc = { hour: 7, minute: 0, tz: 'UTC', allClear: false };
const html = M.renderToStaticMarkup(M.h(M.LoadChoiceBody, { value: 'sixhourly', current: 'sixhourly', ack: false, onAckChange() {}, onChange() {},
  rollCall: rc, onRollCallChange() {}, groups: 1, sources: 1, census: [] }));
ok(html.includes('Every 6 hours'), 'picker: the Every 6 hours tile renders');
ok(/Search: ●○○○ 46 searches a day/.test(html), 'picker meter: Search ●○○○ 46 searches a day');
ok(M.loadLine('sixhourly', rc) === 'Every 6 hours · alerts within about 8½ hours · 46 searches a day', `loadLine sixhourly (got ${M.loadLine('sixhourly', rc)})`);
ok(M.loadLine('hourly', rc) === 'Every hour · alerts within about 2 hours · 146 searches a day', 'loadLine hourly unchanged');

/* ── Compute now, the snapshot read, the 075 gap reason ── */
const q = (load) => { let got; M.computeNow(S(load), (query, earliest) => { got = [query, earliest]; return Promise.resolve([]); }); return JSON.stringify(got); };
// Spec 083 D10: apart from the rollup bucket and dataset (_1h, 3600 s instead of _15m, 900 s).
const toSix = (x) => x.replaceAll('_15m', '_1h').replaceAll(', 900)', ', 3600)').replaceAll('<= 4800', '<= 8400');
ok(q('sixhourly') === toSix(q('hourly')), 'Compute now: sixhourly runs the same one entity search as hourly (083 rollup bucket aside)');
const snap = readFileSync(join(root, 'src/lib/snapshot.ts'), 'utf8');
ok(/sixhourly: \{ snapshotJob: 'pulse_state', snapshotEarliest: '-7h' \}/.test(snap) && M.cadenceOf('sixhourly').snapshotEarliest === '-7h',
  'snapshot read: sixhourly reads pulse_state from -7h, as cadenceOf');
const gap = readFileSync(join(root, 'src/components/useSnapshotGap.tsx'), 'utf8');
ok(/=== 'daily'/.test(gap) && !/sixhourly/.test(gap), 'gap reason: only daily has the roll-call text; sixhourly takes the generic reason as hourly');

/* ── Key-change ETA: the next 6-hour pulse_state run in the roll-call zone ── */
const u = (y, mo, d, h, mi) => Date.UTC(y, mo - 1, d, h, mi) / 1000;
const utc = { hour: 7, minute: 0, tz: 'UTC' };
ok(M.nextSnapshotRunS('sixhourly', u(2026, 12, 4, 10, 0), utc) === u(2026, 12, 4, 12, 5), 'UTC: after 10:00 → 12:05');
ok(M.nextSnapshotRunS('sixhourly', u(2026, 12, 4, 12, 5), utc) === u(2026, 12, 4, 12, 5), 'UTC: at 12:05 → 12:05');
ok(M.nextSnapshotRunS('sixhourly', u(2026, 12, 4, 18, 6), utc) === u(2026, 12, 5, 0, 5), 'UTC: after 18:06 → next day 00:05');
ok(M.nextSnapshotRunS('sixhourly', u(2026, 12, 4, 10, 0)) === u(2026, 12, 4, 12, 5), 'no roll call: UTC');
const ny = { hour: 7, minute: 0, tz: 'America/New_York' };
// December, EST (UTC-5): runs at 05:05, 11:05, 17:05, 23:05 UTC.
ok(M.nextSnapshotRunS('sixhourly', u(2026, 12, 4, 10, 0), ny) === u(2026, 12, 4, 11, 5), 'New York (EST): after 10:00 UTC → 11:05 UTC (06:05 local)');
ok(M.nextSnapshotRunS('sixhourly', u(2026, 12, 4, 23, 6), ny) === u(2026, 12, 5, 5, 5), 'New York (EST): after 23:06 UTC → 05:05 UTC next day (00:05 local)');
// July, EDT (UTC-4): runs at 04:05, 10:05, 16:05, 22:05 UTC.
ok(M.nextSnapshotRunS('sixhourly', u(2026, 7, 1, 10, 0), ny) === u(2026, 7, 1, 10, 5), 'New York (EDT): after 10:00 UTC → 10:05 UTC');
const kol = { hour: 7, minute: 0, tz: 'Asia/Kolkata' };
// UTC+5:30: runs at 00:35, 06:35, 12:35, 18:35 UTC.
ok(M.nextSnapshotRunS('sixhourly', u(2026, 12, 4, 10, 0), kol) === u(2026, 12, 4, 12, 35), 'Kolkata: after 10:00 UTC → 12:35 UTC (18:05 local)');
ok(M.nextSnapshotRunS('sixhourly', u(2026, 12, 4, 18, 36), kol) === u(2026, 12, 5, 0, 35), 'Kolkata: after 18:36 UTC → 00:35 UTC next day');
const change = { input: 'http:in_x:cribl', spec: 'host', prev: 'field:lab', atS: u(2026, 12, 4, 10, 0) };
const ks = M.keyChangeStatus({ change, stateAsOf: u(2026, 12, 4, 9, 0), load: 'sixhourly', rollCall: kol, nowS: u(2026, 12, 4, 10, 5), tz: 'utc' });
ok(ks.etaS === u(2026, 12, 4, 12, 35) + M.RUN_S && ks.phase === 'waiting', `keyChangeStatus Kolkata: ETA 12:36 UTC, waiting (got ${ks.etaS}, ${ks.phase})`);
ok(M.nextSnapshotRunS('hourly', u(2026, 12, 4, 10, 6)) === u(2026, 12, 4, 11, 5), 'hourly unchanged');

/* ── AC4: every Record<SearchLoad, …> in src/ has a sixhourly entry ── */
const files = execFileSync('git', ['ls-files', 'src'], { cwd: root, encoding: 'utf8' }).split('\n').filter((f) => /\.tsx?$/.test(f));
const missing = [];
for (const f of files) {
  const text = readFileSync(join(root, f), 'utf8');
  for (const m of text.matchAll(/Record<SearchLoad,[^=]*=\s*\{/g)) {
    let depth = 0, i = m.index + m[0].length - 1, j = i;
    for (; j < text.length; j++) { if (text[j] === '{') depth++; else if (text[j] === '}' && --depth === 0) break; }
    if (!/\bsixhourly\s*:/.test(text.slice(i, j))) missing.push(f);
  }
}
ok(missing.length === 0, `every Record<SearchLoad, …> has a sixhourly entry${missing.length ? ` (missing: ${missing.join(', ')})` : ''}`);

console.log(fail ? `\nsixhourly branches: ${fail} failure(s)` : '\nsixhourly branches OK');
process.exit(fail ? 1 : 0);
