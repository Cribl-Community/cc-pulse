// Review finding R1 (spec 081 D4 digest window): the source digest must find a pulse_state run when it fires.
// It reads `computed_at >= now() - digestFreshS(s)`. This test replays one day of crons for every refresh period
// that runs pulse_state and every roll-call hour, and checks the newest pulse_state run started before each digest
// run is never older than the digest's window. On Every 6 hours with the old 1800 s window, the 07:15 digest found
// a 70-minute-old run and sent nothing.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-digest-window-'));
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

let fail = 0, n = 0;
const ok = (cond, msg) => { n++; if (!cond) { fail++; console.log(`FAIL ${msg}`); } };

/** Expand one cron field (`*`, `*\/N`, `a-b/N`, `a,b,c`, `N`) into the values it fires on. */
const field = (f, max) => {
  const out = new Set();
  for (const part of f.split(',')) {
    const [range, stepS] = part.split('/');
    const step = stepS ? Number(stepS) : 1;
    let lo, hi;
    if (range === '*') { lo = 0; hi = max - 1; } else if (range.includes('-')) { [lo, hi] = range.split('-').map(Number); } else { lo = hi = Number(range); }
    for (let v = lo; v <= hi; v += step) out.add(v);
  }
  return [...out];
};
/** Minutes of the day (0..1439) a `m h * * *` cron fires on. */
const firesOn = (cron) => {
  const [m, h, ...rest] = cron.split(' ');
  if (rest.join(' ') !== '* * *') throw new Error(`unexpected cron ${cron}`);
  const mins = [];
  for (const hh of field(h, 24)) for (const mm of field(m, 60)) mins.push(hh * 60 + mm);
  return mins.sort((a, b) => a - b);
};
/** Age in seconds of the newest run of `stateMins` that started before minute `at` (yesterday's runs count too). */
const newestAgeS = (stateMins, at) => {
  const before = stateMins.map((x) => (x < at ? at - x : at - x + 1440));
  return Math.min(...before) * 60;
};

for (const load of ['standard', 'fast', 'hourly', 'sixhourly']) {
  for (let hour = 0; hour < 24; hour++) {
    const s = S.normalizeSettings({ searchLoad: load, rollup: 'auto', rollCall: { hour, minute: 0, tz: 'UTC' } });
    const defs = K.savedSearches(s);
    const state = defs.find((d) => d.id === 'pulse_state');
    const digest = defs.find((d) => d.id === 'pulse_source_digest');
    if (!state || !digest) { ok(false, `${load} h${hour}: pulse_state and pulse_source_digest are both deployed`); continue; }
    const win = K.digestFreshS(s);
    ok(digest.query.includes(`computed_at >= now() - ${win}`), `${load} h${hour}: the digest query reads the last ${win} s of pulse_state runs`);
    const stateMins = firesOn(state.cron);
    for (const at of firesOn(digest.cron)) {
      const age = newestAgeS(stateMins, at);
      ok(age <= win, `${load} h${hour}: digest at ${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')} finds a pulse_state run (newest is ${age} s old, window ${win} s)`);
    }
  }
}

// The case from the finding, spelled out: Every 6 hours, default roll-call hour 7.
{
  const s = S.normalizeSettings({ searchLoad: 'sixhourly' });
  ok(s.rollCall.hour === 7, 'default roll-call hour is 7');
  const defs = K.savedSearches(s);
  const digest = defs.find((d) => d.id === 'pulse_source_digest');
  const state = defs.find((d) => d.id === 'pulse_state');
  ok(digest?.cron === '15 7 * * *' && state?.cron === '5 0,6,12,18 * * *', 'sixhourly default: digest 15 7, pulse_state 5 0,6,12,18');
  ok(newestAgeS(firesOn(state.cron), 7 * 60 + 15) === 4200, 'sixhourly default: the newest pulse_state run is 70 minutes old at 07:15');
  ok(K.digestFreshS(s) >= 4200 && K.digestFreshS(s) === 23400, `sixhourly default: the digest window (${K.digestFreshS(s)} s) reaches it`);
}

if (fail) { console.log(`digest-window-reach: ${fail} of ${n} failed`); process.exit(1); }
console.log(`digest-window-reach: ok (${n} checks)`);
