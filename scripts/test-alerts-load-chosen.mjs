// Choosing a load in Settings → Alerts counts as chosen (spec 044 D7, review R7). Run: node scripts/test-alerts-load-chosen.mjs
// Before the fix, Alerts' upd({ searchLoad }) left searchLoadChosenAt unset: Setup said "not chosen yet" and the
// first-deploy page preselected RECOMMENDED_LOAD, so Next replaced the user's pick with hourly.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-alc-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
build('src/lib/settings.ts', 's.mjs');
build('src/lib/beforeDeploy.ts', 'b.mjs');
const S = await import(join(tmp, 's.mjs'));
const B = await import(join(tmp, 'b.mjs'));
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const at = '2026-11-26T10:00:00.000Z';
const base = S.normalizeSettings({});
t('fresh settings: not chosen', S.isLoadChosen(base, null) === false && B.firstConfirmPage(S.isLoadChosen(base, null)) === 'load');

for (const load of ['fast', 'hourly', 'daily']) {
  const next = S.withLoadChoice(base, { searchLoad: load }, at);
  // What saveSettings writes and the next read returns.
  const reread = S.normalizeSettings(JSON.parse(JSON.stringify(next)));
  t(`${load}: keeps the pick and stamps searchLoadChosenAt`, next.searchLoad === load && next.searchLoadChosenAt === at && reread.searchLoad === load && reread.searchLoadChosenAt === at);
  const chosen = S.isLoadChosen(reread, null);
  t(`${load}: Setup sees it chosen, first deploy opens on the plan page`, chosen === true && B.firstConfirmPage(chosen) === 'plan');
  t(`${load}: summary has no "not chosen yet"`, !/not chosen yet/.test(B.summaryTail(reread.searchLoad, chosen, [])));
}

const other = S.withLoadChoice(base, { notify: { ...base.notify, email: 'a@b.c' } }, at);
t('a patch without searchLoad does not mark the load chosen', other.searchLoadChosenAt === undefined && other.notify.email === 'a@b.c');
const kept = S.withLoadChoice({ ...base, searchLoad: 'fast', searchLoadChosenAt: at }, { rollCall: { ...base.rollCall, hour: 9 } }, '2026-12-01T00:00:00.000Z');
t('an earlier choice survives other edits', kept.searchLoadChosenAt === at && kept.rollCall.hour === 9);
t('default stamp is an ISO time', S.normalizeChosenAt(S.withLoadChoice(base, { searchLoad: 'fast' }).searchLoadChosenAt) !== undefined);

const alerts = readFileSync(join(root, 'src/pages/Alerts.tsx'), 'utf8');
t('Alerts upd goes through withLoadChoice', /const upd = \(patch[^\n]*withLoadChoice\(settings, patch\)/.test(alerts));
t('Alerts has no other settings write that could skip the stamp', (alerts.match(/setSettings\(/g) ?? []).length === 1);
t('the load picker and the Switch button both use upd', /upd\(\{ searchLoad: normalizeLoad\(e\.target\.value\) \}\)/.test(alerts) && /upd\(\{ searchLoad: 'fast' \}\)/.test(alerts));
process.exit(fail ? 1 : 0);
