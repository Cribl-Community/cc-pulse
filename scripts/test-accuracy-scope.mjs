// Spec 083 D6, review R2: one group's Accuracy changed from Settings writes that group only (its variable, its commit,
// its deploy), keeps every Search object edited in Cribl (Keep mine), leaves Search out when the review read failed,
// and the confirmation names each write.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-acc-scope-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral',
  '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
build('src/lib/periodSwitch.ts', 'p.mjs');
build('src/lib/settings.ts', 's.mjs');
const P = await import(join(tmp, 'p.mjs'));
const S = await import(join(tmp, 's.mjs'));

globalThis.window = globalThis;
globalThis.CRIBL_API_URL = 'http://x/api/v1';
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } };
const j = JSON.stringify;
const src = (p) => readFileSync(join(root, p), 'utf8');

const base = { ...S.normalizeSettings({ searchLoad: 'fast', dataset: 'pulse', rollup: 'off' }), accuracy: { prod: 3600 } };
const prev = { app: 'x', at: 'x', load: 'fast', rollCall: null, dataset: 'pulse', rollupMode: 'raw', settings: { searchLoad: 'fast' }, objects: [] };

/* ── switchReview: Keep mine on every edited object; no read, no Search ── */
const drift = [{ kind: 'saved', id: 'pulse_state', status: 'edited' }, { kind: 'saved', id: 'pulse_alert_missing', status: 'edited+upgrade' },
  { kind: 'saved', id: 'pulse_rollup', status: 'upgrade' }, { kind: 'notification', id: 'pulse_n', status: 'same' }];
const rv = P.switchReview({ deployed: true, drift });
t(`switchReview keeps the edited objects only (got ${j(rv)})`, rv.search && j(rv.kept) === j(['pulse_state', 'pulse_alert_missing']) && rv.keep.includes('pulse_state') && !rv.keep.includes('pulse_rollup'));
const un = P.switchReview(null);
t(`switchReview: a failed read leaves Search out (got ${j(un)})`, un.search === false && un.unread === true);
t('switchReview: never deployed, no Search', P.switchReview({ deployed: false, drift: [] }).search === false);

/* ── switchSteps: keep drops the kept steps, search:false drops the Search plan ── */
const full = P.switchSteps(['prod'], base, prev).map((s) => s.id);
const kept = P.switchSteps(['prod'], base, prev, {}, { keep: ['pulse_state'] }).map((s) => s.id);
t(`the full switch rewrites pulse_state (ids: ${j(full)})`, full.includes('pulse_state') && full.includes('manifest'));
t(`Keep mine leaves pulse_state out of the switch (ids: ${j(kept)})`, !kept.includes('pulse_state') && kept.includes('manifest'));
const noSearch = P.switchSteps(['prod'], base, prev, {}, { search: false }).map((s) => s.id);
t(`search:false is periodPlan only (ids: ${j(noSearch)})`, !noSearch.includes('manifest') && noSearch.includes('hb-period-prod'));

/* ── applySwitch on one group: no request reaches another group; kept searches are not written ── */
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
const writesState = () => reqs.some((x) => x.m !== 'GET' && (/\/saved\/pulse_state$/.test(x.u) || (/saved$/.test(x.u) && /"id":"pulse_state"/.test(x.body))));
await P.applySwitch(base, ['prod'], { nowS: 1797400000 });
t('without Keep mine the switch writes pulse_state (so the kept check below means something)', writesState());
reqs.length = 0;
const r = await P.applySwitch(base, ['prod'], { nowS: 1797400000, keep: ['pulse_state'], search: true });
t('with Keep mine pulse_state is not written', !writesState());
const writes = reqs.filter((x) => x.m !== 'GET');
t(`applySwitch(['prod']) writes nothing on dmz (got ${j(writes.filter((x) => /dmz/.test(x.u + x.body)).map((x) => x.u))})`, !writes.some((x) => /\/m\/dmz\/|"group":"dmz"|groups\/dmz/.test(x.u + x.body)));
const commits = writes.filter((x) => /\/version\/commit/.test(x.u));
t(`one commit, for prod (got ${j(commits.map((x) => x.body))})`, commits.length === 1 && /"group":"prod"/.test(commits[0].body));
t(`the kept pulse_state is not written (got ${j(writes.filter((x) => /pulse_state/.test(x.u)).map((x) => `${x.m} ${x.u}`))})`, !writes.some((x) => /saved\/pulse_state$|saved$/.test(x.u) && /"id":"pulse_state"/.test(x.body)) && !writes.some((x) => /\/saved\/pulse_state$/.test(x.u)));
t(`another search is still rewritten (got ${writes.filter((x) => /saved/.test(x.u)).length} saved writes)`, writes.some((x) => /saved/.test(x.u)));
t('applySwitch reports that Search ran', r.search === true);
reqs.length = 0;
const r2 = await P.applySwitch(base, ['prod'], { nowS: 1797400000, search: false });
t(`search:false writes no saved search (got ${j(reqs.filter((x) => x.m !== 'GET' && /saved/.test(x.u)).map((x) => x.u))})`, !reqs.some((x) => x.m !== 'GET' && /saved/.test(x.u)) && r2.search === false);

/* ── the confirmation names each write ── */
const lines = P.accuracySwitchLines('prod', base, rv).join('\n');
t(`confirmation names the group, the variable, its value, the commit and deploy (got ${lines})`, /prod/.test(lines) && /PULSE_HB_PERIOD_S to 3600/.test(lines) && /commits and deploys prod/.test(lines) && /No other worker group/.test(lines));
t('confirmation warns that other uncommitted changes go with it', /not yet committed on prod is committed and deployed with it/.test(lines));
t('confirmation names the Search rewrite, the kept objects, and that it cannot be undone', /cannot be undone/.test(lines) && /pulse_state, pulse_alert_missing/.test(lines));
t('confirmation when the read failed: Search not changed', /Cribl Search is not changed/.test(P.accuracySwitchLines('prod', base, un).join('\n')));

/* ── Settings wiring ── */
const st = src('src/pages/Settings.tsx');
const ctl = st.slice(st.indexOf('function AccuracyControl'), st.indexOf('function General'));
t('Settings: applySwitch runs on the named group only', /applySwitch\(next, \[p\.group\]/.test(ctl) && !/applySwitch\(next, groups/.test(ctl));
t('Settings: applySwitch gets the Keep mine list and the review verdict', /keep: rv\.keep, search: rv\.search/.test(ctl));
t('Settings: the confirm button waits for the review read', /disabled=\{busy \|\| !staged\}/.test(ctl) && /readSwitchReview\(/.test(ctl));
t('Settings: the confirmation lists accuracySwitchLines', /accuracySwitchLines\(pending\.group/.test(ctl));
const ds = src('src/components/useDeployStatus.ts');
const rd = ds.slice(ds.indexOf('export async function readSwitchReview'));
t('readSwitchReview: a failed read throws (no .catch on listSaved)', rd.length > 0 && /listSaved\(\), readExtra\(\)/.test(rd.slice(0, 600)) && /throw new Error/.test(rd.slice(0, 600)));

if (fail) { console.log(`test-accuracy-scope: ${fail} failed`); process.exit(1); }
console.log('test-accuracy-scope: all passed');
