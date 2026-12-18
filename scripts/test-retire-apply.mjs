// Spec 087 F3: applyOverride(retire), overridesTable, pruning in setOverride(s).
// Run: node scripts/test-retire-apply.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-retire-apply-'));
const bundle = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
bundle('src/lib/overrideApply.ts', 'oa.mjs');
bundle('src/lib/deploy.ts', 'd.mjs');
const OA = await import(join(tmp, 'oa.mjs'));
const D = await import(join(tmp, 'd.mjs'));

let fails = 0;
const t = (name, ok) => { if (ok) console.log('✔ ' + name); else { fails++; console.log('✘ ' + name); } };

const o = { input: 'in', asset: 'a', action: 'retire', max_gap_s: 0, ack_seen: 1000, note: 'n' };
const tbl = D.overridesTable([o]);
t('table has retire row with ack_seen', tbl.header.includes('ack_seen') && tbl.rows.some((r) => r[2] === 'retire' && r[5] === 1000));

const L = { LEARN_MIN: 0, FUTURE_S: 0, LAG_MAX: 0, VOL_MIN: 0 };
const rows = [
  { input: 'in', asset: 'a', last_seen: 1001 },
  { input: 'in', asset: 'a', last_seen: 1002 },
  { input: 'in', asset: 'b', last_seen: 1 },
];
const out = OA.applyOverride(rows, o, L, 2e6);
t('drops covered <= ack_seen+1, keeps newer and others', out.length === 2 && out[0].last_seen === 1002 && out[1].asset === 'b');

const src = readFileSync(join(root, 'src/lib/deploy.ts'), 'utf8');
const body = (n) => src.slice(src.indexOf(`export async function ${n}(`)).split('\n}\n')[0];
for (const n of ['setOverride', 'setOverrides']) {
  const b = body(n);
  t(`${n} prunes before kvPut`, b.includes('pruneOverrides(') && b.indexOf('pruneOverrides(') < b.indexOf('kvPut('));
}
process.exit(fails ? 1 : 0);
