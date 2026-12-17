// recommendRefresh, refreshVerdict, discovery (spec 081 F3). Run: node scripts/test-recommend-refresh.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rr-'));
const bundle = (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, out));
};
const C = await bundle('src/lib/cadence.ts', 'c.mjs');
const N = await bundle('src/lib/census.ts', 'n.mjs');
const P = await bundle('src/lib/keyProbe.ts', 'p.mjs');

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const disc = (senders, fanout = 2, changing = []) => ({ from: 'census', senders, changing, heartbeatsPerHour: senders * fanout * 60, workers: fanout });
const rr = (n) => C.recommendRefresh(disc(n));
const none = C.recommendRefresh(undefined);
t('no input: fast, empty why', none.period === 'fast' && none.why === '');
t('bands', [[1430, 'fast'], [7000, 'hourly'], [12000, 'hourly'], [40000, 'hourly'], [45000, 'sixhourly'], [60000, undefined]].every(([n, p]) => rr(n).period === p));
t('45,000 why', rr(45000).why.includes('Not tested above 10,000'));
t('60,000 why', rr(60000).why.includes('50,000'));
t('never daily', [0, 100, 5000, 20000, 60000].every((n) => rr(n).period !== 'daily'));

const v = (s, f) => C.refreshVerdict('daily', disc(s, f)).level;
t('daily verdicts', v(4000, 1) === 'ok' && v(50000, 6) === 'ok' && v(50000, 10) === 'risky' && v(50000, 20) === 'over');
t('daily over text', /25 M heartbeats; the last failure was at 18\.8 M/.test(C.refreshVerdict('daily', disc(50000, 20)).text));
t('others read rows too', C.refreshVerdict('hourly', disc(7000, 6)).level === 'ok' && C.refreshVerdict('hourly', disc(50000, 6)).level === 'risky');

const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/081/discovery-listen.json'), 'utf8'));
const six = P.sourceKeys(fx.rows, fx.totals, fx.keys).filter((s) => !s.input.includes('in_syslog_new'));
const choice = Object.fromEntries(six.map((s) => [s.input, s.recommended ?? s.used]));
const d = C.discoveryFromListen(six, choice, N.bySource(fx.censusRows), fx.censusRows);
t('listen senders', d.senders === 2233 && d.sendersBefore === 7133);
t('Aruba changing', d.changing.length === 1 && /aruba/i.test(d.changing[0].input));
const r = C.recommendRefresh(d);
t('why names Aruba first', r.basis === 803 && r.why.search(/aruba/i) >= 0 && r.why.search(/aruba/i) < r.why.indexOf('803') && r.why.includes('fix the sender key on Sender keys first'));

const rl = C.recommendLoad([]);
t('recommendLoad empty', rl.load === C.RECOMMENDED_LOAD && rl.why === '');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
