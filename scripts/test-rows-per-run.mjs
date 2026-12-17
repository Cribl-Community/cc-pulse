// Spec 083 F2: rowsPerRun, refreshVerdict, REFRESH_BANDS, Discovery.groups (src/lib/cadence.ts).
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deepStrictEqual, strictEqual, ok } from 'node:assert';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rows-'));
const esbuild = await import('esbuild');
const out = join(tmp, 'cadence.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/cadence.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const C = await import(out);
const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/083/discovery.json'), 'utf8'));

let bad = 0;
const t = (name, fn) => { try { fn(); console.log(`ok - ${name}`); } catch (e) { bad++; console.log(`FAIL - ${name}: ${e.message}`); } };

for (const c of fx.cases) {
  t(`${c.name}: rows within 1 %`, () => {
    for (const [load, ids] of Object.entries(c.rows)) {
      const got = C.rowsPerRun(load, c.discovery, c.accuracy);
      for (const [id, want] of Object.entries(ids)) ok(Math.abs(got[id] - want) <= want * 0.01, `${load}/${id}: ${got[id]} vs ${want}`);
    }
  });
  t(`${c.name}: verdicts`, () => {
    for (const [load, v] of Object.entries(c.verdict)) strictEqual(C.refreshVerdict(load, c.discovery, c.accuracy).level, v, load);
  });
  if (fx.recommend[c.name]) t(`${c.name}: recommend`, () => strictEqual(C.recommendRefresh(c.discovery).period, fx.recommend[c.name]));
}
t('beyond above 50,000', () => strictEqual(C.refreshVerdict('sixhourly', { from: 'census', senders: 50001, changing: [], heartbeatsPerHour: 0, workers: 0 }).level, 'beyond'));
t('REFRESH_BANDS', () => deepStrictEqual(C.REFRESH_BANDS, [{ upTo: 5000, period: 'fast' }, { upTo: 40000, period: 'hourly' }, { upTo: 50000, period: 'sixhourly' }]));
t('no groups: one group at heartbeatsPerHour fanout', () => {
  const d = { from: 'census', senders: 50000, changing: [], heartbeatsPerHour: 18000000, workers: 6 };
  ok(Math.abs(C.rowsPerRun('daily', d).pulse_roll_call - 7.5e6) < 7.5e4);
});
t('discoveryFromCensus fills groups', () => {
  const d = C.discoveryFromCensus([{ worker_group: 'g', input: 'i', senders: 10, suspect: false }], []);
  strictEqual(d.groups.length, 1);
  strictEqual(d.groups[0].worker_group, 'g');
  strictEqual(d.groups[0].senders, 10);
});
if (bad) process.exit(1);
