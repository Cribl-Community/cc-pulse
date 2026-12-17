// Spec 083 F3: recommendRefresh names the group to make coarser (D7).
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ok } from 'node:assert';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rg-'));
const esbuild = await import('esbuild');
const out = join(tmp, 'cadence.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/cadence.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const C = await import(out);
const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/083/discovery.json'), 'utf8'));
const get = (n) => fx.cases.find((c) => c.name === n).discovery;

let bad = 0;
const t = (name, fn) => { try { fn(); console.log(`ok - ${name}`); } catch (e) { bad++; console.log(`FAIL - ${name}: ${e.message}`); } };

t('two groups: names the largest group', () => {
  const w = C.recommendRefresh(get('47k-two-groups')).why;
  ok(w.includes('wg-prod has 41,000 of the 47,000 senders: set it to To the hour and Every hour fits.'), w);
});
t('one group: no sentence', () => {
  ok(!/set it to/.test(C.recommendRefresh(get('50k-one-group')).why));
});
t('small fleet, shorter already ok: no sentence', () => {
  const d = { ...get('47k-two-groups'), senders: 100, groups: [{ worker_group: 'a', senders: 60, fanout: 1 }, { worker_group: 'b', senders: 40, fanout: 1 }] };
  ok(!/set it to/.test(C.recommendRefresh(d).why));
});
t('no groups: unchanged', () => {
  const d = { from: 'census', senders: 30000, heartbeatsPerHour: 0, workers: 0, changing: [] };
  const r = C.recommendRefresh(d);
  ok(!/set it to/.test(r.why));
});
process.exit(bad ? 1 : 0);
