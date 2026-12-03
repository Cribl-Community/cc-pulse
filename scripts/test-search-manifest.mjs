// Spec 043 D1 / §1 / §5: the deployments/search manifest, the group record's app + prevCommit, installedLoad 'mixed'.
// Run: node scripts/test-search-manifest.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-sm-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const load = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
};
const D = await load('src/lib/deploy.ts', 'deploy');
const Dr = await load('src/lib/drift.ts', 'drift');
const C = await load('src/lib/cadence.ts', 'cadence');

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const learning = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
const mk = (load, extra = {}) => ({ dataset: 'pulse_metrics', destination: 'pulse_lake', rollup: 'off', notify: { targets: ['system_notifications'], email: 'a@b.c' }, learning,
  ...(load ? { searchLoad: load } : {}), rollCall: { hour: 7, tz: 'UTC', allClear: false }, ...extra });

/** A small org: saved searches and notifications are stored, lookups accept uploads. `failPost` makes POSTs of that id fail. */
const stubOrg = (opts = {}) => {
  const { saved = [], notes = [], groups = {} } = opts; // opts.failPost is read per call, so a test can clear them
  const store = { saved: new Map(saved.map((x) => [x.id, x])), notes: new Map(notes.map((x) => [x.id, x])), kv: new Map() };
  const calls = [];
  globalThis.window = { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '' };
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace('http://x/api/v1', '').replace(/^.*\/api\/v1/, '');
    const method = (init.method ?? 'GET').toUpperCase();
    const raw = typeof init.body === 'string' ? init.body : undefined;
    let body; try { body = raw === undefined ? undefined : JSON.parse(raw); } catch { body = undefined; }
    calls.push({ path, method, raw, body });
    const res = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
    if (path.startsWith('/kvstore/')) {
      const key = path.slice('/kvstore/'.length);
      if (method === 'PUT') { store.kv.set(key, raw); return new Response('', { status: 200 }); }      return store.kv.has(key) ? new Response(store.kv.get(key), { status: 200 }) : new Response('not found', { status: 404 });
    }
    if (/\/search\/saved(\/|$)/.test(path)) {
      if (method === 'GET') return res({ items: [...store.saved.values()] });
      if (method === 'POST' && opts.failPost && body?.id === opts.failPost) return res({ message: 'boom' }, 500);
      store.saved.set(body.id, body); return res({ items: [body] });
    }
    if (/\/notifications(\/|$)/.test(path)) {
      if (method === 'GET') return res({ items: [...store.notes.values()] });
      store.notes.set(body.id, body); return res({ items: [body] });
    }
    if (/\/system\/lookups\?filename=/.test(path)) return res({ filename: `${path.split('filename=')[1]}.tmp` });
    const g = /^\/master\/groups\/([^/]+)$/.exec(path);
    if (g && method === 'GET') return groups[g[1]] ? res({ items: [{ id: g[1], ...groups[g[1]] }] }) : res({ message: 'no' }, 404);
    if (/\/routes\/default$/.test(path) && method === 'GET') return res({ items: [{ id: 'default', routes: [] }] });
    if (path === '/version/commit') return res({ items: [{ commit: 'def4567890' }] });
    return res({ items: [] });
  };
  return { store, calls };
};

const runPlan = async (s) => {
  const plan = D.alertsPlan(s, true, undefined, []);
  for (const st of plan) await st.run();
  return plan;
};
const manifestOf = (org) => { const v = org.store.kv.get('deployments/search'); return v === undefined ? undefined : JSON.parse(v); };
const entry = (m, kind, id) => m.objects.filter((o) => o.kind === kind && o.id === id);
/** The last body sent for each object, as written (saved and notification POST/PATCH, lookup CSV upload). */
const lastWrites = (calls) => {
  const out = new Map();
  for (const c of calls) {
    if (c.method === 'GET') continue;
    if (/\/search\/saved(\/|$)/.test(c.path)) out.set(`saved:${c.body.id}`, c.body);
    else if (/\/notifications(\/|$)/.test(c.path)) out.set(`notification:${c.body.id}`, c.body);
    else if (/\/system\/lookups\?filename=/.test(c.path) && c.method === 'PUT') out.set(`lookup:${c.path.split('filename=')[1]}`, c.raw);
  }
  return out;
};

/* ── Standard deploy over an org with a running test notification ── */
const org = stubOrg({ saved: [{ id: 'pulse_notify_test', query: 'q', status: 'x', schedule: { enabled: true, cronSchedule: '* * * * *', tz: 'UTC' } }] });
const s = mk('standard');
const plan = await runPlan(s, org);
t('the plan ends with the manifest step', plan.at(-1).id === 'manifest' && plan.at(-2).id === 'stop_test');
const kvWrites = org.calls.filter((c) => c.method !== 'GET');
t('the manifest PUT is the last write of the Search lane', kvWrites.at(-1)?.method === 'PUT' && kvWrites.at(-1)?.path === '/kvstore/deployments/search');
const m = manifestOf(org);
t('manifest: app is APP_VERSION (package.json)', m?.app === pkg.version);
t('manifest: at is an ISO time', typeof m?.at === 'string' && Number.isFinite(Date.parse(m.at)) && Math.abs(Date.parse(m.at) - Date.now()) < 120_000);
t('manifest: load, rollCall, dataset, rollupMode', m.load === 'standard' && JSON.stringify(m.rollCall) === JSON.stringify(s.rollCall) && m.dataset === 'pulse_metrics' && m.rollupMode === 'raw');
t('manifest: settings the searches were built from', m.settings?.dataset === s.dataset && m.settings.searchLoad === 'standard' && JSON.stringify(m.settings.learning) === JSON.stringify(learning)
  && JSON.stringify(m.settings.notify) === JSON.stringify(s.notify));
const writes = lastWrites(org.calls);
const kinds = (k) => [...writes.keys()].filter((x) => x.startsWith(`${k}:`)).length;
t('the run wrote saved searches, notifications and lookups', kinds('saved') >= 7 && kinds('notification') >= 1 && kinds('lookup') === 4);
t('manifest: exactly one entry per object written', m.objects.length === writes.size
  && m.objects.every((o) => entry(m, o.kind, o.id).length === 1 && writes.has(`${o.kind}:${o.id}`)));
const bad = m.objects.filter((o) => o.hash !== Dr.hashOf(o.kind, writes.get(`${o.kind}:${o.id}`)));
t(`manifest: each hash is hashOf over the body Pulse sent (${bad.map((o) => o.id).join(', ') || 'all match'})`, bad.length === 0);
for (const id of ['pulse_overrides.csv', 'pulse_assets.csv', 'pulse_names.csv', 'pulse_maintenance.csv']) {
  const csv = writes.get(`lookup:${id}`);
  t(`lookup ${id}: hash === hashOf('lookup', the CSV PUT to /system/lookups)`, typeof csv === 'string' && /^"?[a-z_]+/.test(csv)
    && entry(m, 'lookup', id)[0]?.hash === Dr.hashOf('lookup', csv));
}
const stop = org.calls.filter((c) => c.method === 'PATCH' && c.path.endsWith('/search/saved/pulse_notify_test')).at(-1);
t('pulse_notify_test: the entry is the stop_test PATCH body (schedule off)', !!stop && stop.body.schedule.enabled === false
  && entry(m, 'saved', 'pulse_notify_test')[0]?.hash === Dr.hashOf('saved', stop.body));
t('no DELETE', !org.calls.some((c) => c.method === 'DELETE'));

/* ── a failed write is not listed ── */
const org2 = stubOrg({ failPost: 'pulse_state' });
const plan2 = D.alertsPlan(mk('standard'), true, undefined, []);
for (const st of plan2) { try { await st.run(); } catch { /* the failed step */ } }
const m2 = manifestOf(org2);
t('a saved search whose write failed is not in the manifest', !!m2 && entry(m2, 'saved', 'pulse_state').length === 0 && entry(m2, 'saved', 'pulse_rollup').length === 1);

/* ── Economy over a Standard install: the disable PATCHes are recorded as sent ── */
const IDS = ['pulse_rollup', 'pulse_state', 'pulse_ledger_asset', 'pulse_ledger_source', 'pulse_alert_missing', 'pulse_alert_source_down', 'pulse_source_digest'];
const org3 = stubOrg({ saved: IDS.map((id) => ({ id, query: 'q', status: 'x', schedule: { enabled: true, cronSchedule: '*/5 * * * *', tz: 'UTC' } })) });
await runPlan(mk('daily'), org3);
const m3 = manifestOf(org3);
const offOk = IDS.every((id) => { const p = org3.calls.filter((c) => c.method === 'PATCH' && c.path.endsWith(`/search/saved/${id}`)).at(-1);
  return !!p && p.body.schedule.enabled === false && entry(m3, 'saved', id)[0]?.hash === Dr.hashOf('saved', p.body); });
t('daily: each disabled search is recorded with the hash of its disable PATCH', offOk && m3.load === 'daily' && entry(m3, 'saved', 'pulse_roll_call').length === 1);

/* ── R4 (spec 062 D4): runAll records a half-applied deploy as partial, unwritten objects keep their hash, and
   retryLane writes the complete record once the retried write is done ── */
const P = await load('src/lib/plan.ts', 'plan');
const asLane = (steps) => steps.map((x) => ({ ...x, id: `search/${x.id}`, needs: (x.needs ?? []).map((n) => `search/${n}`) }));
const planR = D.alertsPlan(mk('standard'), true, undefined, []);
const man = planR.find((x) => x.id === 'manifest');
t('the manifest step is an always step (it runs after a failed step) and comes last', man?.always === true && planR.at(-1)?.id === 'manifest');
{
  const prevRec = { ...m, app: '0.0.1', objects: [...m.objects, { kind: 'saved', id: 'pulse_old_thing', hash: 'h-old' }] };
  const prevState = entry(prevRec, 'saved', 'pulse_state')[0]?.hash;
  const o = { failPost: 'pulse_state' };
  const orgR = stubOrg(o);
  orgR.store.kv.set('deployments/search', JSON.stringify(prevRec));
  const lane = asLane(D.alertsPlan(mk('standard'), true, undefined, []));
  const r1 = await P.runAll(lane, {}, () => {});
  t('runAll: the pulse_state write fails', r1.state['search/pulse_state']?.s === 'failed');
  t(`runAll: the manifest step still runs after a failed write (${r1.state['search/manifest']?.s})`, r1.state['search/manifest']?.s === 'done');
  const kept1 = manifestOf(orgR);
  t(`runAll: the record is partial, names pulse_state and keeps prevApp 0.0.1 (so the upgrade banner stays) (${JSON.stringify({ partial: kept1?.partial, failedAt: kept1?.failedAt, prevApp: kept1?.prevApp })})`,
    kept1?.partial === true && kept1.failedAt === 'pulse_state' && /boom|500/.test(kept1.failedMsg ?? '') && kept1.prevApp === '0.0.1');
  t('runAll: pulse_state (not written) keeps its previous hash; pulse_rollup (written) is recorded',
    entry(kept1, 'saved', 'pulse_state')[0]?.hash === prevState && entry(kept1, 'saved', 'pulse_rollup').length === 1);
  delete o.failPost;
  const r2 = await P.retryLane(lane, r1.state, 'search', () => {});
  const m5 = manifestOf(orgR);
  t(`retryLane: the manifest step runs again once the retried write is done (${r2.state['search/manifest']?.s})`, r2.failed.length === 0 && r2.state['search/manifest']?.s === 'done');
  t('retryLane: the record now says APP_VERSION, is complete and lists the retried pulse_state', m5?.app === pkg.version && !m5.partial && !m5.failedAt
    && entry(m5, 'saved', 'pulse_state').length === 1);
  t('retryLane: the first run\'s writes are recorded too', entry(m5, 'saved', 'pulse_rollup').length === 1 && entry(m5, 'lookup', 'pulse_assets.csv').length === 1);
  t('an object not written this run keeps its recorded hash', entry(m5, 'saved', 'pulse_old_thing')[0]?.hash === 'h-old');
  t('still one entry per object', m5.objects.every((x) => entry(m5, x.kind, x.id).length === 1));
}
{
  // Keep mine: the kept search keeps the hash Pulse last wrote, so the next visit still classifies it edited (not unknown).
  const orgK = stubOrg();
  orgK.store.kv.set('deployments/search', JSON.stringify(m));
  const wrote = writes.get('saved:pulse_state');
  const mine = { ...wrote, query: `${wrote.query}\n| where 1 == 1` };
  orgK.store.saved.set('pulse_state', mine);
  const r = await P.runAll(asLane(D.alertsPlan(mk('standard'), true, undefined, [], undefined, { keep: ['pulse_state'] })), {}, () => {});
  const mk1 = manifestOf(orgK);
  t('Keep mine: the deploy is recorded', r.failed.length === 0 && r.state['search/manifest']?.s === 'done' && mk1?.app === pkg.version);
  t('Keep mine: pulse_state is not written', orgK.store.saved.get('pulse_state') === mine);
  t('Keep mine: pulse_state keeps the hash of the previous record', entry(mk1, 'saved', 'pulse_state')[0]?.hash === entry(m, 'saved', 'pulse_state')[0]?.hash);
  const rows = Dr.classify([{ kind: 'saved', id: 'pulse_state', body: wrote }], [{ kind: 'saved', id: 'pulse_state', body: mine }], mk1);
  t(`Keep mine: the next visit classifies the kept search edited (${rows[0]?.status})`, rows[0]?.status === 'edited');
}

/* ── R5: the schedules switch is recorded, and the outdated count reads it ── */
{
  const O = await load('src/lib/outdated.ts', 'outdated');
  const sOff = mk('standard');
  const orgOff = stubOrg();
  await P.runAll(asLane(D.alertsPlan(sOff, false, undefined, [])), {}, () => {});
  const mOff = manifestOf(orgOff);
  t('schedules off: the manifest records enabled: false', mOff?.enabled === false);
  t('(schedules on: the manifest records enabled: true)', m.enabled === true);
  const installedOff = [...orgOff.store.saved.values()];
  t('schedules off: the saved searches were written with schedule.enabled false', installedOff.length >= 7 && installedOff.every((x) => x.schedule?.enabled === false));
  const rowsOff = O.savedDrift(sOff, installedOff, mOff);
  const up = rowsOff.filter((r) => r.status !== 'same').map((r) => `${r.id}:${r.status}`);
  t(`schedules off, nothing changed: every saved search is same (${up.join(', ') || 'all same'})`, up.length === 0);
  t('schedules off, nothing changed: 0 outdated', O.outdatedCount(rowsOff) === 0);
  t('desiredSaved: the bodies carry the recorded schedules switch', O.desiredSaved(sOff, mOff).filter((d) => !d.off).every((d) => d.body.schedule.enabled === false));
  // A record written before `enabled` was recorded: the hashes say the schedules were off.
  const legacy = { ...mOff }; delete legacy.enabled;
  t('a record without enabled, deployed with schedules off: inferred off, 0 outdated', O.deployedEnabled(sOff, legacy) === false
    && O.outdatedCount(O.savedDrift(sOff, installedOff, legacy)) === 0);
  const legacyOn = { ...m }; delete legacyOn.enabled;
  t('a record without enabled, deployed with schedules on: inferred on', O.deployedEnabled(mk('standard'), legacyOn) === true);
  t('no record: schedules on', O.deployedEnabled(sOff, null) === true);
  // A real upgrade still shows: the recorded hash of pulse_state is an older body.
  const older = { ...orgOff.store.saved.get('pulse_state'), query: 'old query' };
  const instUp = installedOff.map((x) => (x.id === 'pulse_state' ? older : x));
  const manUp = { ...mOff, objects: mOff.objects.map((o) => (o.kind === 'saved' && o.id === 'pulse_state' ? { ...o, hash: Dr.hashOf('saved', older) } : o)) };
  const rowUp = O.savedDrift(sOff, instUp, manUp).find((r) => r.id === 'pulse_state');
  t(`schedules off, an older pulse_state: upgrade on the query only (${rowUp?.status}: ${rowUp?.fields.map((f) => f.name).join(', ')})`,
    rowUp?.status === 'upgrade' && rowUp.fields.length === 1 && rowUp.fields[0].name === 'query');
}

/* ── the reader ── */
stubOrg();
t('loadSearchManifest: absent → null', (await D.loadSearchManifest()) === null);
const org4 = stubOrg();
org4.store.kv.set('deployments/search', JSON.stringify(m));
const back = await D.loadSearchManifest();
t('loadSearchManifest: present → the record', back?.app === m.app && back.objects.length === m.objects.length);

/* ── group record: app + prevCommit ── */
const org5 = stubOrg({ groups: { g1: { configVersion: 'abc1234def' } } });
const gp = D.routePlan('g1', ['syslog:in_syslog'], mk('standard'));
for (const st of gp) await st.run();
const rec = JSON.parse(org5.store.kv.get('deployments/g1') ?? 'null');
t('group record: app is APP_VERSION', rec?.app === pkg.version);
t('group record: prevCommit is the commit read before the deploy', rec?.prevCommit === 'abc1234def');
const firstRead = org5.calls.findIndex((c) => c.method === 'GET' && c.path === '/master/groups/g1');
const commitAt = org5.calls.findIndex((c) => c.path === '/version/commit');
t('the group commit is read before the commit', firstRead >= 0 && firstRead < commitAt);
const org6 = stubOrg();
for (const st of D.routePlan('g2', [], mk('standard'))) await st.run();
const rec6 = JSON.parse(org6.store.kv.get('deployments/g2') ?? 'null');
t('group record: unreadable commit → prevCommit null, deploy still recorded', rec6?.app === pkg.version && rec6.prevCommit === null);
t('deployedBy: a record without app reads as an earlier Pulse', D.deployedBy({ group: 'g', at: 'x' }) === 'an earlier Pulse' && D.deployedBy(null) === D.EARLIER_PULSE);
t('deployedBy: a 043 record names its version', D.deployedBy(rec) === `Pulse ${pkg.version}`);

/* ── installedLoad 'mixed' ── */
const st = (id, cron, enabled = true, exists = true) => ({ id, cron, enabled, exists });
t("installedLoad: roll call + pulse_state on → 'mixed'", C.installedLoad([st('pulse_roll_call', '0 6 * * *'), st('pulse_state', '*/5 * * * *')]) === 'mixed');
t('installedLoad: single loads unchanged', C.installedLoad([st('pulse_state', '*/5 * * * *')]) === 'standard' && C.installedLoad([st('pulse_state', '5 * * * *')]) === 'hourly'
  && C.installedLoad([st('pulse_roll_call', '0 6 * * *'), st('pulse_state', '*/5 * * * *', false)]) === 'daily' && C.installedLoad([]) === null);

if (fail) process.exit(1);
console.log('search-manifest ok');
