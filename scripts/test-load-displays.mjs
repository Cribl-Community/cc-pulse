// Spec 046 F5: outside Settings → Alerts, every load name comes from LOAD_LABEL and every load-derived freshness from
// cadenceOf. Setup's load line, the pending standard → fast switch, the Overview's snapshot line, the deploy review,
// and no old load names ('Standard', 'Hourly', 'Economy') in any user-visible text. Run: node scripts/test-load-displays.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-ld-'));
const bundle = async (rel) => {
  const out = join(tmp, rel.replace(/[/.]/g, '_') + '.mjs');
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, rel), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${out}`, '--log-level=error'], { stdio: 'pipe' });
  return import(out);
};
const C = await bundle('src/lib/cadence.ts');
const L = await bundle('src/lib/loadLabels.ts');
const SD = await bundle('src/lib/settingsDiff.ts');
const DS = await bundle('src/lib/deployStatus.ts');
const Rv = await bundle('src/lib/review.ts');

let fail = 0;
const ok = (c, msg) => { if (c !== true) { fail++; console.log(`FAIL ${msg}`); } else console.log(`ok ${msg}`); };
const src = (rel) => readFileSync(join(root, rel), 'utf8');

/* 1 · Setup's Search load line */
const setupAlerts = src('src/components/SetupAlerts.tsx');
ok(/Refresh period: \$\{searchLoadLabel\(settings\.searchLoad\)\}/.test(setupAlerts) && /LOAD_ITEMS/.test(setupAlerts), 'Setup: the Refresh period line reads LOAD_ITEMS');
ok(L.LOAD_ITEMS.find((i) => i.id === 'fast')?.label === 'Every 15 minutes', 'Setup: a fast install shows "Every 15 minutes"');
ok(L.LOAD_ITEMS.every((i) => i.label === C.LOAD_LABEL[i.id]) && L.LOAD_ITEMS.length === C.LOADS.length, 'LOAD_ITEMS is LOAD_LABEL, every load');
ok(L.loadLabel('standard') === 'Every 5 minutes (experimental)' && L.loadLabel('nonsense') === C.LOAD_LABEL[C.normalizeLoad('nonsense')], 'loadLabel: standard and unknown values');

/* 2 · the pending standard → fast switch on Setup (pendingChanges → review → What changes) */
const base = { searchLoad: 'standard', dataset: 'pulse_metrics', notify: { targets: [], email: '', routes: [] } };
const rows = SD.pendingChanges({ settings: base, objects: [] }, { ...base, searchLoad: 'fast' });
const loadRow = rows?.find((r) => r.area === 'Refresh period');
ok(loadRow?.now === 'Every 5 minutes (experimental)' && loadRow?.after === 'Every 15 minutes', `pending: standard → fast labels (${JSON.stringify(loadRow)})`);
const cells = Rv.changeRows(Rv.reviewModel({ pending: [loadRow], drift: [], from: null, to: '0.2.13' }), new Set(), '0.2.13');
ok(cells.some((c) => c.where === 'Refresh period' && c.text === 'Every 5 minutes (experimental) → Every 15 minutes'), 'Setup review: "Every 5 minutes (experimental) → Every 15 minutes"');
ok(SD.pendingPhrase(loadRow) === 'Refresh period Every 5 minutes (experimental) → Every 15 minutes', 'pending phrase for standard → fast');
const demo = Rv.demoReviewInput('0.2.13', '1.4.0');
ok(demo.pending[0].now === C.LOAD_LABEL.standard && demo.pending[0].after === C.LOAD_LABEL.fast && demo.loadLabel === C.LOAD_LABEL.fast, 'demo review: the standard → fast switch');

/* 3 · the version line and the two-loads alert */
ok(DS.searchPart({ manifest: { app: '0.2.13', load: 'fast' }, installed: 'fast', anyInstalled: true }) === 'Search: Every 15 minutes, by Pulse 0.2.13', 'version line: fast');
ok(DS.searchPart({ manifest: null, installed: 'standard', anyInstalled: true }) === 'Search: Every 5 minutes (experimental), by an earlier Pulse', 'version line: standard, no record');
const st = (id, cron) => ({ id, enabled: true, exists: true, cron });
ok(JSON.stringify(DS.mixedLoads([st('pulse_roll_call', '0 6 * * *'), st('pulse_state', C.cadenceOf('fast').crons.pulse_state)])) === JSON.stringify(['Once a day', 'Every 15 minutes']), 'two loads: once a day and every 15 minutes');

/* 4 · freshness from the cadence */
const fast = C.cadenceOf('fast');
ok(L.snapshotEvery('fast') === `every ${fast.everyS / 60} min` && L.snapshotEvery('fast') === 'every 15 min', 'snapshotEvery(fast) from everyS');
ok(L.snapshotAtMost('fast') === `at most ${fast.snapshotMaxAgeS / 60} min old` && L.snapshotAtMost('fast') === 'at most 25 min old', 'snapshotAtMost(fast): about 25 min, from snapshotMaxAgeS');
ok(L.snapshotEvery('standard') === 'every 5 min' && L.snapshotEvery('hourly') === 'every hour' && L.snapshotAtMost('hourly') === 'at most 70 min old', 'standard and hourly freshness');
const ov = src('src/pages/Overview.tsx');
ok(/snapshotEvery\(normalizeLoad\(settings\.searchLoad\)\)/.test(ov) && /snapshotAtMost\(normalizeLoad\(settings\.searchLoad\)\)/.test(ov) && !/'every 5 min'/.test(ov), 'Overview: snapshot line from snapshotEvery / snapshotAtMost');
ok(L.refreshHelper('fast').includes('computed every 15 min, at most 25 min old'), 'Settings refresh helper: fast');
ok(L.rollupLine('daily') === 'Rollup: off when Pulse runs once a day', 'rollup line: running text keeps its wording (D9)');
ok(!/5-minute alerting/.test(Rv.RESUME_LINE) && Rv.RESUME_LINE.includes('once a day') && Rv.incidentsLine(2).includes('while Pulse runs once a day'), 'review: resume / incidents lines name the daily load by LOAD_LABEL, no fixed period');

/* 5 · no old load names in user-visible text, anywhere in src (comments stripped) */
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(f)) files.push(p); } };
walk(join(root, 'src'));
for (const must of ['src/lib/review.ts', 'src/pages/Settings.tsx', 'src/pages/Setup.tsx', 'src/pages/Overview.tsx', 'src/components/SetupAlerts.tsx', 'src/lib/deployStatus.ts', 'src/lib/settingsDiff.ts', 'src/lib/loadLabels.ts'])
  ok(files.some((f) => relative(root, f) === must), `scanned: ${must}`);
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[\s;{}(),])\/\/[^\n]*/g, '$1');
const offenders = [];
for (const f of files) {
  if (relative(root, f) === 'src/lib/cadence.ts') continue; // R1: the one place LOAD_LABEL spells the load names
  if (relative(root, f) === 'src/lib/snapshot.ts') continue; // spec 075 D6: dailyGapText is contract text naming Economy, and snapshot.ts has no imports to reach LOAD_LABEL
  const code = noComments(readFileSync(f, 'utf8'));
  code.split('\n').forEach((line, i) => { if (/\b(Standard|Hourly|Economy)\b/.test(line)) offenders.push(`${relative(root, f)}:${i + 1}: ${line.trim().slice(0, 100)}`); });
}
ok(offenders.length === 0, `no 'Standard' / 'Hourly' / 'Economy' outside comments${offenders.length ? `:\n  ${offenders.join('\n  ')}` : ''}`);

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('test-load-displays: ok');
