// Spec 043 §4 / §6 (F9): the "What this deploy changes" Drawer model, Keep mine, the side-by-side line diff, the pack
// edits per group, and the deploy confirmation lines. Run: node scripts/test-review.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-review-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const src = (p) => readFileSync(join(root, p), 'utf8');
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}${JSON.stringify(a) === JSON.stringify(b) ? '' : ` (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`}`);

globalThis.window = { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '', location: { href: 'http://x/', origin: 'http://x' } };
const calls = [];
let exportStatus = 200;
globalThis.fetch = async (url, init = {}) => {
  const path = String(url).replace(/^.*\/api\/v1/, ''), method = (init.method ?? 'GET').toUpperCase();
  calls.push(`${method} ${path}`);
  if (/\/export\?mode=merge_safe$/.test(path)) return new Response('{}', { status: exportStatus });
  if (/\/export\?mode=/.test(path)) return new Response('nope', { status: 500 });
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
  const S = await load('src/lib/settings.ts', 'settings');
  const U = await load('src/components/useReview.ts', 'useReview');

  /* 1 · the four sections from fixture data; empty ones hidden */
  const demo = Rv.reviewModel(Rv.demoReviewInput('0.2.13', '1.3.0'));
  eq(demo.title, 'What this deploy changes', 'Drawer title');
  ok(demo.settings.length > 0, 'fixture: Your setting changes is filled');
  ok(demo.upgrade && demo.upgrade.rows.length > 0 && demo.upgrade.title === 'From the upgrade 0.2.11 → 0.2.13', `fixture: From the upgrade 0.2.11 → 0.2.13 (${demo.upgrade?.title})`);
  ok(demo.upgrade.rows.every((r) => ['upgrade', 'new', 'off', 'unknown'].includes(r.status)) && demo.upgrade.rows.some((r) => r.status === 'new' && r.why === 'New in 0.2.13'), 'upgrade rows: upgrade/new/off/unknown with their why');
  ok(demo.upgrade.packLines.includes('pack 1.2.0 → 1.3.0 on 04-2025'), `pack line per group (${demo.upgrade.packLines.join(' | ')})`);
  ok(demo.edited.length === 1 && demo.edited[0].id === 'pulse_alert_missing' && demo.edited[0].why === 'Edited in Cribl since Pulse wrote it', 'fixture: Edited in Cribl row');
  ok(demo.packEdits.length === 1 && demo.packEdits[0].group === '04-2025', 'fixture: Edited on worker groups row');
  eq(demo.unchanged, 1, 'same rows are counted, not listed');
  const empty = Rv.reviewModel({ pending: [], drift: [], from: '0.2.13', to: '0.2.13', packs: [{ group: 'g', pack: '1.4.0' }], packTo: '1.4.0', edits: [] });
  ok(empty.settings.length === 0 && empty.upgrade === null && empty.edited.length === 0 && empty.packEdits.length === 0 && Rv.reviewCount(empty) === 0, 'nothing waits: every section is empty (hidden)');
  const onlyEdit = Rv.reviewModel({ pending: null, drift: [{ kind: 'saved', id: 'pulse_state', status: 'edited+upgrade', fields: [] }], from: null, to: '0.2.13' });
  ok(onlyEdit.upgrade === null && onlyEdit.edited[0]?.why === 'Edited in Cribl, and changed by the upgrade', 'edited+upgrade goes to Edited in Cribl only');
  const drawer = noComments(src('src/components/ReviewDrawer.tsx'));
  for (const s of ['Your setting changes', 'Edited in Cribl', 'Edited on worker groups', "'Now (deployed)'", "'File · Setting'", "'Shipped'", "'On the group'", "'Where'", "'Why'", "'Field'"])
    ok(drawer.includes(s), `ReviewDrawer: ${s}`);
  ok(/settings\.length > 0 &&/.test(drawer) && /\{upgrade &&/.test(drawer) && /edited\.length > 0 &&/.test(drawer) && /packEdits\.length > 0 &&/.test(drawer), 'ReviewDrawer: each section renders only when filled');
  ok(/<ToggleButtonGroup/.test(drawer) && /OVERWRITE/.test(drawer) && /KEEP_MINE/.test(drawer) && Rv.OVERWRITE === 'Overwrite (backup kept)' && Rv.KEEP_MINE === 'Keep mine', 'Edited rows: ToggleButtonGroup Overwrite (backup kept) / Keep mine');

  /* 2 · Keep mine: exactly that object's step leaves the deployed plan; the row reads kept, not upgraded; nothing stored */
  const s = { ...S.DEFAULT_SETTINGS, searchLoad: 'standard' };
  const fp = F.fleetPlan([], s, { alerts: true, enabled: true, link: {} });
  const ids = (keep) => D.alertsPlan(s, true, undefined, [], {}, keep ? { keep } : {}).map((x) => x.id);
  const kept = Rv.withKept(fp, ids(), ids(['pulse_state']));
  const before = fp.steps.map((x) => x.id), after = kept.steps.map((x) => x.id);
  eq(before.filter((x) => !after.includes(x)), ['search/pulse_state'], 'Keep mine pulse_state drops exactly search/pulse_state');
  ok(kept.steps.every((x) => !(x.needs ?? []).includes('search/pulse_state')), 'no remaining step needs the dropped one');
  ok(kept.lanes.find((l) => l.id === 'search').steps.length === fp.lanes.find((l) => l.id === 'search').steps.length - 1, 'the Search lane loses one step');
  ok(Rv.withKept(fp, ids(), ids()) === fp, 'no Keep mine: the plan is unchanged');
  eq(Rv.keepStepId({ kind: 'saved', id: 'pulse_state' }), 'pulse_state', 'a saved search keeps its own step');
  const edit = Rv.reviewModel({ pending: [], drift: [{ kind: 'saved', id: 'pulse_state', status: 'edited', fields: [{ name: 'query', now: 'a', after: 'b' }] }], from: '0.2.12', to: '0.2.13' });
  eq(Rv.changeRows(edit, new Set(['pulse_state']), '0.2.13'), [{ where: 'Cribl Search', text: 'pulse_state: kept, not upgraded' }], 'Keep mine row reads kept, not upgraded');
  eq(Rv.changeRows(edit, new Set(), '0.2.13'), [{ where: 'Cribl Search', text: 'pulse_state: query changed (Pulse 0.2.13)' }], 'What changes: pulse_state: query changed (Pulse 0.2.13)');
  ok(/KEPT_TEXT/.test(drawer) && Rv.KEPT_TEXT === 'kept, not upgraded', 'the Drawer row reads kept, not upgraded');
  // R9: the real release notes give the alert searches' query change its why (the alertFeed ledger guard).
  const guardUp = Rv.reviewModel({ pending: [], drift: ['pulse_alert_missing', 'pulse_alert_source_down'].map((id) => ({ kind: 'saved', id, status: 'upgrade', fields: [{ name: 'query', now: 'a', after: 'b' }] })), from: '0.2.11', to: '0.2.12' });
  ok(guardUp.upgrade?.rows.length === 2 && guardUp.upgrade.rows.every((r) => /^Changed by Pulse 0\.2\.11 → 0\.2\.12: Reads only a ledger run from the last 5 minutes/.test(r.why)),
    `upgrade rows for the alert searches carry the release why (${guardUp.upgrade?.rows.map((r) => r.why).join(' | ')})`);
  for (const p of ['src/components/ReviewDrawer.tsx', 'src/components/useReview.ts', 'src/lib/review.ts']) {
    const t = noComments(src(p));
    ok(!/kvPut|kvGet|method:\s*'(PUT|POST|PATCH|DELETE)'|localStorage|sessionStorage|indexedDB|setInterval/.test(t), `${p}: Keep mine is not persisted, nothing is written`);
  }
  const setup = noComments(src('src/pages/Setup.tsx'));
  ok(/const searchKept = keepIds\.length \? alertsPlan\([^)]*\{ keep: keepIds \}\) : null;[^]*?withKept\(full, searchFull\.map/.test(setup), "Setup: the deployed plan comes from alertsPlan's keep option");
  ok(/<ReviewDrawer open=\{review\.open\} model=\{review\.model\} keep=\{review\.keep\} onKeep=\{review\.setKeep\}/.test(setup), 'Setup renders the Drawer with page-state Keep mine');

  /* 3 · the side-by-side line diff, Capra tokens only */
  const side = Rv.sideBySide([{ op: ' ', line: 'a' }, { op: '-', line: 'b' }, { op: '+', line: 'x' }, { op: '+', line: 'y' }, { op: ' ', line: 'c' }]);
  eq(side.map((r) => `${r.left ? r.left.op + r.left.line : '∅'}|${r.right ? r.right.op + r.right.line : '∅'}`), [' a| a', '-b|+x', '∅|+y', ' c| c'], 'sideBySide pairs a removed run with its added run');
  const q = demo.upgrade.rows.find((r) => r.id === 'pulse_state');
  ok(q.diffs.length === 1 && q.diffs[0].name === 'query' && q.diffs[0].rows.some((r) => r.left?.op === '-' && r.right?.op === '+'), 'an expanded query row carries a side-by-side diff');
  ok(/<LineDiff/.test(drawer) && /diff-add/.test(drawer) && /diff-del/.test(drawer) && /<Collapse/.test(drawer), 'rows expand (Collapse) to the field table and the line diff');
  const css = src('src/App.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const diffRules = [...css.matchAll(/\.diff[a-z-]*\s*\{[^}]*\}/g)].map((m) => m[0]);
  ok(diffRules.length >= 4 && diffRules.every((r) => !/#[0-9a-f]{3,8}\b|rgb|hsl|var\(/i.test(r)), 'diff CSS: no hard-coded colour, no raw CSS variable');
  ok(/\.diff-add\s*\{[^}]*token\('color\.background\.success\.subtle'\)[^}]*token\('color\.foreground\.success\.default'\)/.test(css)
    && /\.diff-del\s*\{[^}]*token\('color\.background\.danger\.subtle'\)[^}]*token\('color\.foreground\.danger\.default'\)/.test(css), 'added lines use success tokens, removed lines danger tokens');
  const theme = src('node_modules/@capra/theme/dist/styles.css');
  for (const v of ['color-background-success-subtle', 'color-foreground-success-default', 'color-background-danger-subtle', 'color-foreground-danger-default'])
    ok(theme.split(v).length - 1 >= 2, `${v}: defined for light and dark`);
  ok(!/style=\{/.test(drawer), 'ReviewDrawer: no inline styles');

  /* 4 · pack edits per group reach the Drawer (GET only, not in demo) */
  exportStatus = 200; calls.length = 0;
  eq(await D.groupPackEdits('g1'), [], 'groupPackEdits: merge_safe 200 → no edits');
  // R7: fail closed. An unreadable pack is not an unedited one (uploadPack would replace it).
  const rejects = async (p) => { try { await p; return false; } catch { return true; } };
  exportStatus = 409;
  ok(await rejects(D.groupPackEdits('g1')), 'groupPackEdits: a 409 whose exports fail to read → throws, not []');
  exportStatus = 403;
  ok(await rejects(D.groupPackEdits('g1')), 'groupPackEdits: merge_safe 403 (grant missing) → throws, not []');
  exportStatus = 500;
  ok(await rejects(D.groupPackEdits('g1')), 'groupPackEdits: merge_safe 500 → throws, not []');
  ok(calls.every((c) => c.startsWith('GET ')), `groupPackEdits sends GETs only (${calls.join(', ')})`);
  const pe = [{ group: 'g1', file: 'default/vars.yml', path: 'PULSE_SOURCE_LABEL.value', shipped: 'a', onGroup: 'b' }];
  const live = U.liveReviewInput(null, s, [{ id: 'g1', pack: '1.2.0' }], pe);
  ok(Rv.reviewModel(live).packEdits.length === 1 && Rv.reviewModel(live).upgrade?.packLines.some((l) => /1\.2\.0 → .* on g1/.test(l)), 'live input: pack edits and pack lines reach the model');
  const hook = noComments(src('src/components/useReview.ts'));
  ok(/groupPackEdits\(id\)\.catch\(/.test(hook), 'useReview: one unreadable group does not hide the other groups\' edits');
  ok(/groupPackEdits\(id\)/.test(hook) && /if \((!open \|\| )?demo/.test(hook) && /filter\(\(g\) => !!g\.pack\)/.test(hook), 'useReview reads groupPackEdits for the groups with the pack, on open, not in demo');
  ok(/demo \? demoReviewInput\(/.test(hook), 'demo: the Drawer shows the fixture');
  ok(/REVIEW_EVENT/.test(hook) && /openReview === true/.test(hook), 'opened by Review changes (event) and by the banner route state');

  /* 5 · the confirmation lines */
  eq(Rv.backupLine({ saved: 7, notifications: 12, lookups: 3 }),
    'Before writing, Pulse saves a backup of 7 saved searches, 12 notifications and 3 lookups (Setup → ⋯ → Backups).', 'backup line with counts');
  eq(Rv.commitLine([{ group: 'g1', commit: 'abc123' }]), "Stream keeps each group's commit history (commit before this deploy: abc123).", 'commit line with prevCommit');
  eq(Rv.commitLine([{ group: 'g1', commit: 'abc' }, { group: 'g2', commit: 'def' }]), "Stream keeps each group's commit history (commit before this deploy: g1 abc, g2 def).", 'commit line, two groups');
  const base = { search: true, counts: { saved: 7, notifications: 12, lookups: 3 }, groups: [], installed: 'standard', target: 'standard', open: 0 };
  eq(Rv.confirmNotes(base).length, 1, 'same load, no groups: only the backup line');
  ok(Rv.confirmNotes({ ...base, groups: [{ group: 'g1', commit: 'abc' }] }).some((l) => /commit before this deploy: abc/.test(l)), 'groups in the deploy: the commit line');
  ok(!Rv.confirmNotes({ ...base, search: false }).some((l) => /backup/.test(l)), 'no Search lane: no backup line');
  ok(Rv.confirmNotes({ ...base, installed: 'daily', target: 'standard' }).includes(Rv.RESUME_LINE) && Rv.confirmNotes({ ...base, installed: 'daily', target: 'hourly' }).includes(Rv.RESUME_LINE), 'Economy → Standard/Hourly: the resume line');
  ok(/When incident alerting resumes, assets missing now \(seen in the last 24 h\) are alerted once, and incidents still open from before Pulse ran once a day resolve or expire\./.test(Rv.RESUME_LINE), 'resume line text');
  ok(Rv.confirmNotes({ ...base, installed: 'daily', target: 'fast' }).includes(Rv.RESUME_LINE), 'once a day → every 15 minutes: the resume line');
  const inc = Rv.confirmNotes({ ...base, target: 'daily', open: 3 });
  ok(inc.some((l) => l.startsWith('3 open incidents are paused: no resolved notification is sent while Pulse runs once a day')), 'switch to once a day with 3 open: the open-incidents line');
  ok(!Rv.confirmNotes({ ...base, target: 'daily', open: 0 }).some((l) => /open incident/.test(l)), '0 open incidents: no line');
  ok(!Rv.confirmNotes({ ...base, installed: 'daily', target: 'daily', open: 3 }).some((l) => /open incident/.test(l)), 'already Economy: no open-incidents line');
  eq(Rv.openCount([{ n: 4 }]), 4, 'open count from the search'); eq(Rv.openCount([]), 0, 'no rows: 0');
  ok(/jobName in \("pulse_ledger_asset", "pulse_ledger_source"\)/.test(Rv.OPEN_INCIDENTS_QUERY) && /max\(computed_at\) by jobName/.test(Rv.OPEN_INCIDENTS_QUERY)
    && /event in \("opened", "open", "reminder"\)/.test(Rv.OPEN_INCIDENTS_QUERY), 'open incidents: the latest ledger runs, opened/open/reminder');
  eq(Rv.changeRows(Rv.reviewModel({ pending: [{ area: 'Refresh period', label: 'Refresh period', now: 'Every 5 minutes (experimental)', after: 'Every 15 minutes' }], drift: [], from: null, to: '0.2.13' }), new Set(), '0.2.13'),
    [{ where: 'Refresh period', text: 'Every 5 minutes (experimental) → Every 15 minutes' }], 'What changes: every 5 minutes → every 15 minutes');
  const demoIn = Rv.demoReviewInput('0.2.13', '1.3.0');
  eq([demoIn.loadLabel, demoIn.pending[0].now, demoIn.pending[0].after], ['Every 15 minutes', 'Every 5 minutes (experimental)', 'Every 15 minutes'], 'demo review: the standard → fast switch');
  const runner = noComments(src('src/components/FleetRunner.tsx'));
  ok(/notes\.map\(\(n\) => <Text/.test(runner) && runner.indexOf('notes.map') < runner.indexOf('<Alert appearance="warning"'), 'FleetRunner: the lines above the warning');
  ok(/onReviewAll && [^\n]*Review every change/.test(runner), 'FleetRunner: Review every change');
  ok(/notes=\{confirmLines\}/.test(setup) && /onReviewAll=\{\(\) => \{ setAsk\(false\); review\.show\(\); \}\}/.test(setup) && /changeRows\(/.test(setup), 'Setup passes the lines, the review cells and Review every change');
} catch (e) {
  fail++;
  console.log('✘ threw', e?.stack || e);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(fail ? `test-review: ${fail} failure(s)` : 'test-review: all passed');
process.exit(fail ? 1 : 0);
