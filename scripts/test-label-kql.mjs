// Spec 070 D5: display-name label expression in pulse_state and the list searches. Run: node scripts/test-label-kql.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SPEC = join(root, 'scripts/fixtures/searches-main-070.json');
const frozen = JSON.parse(readFileSync(SPEC, 'utf8'));
const tmp = mkdtempSync(join(tmpdir(), 'pulse-label-kql-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/kql.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'k.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const K = await import(join(tmp, 'k.mjs'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/settings.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 's.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const S = await import(join(tmp, 's.mjs'));

const label = K.LABEL_KQL;
let fail = 0;
const t = (ok, msg) => { if (!ok) { fail++; console.log('FAIL ' + msg); } };

t(typeof label === 'string' && /display_name/.test(label) && /\basset\b/.test(label), 'LABEL_KQL uses display_name and asset');

const searches = (o) => Object.fromEntries(K.savedSearches(S.normalizeSettings(o)).map((d) => [d.id, d.query]));

for (const [name, o] of Object.entries(frozen.combos)) {
  const q = searches(o);
  const st = q.pulse_state ?? '';
  const am = q.pulse_alert_missing ?? '';
  const ls = q.pulse_ledger_source ?? '';
  const dg = q.pulse_source_digest ?? '';
  const rc = q.pulse_roll_call;

  t(/\| lookup pulse_assets.csv on asset/.test(st) && !/lookup pulse_names/.test(st) && /\| project [^\n]*\bdisplay_name\b/.test(st),
    `${name}: pulse_state reads display_name from pulse_assets and projects it`);

  const lk = am.indexOf('lookup pulse_names.csv on asset');
  t(lk > 0 && lk < am.indexOf('asset_u') && /url_encode\(asset\)/.test(am) && /project-away[^\n]*\bdisplay_name\b/.test(am.slice(lk)),
    `${name}: pulse_alert_missing joins pulse_names, link on received name, drops display_name`);

  t(ls.includes(label) && ls.length <= 4200, `${name}: pulse_ledger_source lists labels (${ls.length} chars)`);
  t(dg.includes(label), `${name}: pulse_source_digest lists labels`);
  if (rc) t(rc.includes(label), `${name}: pulse_roll_call lists labels`);

  for (const id of frozen.frozen) {
    // Spec 083 D8/D10: on Every hour / Once a day pulse_rollup bins on SLOT and uses the period's rollup (test-kql-slots).
    if (id === 'pulse_rollup' && !/^(standard|fast)/.test(name)) continue;
    // Spec 084 D16: the ledgers read _seen (scripts/test-ledger-seen.mjs), so they differ from the fixture.
    if (/^pulse_ledger_(asset|source)$/.test(id)) continue;
    // Spec 079 D3: kql.ts CRIT_KQL replaces the old "unclassified is P3" expression; nothing else changes.
    const want = frozen.searches[name][id]?.replaceAll('iff(isempty(tostring(criticality)), "3", tostring(criticality))', K.CRIT_KQL);
    t(q[id] === want, `${name}: ${id} unchanged vs fixture (CRIT_KQL substituted)`);
  }
}

t(K.sourceQuery(S.normalizeSettings({})).includes(label), 'sourceQuery lists labels');

console.log(fail ? `label-kql: ${fail} failure(s)` : 'label-kql OK');
process.exit(fail ? 1 : 0);