// Spec 043 §1/§5 (F5): the version line and its variants, the mixed-load alert, the outdated count from classify,
// the upgrade banner and the readsOld notice. Read-only: no writes on load, render or timers.
// Run: node scripts/test-deploy-status.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-deploy-status-'));
let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}${JSON.stringify(a) === JSON.stringify(b) ? '' : ` (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`}`);
const src = (p) => readFileSync(join(root, p), 'utf8');
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

globalThis.window = { CRIBL_BASE_PATH: '', CRIBL_API_URL: 'http://x/api/v1' };
window.parent = window;

try {
  const entry = join(tmp, 'entry.ts');
  const mod = (n, p) => `export * as ${n} from ${JSON.stringify(join(root, p))};`;
  writeFileSync(entry, [mod('DS', 'src/lib/deployStatus.ts'), mod('R', 'src/lib/releases.ts'), mod('O', 'src/lib/outdated.ts'), mod('D', 'src/lib/deploy.ts'),
    mod('Dr', 'src/lib/drift.ts'), mod('S', 'src/lib/settings.ts'), mod('F', 'src/lib/setupFleet.ts'), mod('C', 'src/lib/cadence.ts')].join('\n'));
  const out = join(tmp, 'bundle.mjs');
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--format=esm', '--platform=neutral', '--define:import.meta.env.DEV=false',
    `--outfile=${out}`, '--log-level=error'], { stdio: 'pipe' });
  const { DS, R, O, D, Dr, S, F, C } = await import(out);

  /* 1 · the version line and its variants */
  const g = (...v) => v.map((pack) => ({ pack }));
  eq(DS.packPart(g('1.3.0', '1.3.0', '1.3.0', '1.3.0', '1.2.0')), 'pack 1.3.0 on 4 of 5 groups (1 on 1.2.0)', 'mixed pack versions: (1 on 1.2.0)');
  eq(DS.packPart(g('1.3.0', null)), 'pack 1.3.0 on 1 of 2 groups', 'a group without the pack counts in <m> only');
  eq(DS.packPart([]), 'pack not deployed', 'no pack anywhere: pack not deployed');
  const man = { app: '0.2.13', at: '2026-11-24T10:00:00.000Z', load: 'standard' };
  eq(DS.versionLine({ app: '0.2.13', groups: g('1.3.0', '1.3.0'), manifest: man, installed: 'standard', anyInstalled: true, waiting: 0 }),
    'Running Pulse 0.2.13 · deployed: pack 1.3.0 on 2 of 2 groups · Search: Every 5 minutes (experimental), by Pulse 0.2.13 on 2026-11-24', 'full version line');
  eq(DS.versionLine({ app: '0.2.13', groups: g('1.3.0'), manifest: null, installed: 'daily', anyInstalled: true, waiting: 0 }),
    'Running Pulse 0.2.13 · deployed: pack 1.3.0 on 1 of 1 group · Search: Economy · once a day, by an earlier Pulse', 'no record but Pulse searches: by an earlier Pulse');
  eq(DS.versionLine({ app: '0.2.13', groups: [], manifest: null, installed: null, anyInstalled: false, waiting: 0 }),
    'Running Pulse 0.2.13 · deployed: pack not deployed · Search: not deployed', 'nothing in Search: Search: not deployed');
  const waiting = DS.versionLine({ app: '0.2.13', groups: g('1.3.0'), manifest: man, installed: 'standard', anyInstalled: true, waiting: 3 });
  ok(waiting.endsWith(' · 3 changes waiting'), `k changes waiting (${waiting})`);
  eq(DS.waitingCount([{}, {}], [{ status: 'same' }, { status: 'upgrade' }, { status: 'unknown' }, { status: 'missing' }]), 4, 'waiting = pending settings + upgrade/missing drift rows');
  eq(DS.waitingCount(null, null), 0, 'no record: nothing counted as waiting');
  eq(DS.deployedLine('Pulse 0.2.13', '2026-11-24T10:00:00Z'), 'deployed by Pulse 0.2.13 · 2026-11-24', 'Search card line 2: deployed by <app> · <date>');
  let fired = '';
  window.dispatchEvent = (e) => { fired = e.type; return true; };
  DS.openReview();
  eq(fired, DS.REVIEW_EVENT, 'Review changes emits the open-review event');
  const vl = noComments(src('src/components/DeployStatus.tsx'));
  ok(/<Button variant="secondary"[^>]*onClick=\{onReview\}>Review changes<\/Button>/.test(vl) && /status\.waiting > 0/.test(vl), 'VersionLine: a secondary Review changes Button when changes wait');

  /* 2 · General settings and Setup show the version line */
  const settingsTsx = noComments(src('src/pages/Settings.tsx'));
  const general = settingsTsx.slice(settingsTsx.indexOf('function General'));
  ok(/<VersionLine status=\{deployStatus\}/.test(general) && /useDeployStatus\(/.test(general), 'General settings renders the version line');
  const setup = noComments(src('src/pages/Setup.tsx'));
  ok(/<VersionLine status=\{deployStatus\} onReview=\{openReview\}/.test(setup), 'Setup renders the version line under the title');

  /* 3 · two loads running: only for installedLoad 'mixed' */
  const st = (id, enabled, cron = '') => ({ id, enabled, exists: true, cron });
  const std = C.cadenceOf('standard').crons.pulse_state, hr = C.cadenceOf('hourly').crons.pulse_state;
  eq(C.installedLoad([st('pulse_roll_call', true), st('pulse_state', true, std)]), 'mixed', 'roll call + pulse_state enabled: mixed');
  eq(DS.mixedLoads([st('pulse_roll_call', true), st('pulse_state', true, std)]), ['Economy · once a day', 'Every 5 minutes (experimental)'], 'mixed loads: once a day and every 5 minutes');
  eq(DS.mixedLoads([st('pulse_roll_call', true), st('pulse_state', true, hr)]), ['Economy · once a day', 'Every hour'], 'mixed loads: once a day and every hour');
  eq(DS.mixedLoads([st('pulse_roll_call', true), st('pulse_state', true, C.cadenceOf('fast').crons.pulse_state)]), ['Economy · once a day', 'Every 15 minutes'], 'mixed loads: once a day and every 15 minutes');
  ok(/mixed: load === 'mixed' \? mixedLoads\(status\) : null/.test(src('src/components/useDeployStatus.ts')), 'the hook sets mixed only for installedLoad mixed');
  ok(/\{deployStatus\?\.mixed && <div[^]*?<Alert appearance="danger"[^]*?Two search loads are running \(\$\{deployStatus\.mixed\[0\]\} and \$\{deployStatus\.mixed\[1\]\}\): Search runs both\. Deploy to finish the switch\./.test(setup),
    'Setup: the danger Alert, only when mixed');

  /* 4 · outdated = classify's upgrade + edited + missing */
  const s = { ...S.DEFAULT_SETTINGS, searchLoad: 'standard' };
  const stub = { settings: s, rollupMode: s.rollup === 'off' ? 'raw' : 'rollup', objects: [] };
  const desired = O.desiredSaved(s, stub);
  const on = desired.filter((d) => !d.off);
  ok(on.length >= 3, `desired saved searches (${on.length})`);
  const manifest = { ...stub, app: '0.2.12', at: '2026-11-24T00:00:00Z', load: 'standard', objects: on.map((d) => ({ kind: 'saved', id: d.id, hash: Dr.hashOf('saved', d.body) })) };
  const installed = on.map((d) => ({ ...d.body, status: { lastRun: 1 } }));
  // A search of the other load installed and enabled: the old `extra && exists` counted it; classify does not.
  const rc = { id: 'pulse_roll_call', query: 'x', schedule: { enabled: false, cronSchedule: '0 6 * * *' } };
  eq(O.outdatedCount(O.savedDrift(s, [...installed, rc], manifest)), 0, 'everything as deployed: 0 outdated');
  ok(D.savedStatusOf(s, [...installed, rc]).filter((x) => x.extra && x.exists).length >= 1, '(the old extra && exists count would have said 1)');
  const [a, b, c] = on;
  const oldA = { ...a.body, query: `${a.body.query}\n| where old == 1` };
  const up = [...installed.filter((x) => x.id !== a.id), oldA];
  const upMan = { ...manifest, objects: manifest.objects.map((o) => (o.id === a.id ? { ...o, hash: Dr.hashOf('saved', oldA) } : o)) };
  eq(O.savedDrift(s, up, upMan).find((r) => r.id === a.id).status, 'upgrade', `${a.id}: upgrade`);
  eq(O.outdatedCount(O.savedDrift(s, up, upMan)), 1, 'one upgrade row: 1 outdated');
  const edited = [...up.filter((x) => x.id !== b.id), { ...b.body, query: `${b.body.query} | take 5` }];
  eq(O.outdatedCount(O.savedDrift(s, edited, upMan)), 2, 'upgrade + edited in Cribl: 2 outdated');
  const missing = edited.filter((x) => x.id !== c.id);
  eq(O.savedDrift(s, missing, upMan).find((r) => r.id === c.id).status, 'missing', `${c.id} deleted in Cribl: missing`);
  eq(O.outdatedCount(O.savedDrift(s, missing, upMan)), 3, 'upgrade + edited + missing: 3 outdated');
  eq(O.outdatedCount(O.savedDrift(s, missing, null)), 0, 'no record: unknown rows are not counted');
  for (const p of ['src/lib/setupFleet.ts', 'src/pages/Alerts.tsx']) {
    const t = noComments(src(p));
    ok(/outdatedCount\(savedDrift\(/.test(t) && !/\.extra && [a-z]+\.exists\)\.length/.test(t), `${p}: outdated from classify, not extra && exists`);
  }
  // loadFleet's Search status (live) reads deployments/search and counts through classify.
  globalThis.fetch = async (u) => {
    const url = String(u);
    if (url.includes('/search/saved')) return new Response(JSON.stringify({ items: missing }), { status: 200 });
    if (/kvstore\/deployments\/search\b/.test(url)) return new Response(JSON.stringify(upMan), { status: 200 });
    if (url.includes('kvstore')) return new Response('{"message":"not found"}', { status: 404 });
    return new Response(JSON.stringify({ items: [] }), { status: 200 });
  };
  const fl = await F.loadFleet({ groups: false });
  eq(fl.search.outdated, 3, 'loadFleet: the Search card outdated tag counts upgrade + edited + missing');
  eq([fl.search.deployedBy, fl.search.deployedAt], ['Pulse 0.2.12', '2026-11-24T00:00:00Z'], 'loadFleet: deployed by <app> and <date> for line 2');
  ok(/deployedLine\(info\.deployedBy, info\.deployedAt\)/.test(src('src/components/SetupAlerts.tsx')), 'Search card line 2 shows deployed by <app> · <date>');

  /* 5 · the upgrade banner and the readsOld notice */
  const ch = (where, id, action) => ({ where, id, what: `${where} ${id}`, action });
  // R9: the real release notes: the 0.2.12 alertFeed guard changes two saved searches, so an upgrade from 0.2.11 says so.
  eq(DS.upgradeBanner('0.2.12', '0.2.11', '1.3.0', '1.3.0')?.text,
    'Pulse was upgraded to 0.2.12 (deployed: 0.2.11). This upgrade changes 2 saved searches and 0 lookups. Nothing changes in Cribl until you deploy.',
    'banner from the real RELEASES: 0.2.11 → 0.2.12 changes pulse_alert_missing and pulse_alert_source_down');
  // The fake releases sit above the newest real one; measure the range from it, so later real releases stay out of it.
  const top = R.RELEASES[0].version;
  R.RELEASES.unshift(
    { version: '8.0.0', date: '2026-12-01', summary: 'docs', changes: [ch('settings', undefined, 'none')], readsOld: true },
    { version: '9.0.0', date: '2026-12-02', summary: 'search', changes: [ch('search', 'pulse_state', 'deploy-search'), ch('search', 'pulse_digest', 'deploy-search'),
      ch('lookup', 'pulse_assets.csv', 'deploy-search'), ch('pack', undefined, 'deploy-groups'), ch('settings', undefined, 'none')], readsOld: true },
    { version: '10.0.0', date: '2026-12-03', summary: 'columns', changes: [ch('search', 'pulse_state', 'deploy-search')], readsOld: false });
  R.RELEASES.sort((x, y) => R.compareVersions(y.version, x.version));
  eq(DS.upgradeBanner('9.0.0', top, '1.2.0', '1.3.0')?.text,
    `Pulse was upgraded to 9.0.0 (deployed: ${top}). This upgrade changes 2 saved searches, 1 lookup and the pack (1.2.0 → 1.3.0). Nothing changes in Cribl until you deploy.`,
    'banner: a newer APP_VERSION with search, lookup and pack changes');
  eq(DS.upgradeBanner('8.0.0', top, '1.3.0', '1.3.0'), null, "no banner when the releases in range only have action 'none'");
  eq(DS.upgradeBanner('0.2.12', '0.2.12', '1.3.0', '1.3.0'), null, 'no banner when APP_VERSION is not newer');
  eq(DS.upgradeBanner('9.0.0', null, '1.3.0', '1.3.0'), null, 'no banner without a deployed version');
  eq(DS.deployedFrom(['0.2.13', undefined, 'x', '0.2.11']), '0.2.11', 'deployed from: the lowest recorded app version');
  // 2026-11-29: groups recorded 0.2.12, Search 0.2.16, nothing waits, pack current → no banner (it promised 8 searches).
  eq(DS.upgradeBanner('0.2.17', '0.2.12', '1.3.0', '1.3.0', { searchFrom: '0.2.16', searchClean: true }), null,
    'no banner when the Search record is recent, the drift is clean and the pack is current');
  eq(DS.upgradeBanner('0.2.17', '0.2.12', '1.3.0', '1.3.0', { searchFrom: '0.2.16' }), null,
    'no banner when no search change ships after the Search record version');
  ok(/changes 8 saved searches/.test(DS.upgradeBanner('0.2.17', '0.2.12', '1.3.0', '1.3.0', { searchFrom: '0.2.12' })?.text ?? '') ,
    'a Search record from 0.2.12 still counts the 0.2.13–0.2.14 search changes');
  ok(DS.readsNewColumns('9.0.0', '10.0.0') && !DS.readsNewColumns('0.2.12', '9.0.0') && !DS.readsNewColumns(null, '10.0.0'), 'readsOld:false in range → Deploy needed');
  const overview = noComments(src('src/pages/Overview.tsx'));
  ok(/<UpgradeBanner status=\{deployStatus\}/.test(overview) && /\{upgradeBanner\}/.test(overview), 'Overview shows the upgrade banner');
  ok(/<UpgradeBanner status=\{deployStatus\}/.test(setup), 'Setup shows the upgrade banner');
  const notice = overview.slice(overview.indexOf('if (deployStatus?.readsNew)'));
  ok(/Deploy needed: this version reads new columns/.test(notice) && notice.indexOf('return (') < notice.indexOf('Needs attention') && notice.indexOf('Deploy needed') < notice.indexOf('Needs attention'),
    'Overview: the readsOld notice returns before the cards (replaces them)');

  /* 6 · read-only, tokens only */
  for (const p of ['src/components/DeployStatus.tsx', 'src/components/useDeployStatus.ts', 'src/lib/deployStatus.ts', 'src/lib/outdated.ts']) {
    const t = noComments(src(p));
    ok(!/kvPut|method:\s*'(PUT|POST|PATCH|DELETE)'|setInterval|setTimeout|localStorage|sessionStorage/.test(t), `${p}: no writes, no timers, no browser storage`);
    ok(!/#[0-9a-fA-F]{3,6}\b|style=\{/.test(t), `${p}: no hard-coded colors or inline styles`);
  }
} catch (e) {
  fail++;
  console.log('✘ threw', e?.stack || e);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log(fail ? `test-deploy-status: ${fail} failure(s)` : 'test-deploy-status: all passed');
process.exit(fail ? 1 : 0);
