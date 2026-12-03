// Spec 043 §3/§4/§6 (review finding R8): drift covers the notifications and the lookups, not only the saved searches.
// A notification or lookup edited in Cribl reads `edited` (with its Now → After fields), can be kept, and a kept
// notification is not overwritten by the deploy. Run: node scripts/test-drift-kinds.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-dk-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const load = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', 'process.env.NODE_ENV': '"production"',
      __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
};
const D = await load('src/lib/deploy.ts', 'deploy');
const O = await load('src/lib/outdated.ts', 'outdated');
const Dr = await load('src/lib/drift.ts', 'drift');
const R = await load('src/lib/review.ts', 'review');
const H = await load('src/components/useDeployStatus.ts', 'status');

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const learning = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
const route = { id: 'r1', name: 'P1', when: { maxCriticality: 1 }, targets: ['pulse_slack'], final: false };
const mk = (load, notify = {}) => ({ dataset: 'pulse_metrics', destination: 'pulse_lake', rollup: 'off', learning, searchLoad: load,
  notify: { targets: ['system_notifications', 'pulse_slack'], email: 'a@b.c', routes: [route], ...notify }, rollCall: { hour: 7, tz: 'UTC', allClear: false } });
const nowS = Math.floor(Date.now() / 1000);
const KV0 = {
  overrides: [{ input: 'in1', asset: 'a1', action: 'mute', max_gap_s: 0, note: 'x' }],
  inventory: { a1: { criticality: 1, team: 'ops' } },
  clusters: {}, 'policies/classify': [],
  maintenance: [{ id: 'w1', scope: '*', start: nowS - 100, end: nowS + 7200, reason: 'patching' }],
};

/** A small org: saved searches, notifications, targets and lookups (raw CSV), and app KV. */
const stubOrg = () => {
  const store = { saved: new Map(), notes: new Map(), lookups: new Map(), kv: new Map(Object.entries(KV0).map(([k, v]) => [k, JSON.stringify(v)])),
    targets: [{ id: 'pulse_slack', type: 'slack' }], fail: new Set() };
  const calls = [];
  globalThis.window = { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '' };
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace('http://x/api/v1', '');
    const method = (init.method ?? 'GET').toUpperCase();
    const raw = typeof init.body === 'string' ? init.body : undefined;
    let body; try { body = raw === undefined ? undefined : JSON.parse(raw); } catch { body = undefined; }
    calls.push({ path, method });
    const res = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
    for (const f of store.fail) if (path.includes(f)) return res({ message: 'boom' }, 500);
    if (path.startsWith('/kvstore/')) {
      const key = path.slice('/kvstore/'.length);
      if (method === 'PUT') { store.kv.set(key, raw); return new Response('', { status: 200 }); }
      return store.kv.has(key) ? new Response(store.kv.get(key), { status: 200 }) : new Response('not found', { status: 404 });
    }
    if (/\/search\/saved(\/|$)/.test(path)) {
      if (method === 'GET') return res({ items: [...store.saved.values()] });
      store.saved.set(body.id, body); return res({ items: [body] });
    }
    if (/\/notifications(\/|$)/.test(path)) {
      if (method === 'GET') return res({ items: [...store.notes.values()] });
      store.notes.set(body.id, body); return res({ items: [body] });
    }
    if (path === '/notification-targets') return res({ items: store.targets });
    const up = /\/system\/lookups\?filename=(.+)$/.exec(path);
    if (up) { store.lookups.set(up[1], raw); return res({ filename: `${up[1]}.tmp` }); }
    const content = /\/system\/lookups\/([^/]+)\/content\?raw=1$/.exec(path);
    if (content) return new Response(store.lookups.get(content[1]) ?? '', { status: 200, headers: { 'content-type': 'text/csv' } });
    if (/\/system\/lookups$/.test(path) && method === 'GET') return res({ items: [...store.lookups.keys()].map((id) => ({ id })) });
    return res({ items: [] });
  };
  return { store, calls };
};
const runPlan = async (s, opts) => { for (const st of D.alertsPlan(s, true, undefined, [], {}, opts)) await st.run(); };
const manifestOf = (org) => JSON.parse(org.store.kv.get('deployments/search'));
const installedOf = (org) => ({ saved: [...org.store.saved.values()], notifications: [...org.store.notes.values()], lookups: Object.fromEntries(org.store.lookups) });
const types = { pulse_slack: 'slack' };
const sources = (kv = KV0) => ({ overrides: kv.overrides, inventory: kv.inventory, clusters: kv.clusters, rules: kv['policies/classify'], windows: kv.maintenance });
const desired = (s, m, kv) => ({ notifications: O.desiredNotifications(s, m, types, {}), lookups: O.desiredLookups(sources(kv)) });
const drift = (s, org, kv) => { const m = manifestOf(org); return O.searchDrift(s, installedOf(org), m, desired(s, m, kv)); };
const row = (rows, kind, id) => rows.find((r) => r.kind === kind && r.id === id);

for (const load of ['standard', 'daily']) {
  const s = mk(load);
  const org = stubOrg();
  await runPlan(s);
  const m = manifestOf(org);

  /* 1 · desired = what the deploy writes: the same ids and the same hashes as the manifest it recorded */
  const noteHashes = new Map(m.objects.filter((o) => o.kind === 'notification').map((o) => [o.id, o.hash]));
  const want = O.desiredNotifications(s, m, types, {});
  t(`${load}: the deploy wrote notifications (${noteHashes.size}), the route's among them`, noteHashes.size >= 2 && (load === 'daily' || [...noteHashes.keys()].some((id) => id.includes('_route_r1'))));
  t(`${load}: desiredNotifications has exactly the ids the deploy recorded`,
    want.length === noteHashes.size && want.every((o) => noteHashes.has(o.id)));
  t(`${load}: desiredNotifications hashes = the hashes of the bodies the deploy sent`, want.every((o) => Dr.hashOf('notification', o.body) === noteHashes.get(o.id)));
  const lookHashes = new Map(m.objects.filter((o) => o.kind === 'lookup').map((o) => [o.id, o.hash]));
  const wantL = O.desiredLookups(sources());
  t(`${load}: desiredLookups = the 4 CSVs the deploy uploaded`, lookHashes.size === 4 && wantL.length === 4
    && wantL.every((o) => Dr.hashOf('lookup', o.body) === lookHashes.get(o.id) && o.body === org.store.lookups.get(o.id)));

  /* 2 · right after the deploy nothing differs */
  const rows0 = drift(s, org);
  t(`${load}: notifications and lookups are compared (rows for each)`, rows0.filter((r) => r.kind === 'notification').length === noteHashes.size
    && rows0.filter((r) => r.kind === 'lookup').length === 4);
  t(`${load}: right after the deploy every notification and lookup is same`, rows0.filter((r) => r.kind !== 'saved').every((r) => r.status === 'same'));
}

{
  const onlyNamed = { 'only-named': { name: 'B name' } };
  const want = O.desiredLookups({ overrides: [], inventory: onlyNamed, clusters: {}, rules: [], windows: [] });
  const names = want.find((o) => o.id === 'pulse_names.csv')?.body ?? '';
  const assets = want.find((o) => o.id === 'pulse_assets.csv')?.body ?? '';
  t('desiredLookups: name-only inventory has pulse_names template + row, and a pulse_assets row with display_name (073 D3)', want.length === 4
    && names.includes('"__example__","template"') && names.includes('"only-named","B name"') && assets.includes('only-named') && assets.includes('B name'));
}

{
  const s = mk('standard');
  const org = stubOrg();
  await runPlan(s);
  const noteId = [...org.store.notes.keys()].find((id) => id.includes('_route_r1'));
  const before = structuredClone(org.store.notes.get(noteId));

  /* 3 · a notification edited in Cribl → Edited in Cribl, with its Now → After field (savedDrift alone never saw it) */
  org.store.notes.set(noteId, { ...before, conf: { ...before.conf, message: 'my own text' } });
  let rows = drift(s, org);
  const e = row(rows, 'notification', noteId);
  t('edited notification → edited', e?.status === 'edited');
  t('its fields: the message, Now = mine, After = what Pulse writes', e?.fields.some((f) => f.name === 'message' && f.now === 'my own text' && f.after === String(before.conf.message)) === true);
  t('the old saved-only drift had no row for it (the bug)', !O.savedDrift(s, installedOf(org).saved, manifestOf(org)).some((r) => r.kind === 'notification'));
  const model = R.reviewModel({ pending: [], drift: rows, from: pkg.version, to: pkg.version });
  t('the review lists it under Edited in Cribl, as a Notification', model.edited.some((r) => r.id === noteId && r.where === 'Notification' && r.why === 'Edited in Cribl since Pulse wrote it'));
  t('Keep mine for a notification keeps its own id', R.keepStepId({ kind: 'notification', id: noteId }) === noteId);

  /* 4 · Keep mine: the deploy does not write it, the manifest keeps the old hash, the next visit still says edited */
  const oldHash = manifestOf(org).objects.find((o) => o.kind === 'notification' && o.id === noteId).hash;
  await runPlan(s, { keep: [noteId] });
  t('kept notification: not overwritten', org.store.notes.get(noteId).conf.message === 'my own text');
  t('kept notification: the manifest keeps its previous hash', manifestOf(org).objects.find((o) => o.kind === 'notification' && o.id === noteId)?.hash === oldHash);
  t('kept notification: still edited on the next visit', row(drift(s, org), 'notification', noteId)?.status === 'edited');
  const other = [...org.store.notes.keys()].find((id) => id !== noteId);
  t('Keep mine on one notification still writes the others', row(drift(s, org), 'notification', other)?.status === 'same');

  /* 5 · Setup's plan: withKept runs the kept plan's code, so the Search lane skips that notification too */
  const full = D.alertsPlan(s, true, undefined, [], {});
  const kept = D.alertsPlan(s, true, undefined, [], {}, { keep: [noteId] });
  const lane = full.map((st) => ({ ...st, id: `search/${st.id}`, needs: ['shared/dataset'] }));
  const plan = R.withKept({ lanes: [{ id: 'search', steps: lane }], steps: lane }, full.map((x) => x.id), kept);
  const byIds = R.withKept({ lanes: [{ id: 'search', steps: lane }], steps: lane }, full.map((x) => x.id), kept.map((x) => x.id));
  t('withKept with ids only: unchanged when no step goes (as before)', byIds.lanes[0].steps === lane);
  const runs = new Map(kept.map((st) => [`search/${st.id}`, st.run]));
  t('withKept: every Search step runs the kept plan', plan.lanes[0].steps.length === lane.length && plan.lanes[0].steps.every((st) => st.run === runs.get(st.id)));
  for (const st of plan.lanes[0].steps) await st.run();
  t('withKept: running the lane leaves the kept notification as it is', org.store.notes.get(noteId).conf.message === 'my own text');

  /* 6 · Overwrite (no keep): written again, same */
  await runPlan(s);
  t('overwrite: the notification is Pulse\'s again', row(drift(s, org), 'notification', noteId)?.status === 'same');

  /* 7 · a lookup edited in Cribl → edited, with the CSV as its field; KV changed since → upgrade */
  const csv0 = org.store.lookups.get('pulse_assets.csv');
  org.store.lookups.set('pulse_assets.csv', csv0 + 'b9,2,mine,,,,\n');
  rows = drift(s, org);
  const l = row(rows, 'lookup', 'pulse_assets.csv');
  t('edited lookup → edited', l?.status === 'edited');
  t('its field is the raw CSV', l?.fields.length === 1 && l.fields[0].name === 'csv' && l.fields[0].now.includes('b9,2,mine'));
  t('the review shows a line diff for the CSV', R.reviewModel({ pending: [], drift: rows, from: pkg.version, to: pkg.version }).edited.find((r) => r.id === 'pulse_assets.csv')?.diffs[0]?.name === 'csv');
  t('Keep mine on the lookup drops its step', R.keepStepId({ kind: 'lookup', id: 'pulse_assets.csv' }) === 'assets');
  org.store.lookups.set('pulse_assets.csv', csv0);
  const kv2 = { ...KV0, overrides: [...KV0.overrides, { input: 'in2', asset: 'a2', action: 'mute', max_gap_s: 0, note: 'y' }] };
  t('KV changed since the deploy → the overrides lookup reads upgrade', row(drift(s, org, kv2), 'lookup', 'pulse_overrides.csv')?.status === 'upgrade');

  /* 8 · deleted in Cribl → missing; a failed read → no rows of that kind (never "Deleted in Cribl") */
  org.store.notes.delete(noteId);
  org.store.lookups.delete('pulse_maintenance.csv');
  rows = drift(s, org);
  t('deleted notification → missing', row(rows, 'notification', noteId)?.status === 'missing');
  t('deleted lookup → missing', row(rows, 'lookup', 'pulse_maintenance.csv')?.status === 'missing');
  const m = manifestOf(org);
  const none = O.searchDrift(s, { saved: installedOf(org).saved, notifications: null, lookups: null }, m, desired(s, m));
  t('notifications / lookups not read → no rows of those kinds', !none.some((r) => r.kind !== 'saved') && none.some((r) => r.kind === 'saved'));
  const noTypes = O.searchDrift(s, installedOf(org), m, { notifications: null, lookups: null });
  t('targets not read → no notification rows', !noTypes.some((r) => r.kind !== 'saved'));

  /* 9 · a notification the settings no longer produce (disabled by the deploy) is not "missing" */
  const s2 = mk('standard', { routes: [] });
  const rows2 = O.searchDrift(s2, installedOf(org), { ...m, settings: s2 }, desired(s2, { ...m, settings: s2 }));
  t('a removed route\'s notification is not listed as missing', !rows2.some((r) => r.kind === 'notification' && r.id.includes('_route_r1')));

  /* 10 · the hook's reads: readExtra (GET only) + driftOf */
  org.store.notes.set(noteId, { ...before, conf: { ...before.conf, message: 'my own text' } });
  org.store.lookups.set('pulse_maintenance.csv', O.desiredLookups(sources()).find((o) => o.id === 'pulse_maintenance.csv').body);
  org.calls.length = 0;
  const extra = await H.readExtra();
  t('readExtra only reads', org.calls.length > 0 && org.calls.every((c) => c.method === 'GET'));
  t('readExtra reads the notifications, the targets, the lookups\' raw CSV and the KV',
    ['/notifications', '/notification-targets', '/content?raw=1', '/kvstore/overrides', '/kvstore/inventory', '/kvstore/maintenance'].every((p) => org.calls.some((c) => c.path.includes(p))));
  const hookRows = H.driftOf(s, installedOf(org).saved, manifestOf(org), extra);
  t('driftOf: the edited notification reads edited', row(hookRows, 'notification', noteId)?.status === 'edited');
  t('driftOf: the lookups are compared, all same', hookRows.filter((r) => r.kind === 'lookup').length === 4 && hookRows.filter((r) => r.kind === 'lookup').every((r) => r.status === 'same'));
  org.store.fail.add('/notifications');
  const extraFail = await H.readExtra();
  t('a failed notifications read → null, and no notification rows', extraFail.notifications === null
    && !H.driftOf(s, installedOf(org).saved, manifestOf(org), extraFail).some((r) => r.kind === 'notification'));
}

if (fail) { console.log(`${fail} failure(s)`); process.exit(1); }
console.log('drift kinds ok');
