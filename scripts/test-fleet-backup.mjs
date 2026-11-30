// Spec 043 §7 / AC3 on Setup's Deploy everything: no backup, no write. fleetPlan replaces every Search step's needs with
// ['shared/dataset']; Setup puts alertsPlan's own needs back (withSearchNeeds), so when search/backup fails (here a 403
// on lookups/<id>/content) runAll writes no saved search, notification or lookup. Section 6: spec 043 §6 / AC4, make
// before break in runAll too — a failed write of the new load skips every Disable of the old one.
// Run: node scripts/test-fleet-backup.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-fleet-backup-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };

globalThis.window = { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '', location: { href: 'http://x/', origin: 'http://x' } };
const calls = [];
let contentStatus = 403;
globalThis.fetch = async (url, init = {}) => {
  const path = String(url).replace(/^.*\/api\/v1/, ''), method = (init.method ?? 'GET').toUpperCase();
  calls.push(`${method} ${path}`);
  if (/\/system\/lookups\/[^/]+\/content/.test(path)) return new Response(contentStatus === 200 ? 'a,b\n' : 'forbidden', { status: contentStatus });
  if (/\/system\/lookups$/.test(path)) return new Response(JSON.stringify({ items: [{ id: 'pulse_overrides.csv' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  if (/\/kvstore\//.test(path) && method === 'GET') return new Response('', { status: 404 });
  return new Response(JSON.stringify({ items: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
};

try {
  const esbuild = await import('esbuild');
  const load = async (p, tag) => {
    const out = join(tmp, `${tag}.mjs`);
    await esbuild.build({ entryPoints: [join(root, p)], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], outfile: out, logLevel: 'silent',
      define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', 'process.env.NODE_ENV': '"production"', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
    return import(out);
  };
  const Rv = await load('src/lib/review.ts', 'review');
  const D = await load('src/lib/deploy.ts', 'deploy');
  const F = await load('src/lib/fleetPlan.ts', 'fleetPlan');
  const P = await load('src/lib/plan.ts', 'plan');
  const S = await load('src/lib/settings.ts', 'settings');

  const s = { ...S.DEFAULT_SETTINGS, searchLoad: 'standard' };
  const targets = [{ group: 'g1', mode: 'all', inputs: [], prev: null }];
  const search = D.alertsPlan(s, true, undefined, [], {});
  const raw = F.fleetPlan(targets, s, { alerts: true, enabled: true, link: {} });
  const plan = Rv.withSearchNeeds(raw, search);
  const lane = plan.lanes.find((l) => l.id === 'search');
  const others = lane.steps.filter((x) => x.id !== 'search/backup');

  /* 1 · the plan: what fleetPlan dropped, and what Setup puts back */
  ok(lane.steps[0]?.id === 'search/backup', 'the Search lane starts with search/backup');
  ok(raw.lanes.find((l) => l.id === 'search').steps.some((x) => !(x.needs ?? []).includes('search/backup') && x.id !== 'search/backup'),
    'fleetPlan alone: Search steps do not need search/backup (the finding)');
  ok(others.length > 0 && others.every((x) => x.needs?.includes('search/backup')), 'withSearchNeeds: every other Search step needs search/backup');
  ok(lane.steps.every((x) => x.needs?.includes('shared/dataset')), 'every Search step still needs shared/dataset');
  ok(!(lane.steps[0].needs ?? []).includes('search/backup'), 'search/backup does not need itself');
  for (const st of search) for (const n of st.needs ?? [])
    ok(lane.steps.find((x) => x.id === `search/${st.id}`)?.needs?.includes(`search/${n}`) === true, `search/${st.id} keeps its need search/${n}`);
  const otherLanes = (p) => JSON.stringify(p.lanes.filter((l) => l.id !== 'search').map((l) => l.steps.map((x) => [x.id, x.needs])));
  ok(otherLanes(plan) === otherLanes(raw), 'Storage and group lanes are unchanged');
  const noSearch = F.fleetPlan(targets, s, { alerts: false, enabled: true });
  ok(Rv.withSearchNeeds(noSearch, []) === noSearch, 'no Search lane: the plan is unchanged');
  const fallback = Rv.withSearchNeeds(raw);
  ok(fallback.lanes.find((l) => l.id === 'search').steps.filter((x) => x.id !== 'search/backup').every((x) => x.needs?.includes('search/backup')),
    'without alertsPlan given: every other Search step still needs search/backup');

  /* 2 · Keep mine on top: still no write without the backup */
  const keepIds = D.alertsPlan(s, true, undefined, [], {}, { keep: ['pulse_state'] }).map((x) => x.id);
  const kept = Rv.withKept(plan, search.map((x) => x.id), keepIds);
  const keptLane = kept.lanes.find((l) => l.id === 'search');
  ok(!keptLane.steps.some((x) => x.id === 'search/pulse_state') && keptLane.steps.filter((x) => x.id !== 'search/backup').every((x) => x.needs?.includes('search/backup')),
    'Keep mine: the kept step is gone, every other Search step still needs search/backup');

  /* 3 · runAll (Deploy everything): search/backup fails on a 403 → no Search write runs */
  const ran = [];
  const runnable = (p) => p.steps.map((x) => (x.id === 'search/backup' ? x : { ...x, run: async () => { ran.push(x.id); return 'ok'; } }));
  const steps = runnable(plan);
  const r = await P.runAll(steps, {}, () => {});
  ok(r.state['search/backup']?.s === 'failed', `search/backup fails on a 403 from lookups/<id>/content (${r.state['search/backup']?.msg ?? r.state['search/backup']?.s})`);
  ok(calls.some((c) => /^GET .*\/system\/lookups\/pulse_overrides\.csv\/content/.test(c)), 'the backup read the lookup content');
  ok(!ran.some((id) => id.startsWith('search/')), `no Search step ran after the failed backup (ran: ${ran.filter((id) => id.startsWith('search/')).join(', ') || 'none'})`);
  ok(others.every((x) => r.state[x.id]?.s === 'skipped' && /^skipped: needs/.test(r.state[x.id].msg ?? '')), 'every other Search step is skipped: needs …');
  ok(ran.includes('shared/dataset') && ran.some((id) => id.startsWith('g1/')), 'Storage and the group lane still run');
  ok(!calls.some((c) => /^(PUT|POST|PATCH|DELETE) .*\/(search\/saved|notifications|system\/lookups)/.test(c)), 'no write request reached saved searches, notifications or lookups');

  /* 4 · Retry the Search lane once the backup works: the backup first, then the writes */
  contentStatus = 200;
  const rt = await P.retryLane(steps, r.state, 'search', () => {});
  ok(rt.state['search/backup']?.s === 'done', `Retry: search/backup done (${rt.state['search/backup']?.msg})`);
  ok(others.every((x) => rt.state[x.id]?.s === 'done' || rt.state[x.id]?.optional === true), 'Retry: the other Search steps run after it');

  /* 5 · Setup builds its plan through withSearchNeeds */
  const setup = noComments(readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8'));
  ok(/const searchFull = alertsPlan\(settings, schedulesOn, undefined, \[\], planLink\);[^]*?const full = withSearchNeeds\(fleetPlan\(inp\.targets, settings,[^]*?\), inp\.alerts \? searchFull : \[\]\);/.test(setup),
    'Setup: the plan = withSearchNeeds(fleetPlan(…), alertsPlan(…)) per scope (spec 068)');

  /* 6 · Spec 043 §6 / AC4, make before break in runAll too (review finding R2): runAll carries on after a failed step,
     so each "Disable … if installed" step of the old load needs every write of the target load. A failed write
     (Standard → Economy: pulse_roll_call) leaves both loads on, never none. Here the Search lane runs for real. */
  const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
  let saved = [];
  let failWrite = null; // the saved search id whose write fails
  const writes = [];
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace(/^.*\/api\/v1/, ''), method = (init.method ?? 'GET').toUpperCase();
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    if (/\/system\/lookups\/[^/]+\/content/.test(path)) return new Response('a,b\n', { status: 200 });
    if (/\/system\/lookups$/.test(path)) return json({ items: [{ id: 'pulse_overrides.csv' }] });
    if (/\/kvstore\//.test(path) && method === 'GET') return new Response('', { status: 404 });
    const m = path.match(/\/search\/saved(?:\/([^/?]+))?$/);
    if (m) {
      if (method === 'GET') return json({ items: saved });
      const id = m[1] ?? body?.id;
      if (id === failWrite) return json({ message: 'boom' }, 500);
      writes.push({ id, method, enabled: body?.schedule?.enabled });
      const i = saved.findIndex((x) => x.id === id);
      if (i >= 0) saved[i] = { ...saved[i], ...body }; else saved.push(body);
      return json({ items: [body] });
    }
    return json({ items: [] });
  };
  const isLoadOff = (st) => / if installed \(schedule off, never deleted\)$/.test(st.title);
  const isWrite = (st) => !/^Disable /.test(st.title) && (st.title.startsWith('Saved search ') || st.title.startsWith('Route '));
  const build = (searchLoad) => {
    const s2 = { ...S.DEFAULT_SETTINGS, searchLoad };
    const sp = D.alertsPlan(s2, true, undefined, [], {});
    return { sp, plan: Rv.withSearchNeeds(F.fleetPlan(targets, s2, { alerts: true, enabled: true, link: {} }), sp) };
  };
  // Storage and group steps are stubbed; the Search lane runs its real steps against the fake.
  const realSearch = (p) => p.steps.map((x) => (x.id.startsWith('search/') ? x : { ...x, run: async () => 'ok' }));

  for (const searchLoad of ['standard', 'daily']) {
    const { sp, plan: p2 } = build(searchLoad);
    const offs = sp.filter(isLoadOff), ws = sp.filter(isWrite);
    ok(offs.length > 0 && ws.length > 0, `${searchLoad}: load Disable steps (${offs.map((x) => x.id).join(', ')}) and writes (${ws.map((x) => x.id).join(', ')})`);
    ok(offs.every((o) => ws.every((w) => o.needs?.includes(w.id))), `${searchLoad}: alertsPlan — each Disable step needs every write of the target load`);
    const l2 = p2.lanes.find((l) => l.id === 'search');
    ok(offs.every((o) => ws.every((w) => l2.steps.find((x) => x.id === `search/${o.id}`)?.needs?.includes(`search/${w.id}`))),
      `${searchLoad}: fleet plan — each search/Disable step needs every search/<write>`);
    const idx = (id) => sp.findIndex((x) => x.id === id);
    ok(offs.every((o) => ws.every((w) => idx(w.id) < idx(o.id))), `${searchLoad}: every write still comes before the first Disable (PlanRunner order)`);
  }

  {
    // Standard → Economy: the 5-minute searches are on; writing pulse_roll_call fails.
    const { plan: p2 } = build('daily');
    const on = D.alertsPlan({ ...S.DEFAULT_SETTINGS, searchLoad: 'standard' }, true, undefined, [], {})
      .filter((x) => x.title.startsWith('Saved search ')).map((x) => x.id);
    saved = on.map((id) => ({ id, name: id, query: 'x', schedule: { enabled: true, cronSchedule: '*/5 * * * *' } }));
    failWrite = 'pulse_roll_call';
    const r2 = await P.runAll(realSearch(p2), {}, () => {});
    ok(r2.state['search/backup']?.s === 'done', `Standard → Economy: the backup is done (${r2.state['search/backup']?.msg})`);
    ok(r2.state['search/pulse_roll_call']?.s === 'failed', `Standard → Economy: writing pulse_roll_call fails (${r2.state['search/pulse_roll_call']?.msg})`);
    const offs = p2.lanes.find((l) => l.id === 'search').steps.filter(isLoadOff);
    ok(offs.length > 0 && offs.every((x) => r2.state[x.id]?.s === 'skipped' && /needs “Saved search pulse_roll_call”/.test(r2.state[x.id].msg ?? '')),
      `every Disable step is skipped: needs “Saved search pulse_roll_call” (${offs.map((x) => `${x.id}=${r2.state[x.id]?.s}`).join(', ')})`);
    ok(!writes.some((w) => w.enabled === false), `no saved search was switched off (${writes.filter((w) => w.enabled === false).map((w) => w.id).join(', ') || 'none'})`);
    ok(on.length > 0 && on.every((id) => saved.find((x) => x.id === id)?.schedule?.enabled === true), 'the Standard searches are still on: a schedule keeps running');

    // Retry the Search lane once the write works: the write, then the Disables.
    failWrite = null;
    const rt2 = await P.retryLane(realSearch(p2), r2.state, 'search', () => {});
    ok(rt2.state['search/pulse_roll_call']?.s === 'done', 'Retry: pulse_roll_call written');
    ok(offs.every((x) => rt2.state[x.id]?.s === 'done'), `Retry: the Disable steps run after it (${offs.map((x) => `${x.id}=${rt2.state[x.id]?.s}`).join(', ')})`);
    ok(saved.find((x) => x.id === 'pulse_roll_call')?.schedule?.enabled !== false && on.some((id) => saved.find((x) => x.id === id)?.schedule?.enabled === false),
      'Retry: Economy on, the 5-minute searches off');
  }

  {
    // Economy → Standard: pulse_roll_call is on; writing pulse_state fails.
    const { plan: p2 } = build('standard');
    saved = [{ id: 'pulse_roll_call', name: 'pulse_roll_call', query: 'x', schedule: { enabled: true, cronSchedule: '0 8 * * *' } }];
    failWrite = 'pulse_state'; writes.length = 0;
    const r2 = await P.runAll(realSearch(p2), {}, () => {});
    ok(r2.state['search/pulse_state']?.s === 'failed', 'Economy → Standard: writing pulse_state fails');
    ok(r2.state['search/pulse_roll_call']?.s === 'skipped', `Disable pulse_roll_call is skipped (${r2.state['search/pulse_roll_call']?.msg})`);
    ok(saved.find((x) => x.id === 'pulse_roll_call')?.schedule?.enabled === true, 'pulse_roll_call is still on');
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

if (fail) { console.log(`\n${fail} failed`); process.exit(1); }
console.log('\nall passed');
