#!/usr/bin/env node
// Spec 083 D13/R4 (F8): settings.periodSince puts `| where _time >= P` after the dataset clause of every search.
// Run: node scripts/test-kql-period-since.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-kql-ps-'));
const esbuild = await import('esbuild');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const build = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
};
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/app-ui/cc-pulse', location: { href: 'http://org/', origin: 'http://org' },
  addEventListener() {}, removeEventListener() {}, getCriblUser: async () => ({ id: 'u1', username: 'alice' }) };
const S = await build('src/lib/settings.ts', 'settings');
const K = await build('src/lib/kql.ts', 'kql');
const C = await build('src/lib/cadence.ts', 'cadence');

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } else console.log(`ok ${msg}`); };
const P = 1797400000;
const DS = S.normalizeSettings({}).dataset;
const defs = (o) => K.savedSearches(S.normalizeSettings(o));

for (const l of ['standard', 'fast', 'hourly', 'sixhourly', 'daily']) {
  for (const rollup of ['auto', 'off']) {
    const crons = C.cadenceOf(l).crons;
    const base = defs({ searchLoad: l, rollup });
    const withP = defs({ searchLoad: l, rollup, periodSince: P });
    const heads = withP.filter((d) => crons[d.id] != null && d.id !== 'pulse_seen' && !/^pulse_ledger_/.test(d.id) /* ledgers only read _seen (D16), never cut by P */ && d.query.includes(`dataset="${DS}`));
    const bad = heads.filter((d) => !new RegExp(`dataset="${DS}[^"]*"[^\\n]*\\n\\s*\\| where _time >= ${P}\\n`).test(d.query));
    t(`${l}/${rollup}: every Pulse-dataset search has _time >= P right after its dataset clause (${bad.map((d) => d.id)})`, heads.length > 0 && bad.length === 0);
    t(`${l}/${rollup}: no 'bucket >= P'`, !withP.some((d) => d.query.includes(`bucket >= ${P}`)));
    t(`${l}/${rollup}: without periodSince nothing mentions _time >= P and the text is stable`,
      JSON.stringify(base) === JSON.stringify(defs({ searchLoad: l, rollup })) && !base.some((d) => d.query.includes(`_time >= ${P}`)));
    t(`${l}/${rollup}: the rollup freshness join is not bounded`, !withP.some((d) => /join kind=leftouter \(dataset="[^"]*"\n\s*\| where _time/.test(d.query)));
  }
}
console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
