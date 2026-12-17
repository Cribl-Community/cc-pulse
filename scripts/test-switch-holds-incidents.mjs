// Spec 083 T2. (1) A switch does not close open incidents: while settings.periodSince is set, pulse_state lists only the
// senders seen since the switch, so the ledgers' gone() branch must not expire (or drop) an incident whose sender is
// absent from a non-empty snapshot, and pulse_alert_long_silence carries the incidents of senders it no longer reads.
// Without periodSince every text is unchanged. The confirmation and the banner say open incidents stay open.
// T5: both holds end on the clock inside the query (now() - P < 93600), so normal expiry resumes 26 h after the
// switch without a redeploy; the gone() branch is evaluated at times before and after that.
// (2) refreshVerdict above 10,000 senders appends ' Not tested above 10,000 senders.'; the levels do not change.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-switch-holds-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral',
  '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
build('src/lib/settings.ts', 's.mjs');
build('src/lib/kql.ts', 'k.mjs');
build('src/lib/cadence.ts', 'c.mjs');
build('src/lib/accuracy.ts', 'a.mjs');
const S = await import(join(tmp, 's.mjs'));
const K = await import(join(tmp, 'k.mjs'));
const C = await import(join(tmp, 'c.mjs'));
const A = await import(join(tmp, 'a.mjs'));

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } };
const j = JSON.stringify;
const P = 1797400000;
const cls = (alert, waitS, quietM, remindH) => ({ alert, waitS, quietM, remindH });
const LONG = { 1: cls(true, 0, 0, 0), 2: cls(true, 0, 0, 0), 3: cls(true, 432000, 0, 6), 4: cls(true, 0, 0, 0) };
const qOf = (s, id) => K.savedSearches(s).find((d) => d.id === id)?.query ?? '';
const stripSince = (q) => q.split(`\n| where _time >= ${P}`).join('');

/* ── KQL → JS, enough for gone()'s where and case ── */
const kcase = (...a) => { for (let i = 0; i + 1 < a.length; i += 2) if (a[i]) return a[i + 1]; return a[a.length - 1]; };
const iff = (c, a, b) => (c ? a : b);
const isnull = (x) => x === null || x === undefined;
const isnotnull = (x) => !isnull(x);
const js = (e) => e.replace(/(\w+) in \(([^)]*)\)/g, '[$2].includes($1)').replace(/\band\b/g, '&&').replace(/\bor\b/g, '||').replace(/\bcase\(/g, 'kcase(');
const fnOf = (e) => new Function('kcase', 'iff', 'isnull', 'isnotnull', 'now', 'n_snap', 'sl', 'pe', 'pend', `return (${js(e)});`);
/** T5: the clock the rendered guard reads. Default: 1 h after the switch, the hold is on. */
const H1 = P + 3600;
/** The union branch's filter and event of one rendered ledger query, as one JS function of (up, pe, pend, nowS). */
function goneBranch(q) {
  const u = q.slice(q.indexOf('| union ('));
  const where = u.match(/\n\| where (n_snap == 0 .*)\n/)?.[1];
  const ev = u.match(/event = (case\(.*\)), opened_at = po/)?.[1];
  if (!where || !ev) return null;
  const w = fnOf(where), c = fnOf(ev);
  // n = rows in the snapshot, sl = the sender's last_seen in _seen (null: forgotten or never known)
  return (n, sl, pe, pend) => {
    const now = () => H1;
    return w(kcase, iff, isnull, isnotnull, now, n, sl, pe, pend) ? c(kcase, iff, isnull, isnotnull, now, n, sl, pe, pend) : 'dropped';
  };
}
/** T5: the hold ends on the clock: on just before 26 h (93600 s) after P, off from then on. */
const ON = [P, P + 3600, P + 93599];
const OFF = [P + 93600, P + 100000, P + 30 * 86400];
let heldSeen = 0;
const INC = [['open', false], ['opened', false], ['opened', true], ['reminder', false], ['reminder', true], ['resolved', true], ['expired', true]];

for (const load of ['standard', 'fast', 'hourly', 'sixhourly', 'daily']) {
  for (const quiet of [0, 30]) {
    const base = S.normalizeSettings({ searchLoad: load, dataset: 'pulse', notify: { quietM: quiet } });
    for (const [kind, id] of [['asset', 'pulse_ledger_asset'], ['source', 'pulse_ledger_source']]) {
      const plain = qOf(base, id);
      const since = qOf({ ...base, periodSince: P }, id);
      const held = kind === 'asset' && plain.includes('pe != "held"');
      const m = `${load}${quiet ? ' quiet 30' : ''} ${id}${held ? ' (held)' : ''}`;
      if (held) heldSeen++;
      t(`${m}: without periodSince the text equals ledgerQuery`, plain.length > 0 && plain === K.ledgerQuery(base, kind));
      // Spec 084 D16: no 083 hold. The ledgers read no heartbeat, so periodSince changes nothing in them; a sender out of
      // the snapshot keeps its incident while _seen knows it, and expires only when it is forgotten.
      t(`${m}: no 083 hold (93600), periodSince leaves the ledger as it is`, !plain.includes('93600') && !since.includes('93600') && since === plain);
      t(`${m}: expires only when the sender is out of _seen (forgotten after 2592000 s)`,
        plain.includes('n_snap > 0 and isnull(sl), iff(pe in ("resolved", "expired"), pe, "expired")') && plain.includes('now() - sl <= 2592000'));
      const g = goneBranch(plain);
      t(`${m}: gone() branch parsed`, typeof g === 'function');
      if (!g) continue;
      const SEEN = 1797000000;
      for (const [pe, pend] of [...INC, ...(held ? [['held', false]] : [])]) {
        const want = pend || pe === 'held' ? pe : 'open';
        t(`${m}: ${pe}${pend ? ' (pending)' : ''}, sender out of the snapshot but in _seen → ${want}, no new event (got ${g(5, SEEN, pe, pend)})`, g(5, SEEN, pe, pend) === want);
        t(`${m}: ${pe}${pend ? ' (pending)' : ''}, empty snapshot unchanged for a forgotten sender`, g(0, null, pe, pend) === want);
      }
      t(`${m}: a forgotten sender's open incident expires`, g(5, null, 'open', false) === 'expired');
      t(`${m}: no open incident and a non-empty snapshot: no row`, g(5, null, null, null) === 'dropped');
      t(`${m}: no open incident and an empty snapshot: one none row`, g(0, null, null, null) === 'none');
    }
  }
}

t(`the quiet-period (held) asset writer was covered (${heldSeen} loads)`, heldSeen >= 4);

/* ── pulse_alert_long_silence ── */
for (const load of ['standard', 'fast', 'hourly', 'sixhourly']) {
  const base = S.normalizeSettings({ searchLoad: load, dataset: 'pulse', notify: { classes: LONG } });
  const plain = qOf(base, 'pulse_alert_long_silence');
  const since = qOf({ ...base, periodSince: P }, 'pulse_alert_long_silence');
  t(`${load} long silence: deployed`, plain.length > 0 && since.length > 0);
  t(`${load} long silence: without periodSince equals longSilence and has no union`, plain === K.longSilence(base) && !plain.includes('| union'));
  const at = since.indexOf('\n| union (');
  t(`${load} long silence: with periodSince a union carries the senders the read dropped`, at > 0);
  const tail = since.slice(at);
  const ds = plain.match(/^dataset="([^"]+)"/)?.[1];
  t(`${load} long silence: the carried senders are the previous open incidents absent since P`,
    /where alerted_at == mx and event in \("open", "opened", "reminder"\)/.test(tail)
    && tail.includes(`| join kind=leftanti (dataset="${ds}" | where _time >= ${P} | summarize by worker_group, input, asset) on worker_group, input, asset\n`));
  // T5: the carry ends on the clock, 26 h after P, without a redeploy.
  const guard = tail.match(/\n {2}\| where (now\(\) - \d+ < \d+)\n {2}\| join kind=leftanti/)?.[1];
  t(`${load} long silence: T5 the carry is guarded by now() - P < 93600 before the leftanti join (got ${j(guard)})`, guard === `now() - ${P} < 93600`);
  if (guard) {
    const g = (n) => new Function('now', `return (${guard});`)(() => n);
    t(`${load} long silence: T5 carried while under 26 h after P`, ON.every((n) => g(n) === true));
    t(`${load} long silence: T5 not carried from 26 h after P on`, OFF.every((n) => g(n) === false));
  }
  t(`${load} long silence: T5 without periodSince no clock guard`, !plain.includes('93600'));
  t(`${load} long silence: carried as open, never routed`, tail.includes('| extend event = "open", state = "resolved", alerted_at = now()') && !/event = "(opened|reminder|back)"/.test(tail));
  const proj = plain.match(/\n\| project (worker_group, input, asset, criticality[^\n]*)$/)?.[1];
  t(`${load} long silence: the carried rows have the same columns`, !!proj && tail.endsWith(`| project ${proj})`));
  t(`${load} long silence: with the union taken off, only _time >= P differs`, stripSince(since.slice(0, at)) === plain);
}

/* ── the confirmation and the banner ── */
const OPEN = 'Open incidents stay open until the count catches up.';
t('OPEN_STAY text', A.OPEN_STAY === OPEN);
for (const what of ['refresh period', 'accuracy']) t(`switchConfirmation(${what}) says open incidents stay open`, A.switchConfirmation(what, Date.UTC(2026, 11, 16)).includes(OPEN));
const banner = readFileSync(join(root, 'src/components/RestartBanner.tsx'), 'utf8');
t('the restart banner says open incidents stay open', /\$\{OPEN_STAY\}/.test(banner) && /import \{[^}]*OPEN_STAY[^}]*\} from '\.\.\/lib\/accuracy'/.test(banner));

/* ── (2) refreshVerdict: 081's warning above 10,000 senders ── */
const NT = ' Not tested above 10,000 senders.';
const disc = (senders, perMin = 1) => ({ from: 'census', senders, heartbeatsPerHour: senders * perMin * 60, workers: 1, changing: [] });
for (const load of ['standard', 'fast', 'hourly', 'sixhourly', 'daily']) {
  for (const n of [4000, 10000]) {
    const v = C.refreshVerdict(load, disc(n));
    t(`${load} ${n} senders: no warning (got ${j(v.text)})`, !v.text.includes('Not tested'));
  }
  for (const n of [10001, 12000, 45000, 60000]) {
    const v = C.refreshVerdict(load, disc(n));
    t(`${load} ${n} senders: text ends with the warning once (got ${j(v.text)})`, v.text.endsWith(NT) && v.text.indexOf('Not tested') === v.text.length - NT.length + 1);
  }
  const big = C.refreshVerdict(load, disc(60000));
  t(`${load} 60,000 senders: still loadVerdict's level and text, plus the warning`, big.level === C.loadVerdict(load, 60000).level && big.text === C.loadVerdict(load, 60000).text + NT);
}
// The levels are check-083 R6's fixtures; the text changes only by the suffix.
const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/083/discovery.json'), 'utf8'));
for (const c of fx.cases) {
  for (const [l, lv] of Object.entries(c.verdict)) {
    const v = C.refreshVerdict(l, c.discovery, c.accuracy);
    t(`fixture ${c.name} ${l}: level ${lv} (got ${v.level})`, v.level === lv);
    t(`fixture ${c.name} ${l}: warning iff more than 10,000 senders (got ${j(v.text)})`, v.text.endsWith(NT) === c.discovery.senders > 10000);
  }
}

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('test-switch-holds-incidents: all passed');
