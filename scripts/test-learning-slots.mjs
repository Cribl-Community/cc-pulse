// Spec 083 follow-up T1. (1) D9 learning time: a slotted pulse_state learns until 10 minutes' worth of slots
// (active_min * slot_s), the unslotted text keeps `active_min < 10`. (2) Alerts' "Change the refresh period and deploy"
// (confirmLoad) runs its plan with the review read's Keep mine list: an edited pulse_state is not written, the heartbeat
// period still is, on every deployed group. The plan runs against a mocked fetch.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-learn-slots-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral',
  '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
build('src/lib/periodSwitch.ts', 'p.mjs');
build('src/lib/settings.ts', 's.mjs');
build('src/lib/kql.ts', 'k.mjs');
build('src/lib/plan.ts', 'plan.mjs');
const P = await import(join(tmp, 'p.mjs'));
const S = await import(join(tmp, 's.mjs'));
const K = await import(join(tmp, 'k.mjs'));
const PL = await import(join(tmp, 'plan.mjs'));

globalThis.window = globalThis;
globalThis.CRIBL_API_URL = 'http://x/api/v1';
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } };
const j = JSON.stringify;
const src = (p) => readFileSync(join(root, p), 'utf8');

/* ── (1) learning time ── */
const stateOf = (s) => K.savedSearches(s).find((d) => d.id === 'pulse_state')?.query ?? '';
const NEW = 'active_min * coalesce(slot_s, 60) < 600';
for (const load of ['hourly', 'sixhourly']) {
  const q = stateOf(S.normalizeSettings({ searchLoad: load, dataset: 'pulse' }));
  t(`${load} pulse_state learns on 10 minutes of slots (${NEW})`, q.includes(`case(${NEW}, "learning"`));
  t(`${load} pulse_state no longer counts 10 slots`, !q.includes('active_min < 10'));
}
const fastAcc = stateOf({ ...S.normalizeSettings({ searchLoad: 'fast', dataset: 'pulse' }), accuracy: { prod: 3600 } });
t('fast with a coarser group is slotted: new learning expression', fastAcc.includes(`case(${NEW}, "learning"`));
const fast = stateOf(S.normalizeSettings({ searchLoad: 'fast', dataset: 'pulse' }));
t('fast without accuracy keeps active_min < 10', fast.includes('case(active_min < 10, "learning"') && !fast.includes(NEW));
const rc = K.rollCallQuery(S.normalizeSettings({ searchLoad: 'daily', dataset: 'pulse' }));
t('the roll call (Once a day) learns on 10 minutes of slots too', rc.includes(`case(${NEW}, "learning"`) && !rc.includes('active_min < 10'));

/* ── (2) confirmLoad's plan, with the review read's keep list ── */
const next = S.normalizeSettings({ searchLoad: 'hourly', dataset: 'pulse', rollup: 'off' });
const prev = { app: 'x', at: 'x', load: 'fast', rollCall: null, dataset: 'pulse', rollupMode: 'raw', settings: { searchLoad: 'fast' }, objects: [] };
const groups = ['dmz', 'prod'];
const rv = P.switchReview({ deployed: true, drift: [{ kind: 'saved', id: 'pulse_state', status: 'edited' }, { kind: 'saved', id: 'pulse_rollup', status: 'same' }] });
t(`the review keeps the edited pulse_state (got ${j(rv)})`, rv.search === true && rv.keep.includes('pulse_state') && j(rv.kept) === j(['pulse_state']));

const reqs = [];
globalThis.fetch = async (url, init = {}) => {
  const u = String(url), m = (init.method ?? 'GET').toUpperCase();
  reqs.push({ m, u, body: init.body ? String(init.body) : '' });
  const res = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  if (/\/kvstore\/deployments\/search$/.test(u) && m === 'GET') return res(200, prev);
  if (/\/kvstore\//.test(u)) return m === 'GET' ? res(404, {}) : res(200, {});
  if (/\/lib\/vars\//.test(u) && m === 'GET') return res(404, { message: 'not found' });
  if (/\/version\/commit/.test(u)) return res(200, { items: [{ commit: 'c0ffee00' }] });
  return res(200, { items: [] });
};
const writes = () => reqs.filter((x) => x.m !== 'GET');
const writesState = () => writes().some((x) => /\/saved\/pulse_state$/.test(x.u) || (/saved$/.test(x.u) && /"id":"pulse_state"/.test(x.body)));
const hbWritten = (g) => writes().some((x) => new RegExp(`/m/${g}/`).test(x.u) && /lib\/vars/.test(x.u) && /PULSE_HB_PERIOD_S/.test(x.u + x.body));
const run = (o) => PL.runAll(P.switchSteps(groups, next, prev, {}, o), {}, () => undefined);

await run({});
t('without a keep list the plan writes pulse_state (so the kept check means something)', writesState());
reqs.length = 0;
const r = await run({ keep: rv.keep, search: rv.search });
t(`with pulse_state in keep, no PUT/POST/PATCH targets pulse_state (got ${j(writes().filter((x) => /pulse_state/.test(x.u + x.body)).map((x) => `${x.m} ${x.u}`))})`, !writesState());
t('other saved searches are still written', writes().some((x) => /saved/.test(x.u)));
t(`the heartbeat period is still written to every deployed group (writes: ${j(writes().map((x) => `${x.m} ${x.u}`))})`, hbWritten('prod') && hbWritten('dmz'));
t(`the plan reported no failure (got ${j(r.failed)})`, r.failed.length === 0);
reqs.length = 0;
const un = P.switchReview(null);
await run({ keep: un.keep, search: un.search });
t('a failed review read leaves Search out: no saved search written', !writes().some((x) => /saved/.test(x.u)));
t('a failed review read still writes the heartbeat period', hbWritten('prod') && hbWritten('dmz'));

/* ── confirmation and outcome text ── */
const lines = P.loadSwitchLines(groups, rv).join('\n');
t(`the confirmation names the groups and the kept objects (got ${lines})`, /PULSE_HB_PERIOD_S on dmz, prod/.test(lines) && /Kept as edited in Cribl \(not overwritten\): pulse_state/.test(lines) && /cannot be undone/.test(lines));
t('the confirmation on a failed read sends the user to Setup → Review changes', /Setup → Review changes/.test(P.loadSwitchLines(groups, un).join('\n')) && /not changed/.test(P.loadSwitchLines(groups, un).join('\n')));
const ok = P.loadSwitchOutcome('every hour', groups, [], true, rv);
t(`outcome when Search ran names it and the kept objects (got ${ok})`, /deployed to dmz, prod and Search\./.test(ok) && /Kept as edited in Cribl: pulse_state\./.test(ok));
const left = P.loadSwitchOutcome('every hour', groups, [], false, un);
t(`outcome when the read failed does not claim Search (got ${left})`, !/and Search/.test(left) && /deployed to dmz, prod\./.test(left) && /Setup → Review changes/.test(left));
const never = P.loadSwitchOutcome('every hour', groups, [], false, P.switchReview({ deployed: false, drift: [] }));
t(`outcome when Search was never deployed does not claim it (got ${never})`, !/and Search/.test(never));
t('outcome on a failed step names it', /1 deploy step failed \(hb-period-prod\)/.test(P.loadSwitchOutcome('every hour', groups, ['hb-period-prod'], true, rv)));

/* ── Alerts wiring ── */
const alerts = src('src/pages/Alerts.tsx');
const cl = alerts.slice(alerts.indexOf('const confirmLoad'), alerts.indexOf('const kinds = useMemo'));
t('Alerts: staging a switch runs readSwitchReview → switchReview', /readSwitchReview\(settings\)\.then\(\(r\) => switchReview\(r\), \(\) => switchReview\(null\)\)/.test(alerts));
t('Alerts: confirmLoad passes keep and search to the Search plan', /switchSteps\(switchGroups, next, prev, \{[^}]*\}, \{ keep: rev\.keep, search: rev\.search \}\)/.test(cl));
t('Alerts: the outcome is based on whether Search ran', /const searched = !!prev && rev\.search/.test(cl) && /loadSwitchOutcome\(label, switchGroups, r\.failed, searched, rev\)/.test(cl));
t('Alerts: the confirm button waits for the review read', /disabled=\{switchBusy \|\| !stagedRev\}/.test(alerts) && /loadSwitchLines\(switchGroups, stagedRev\)/.test(alerts));

if (fail) { console.log(`test-learning-slots: ${fail} failed`); process.exit(1); }
console.log('test-learning-slots: all passed');
