// Spec 083 F1: heartbeat periods, accuracy labels, alert delay in hours (src/lib/cadence.ts).
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deepStrictEqual, strictEqual } from 'node:assert';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-accuracy-'));
const esbuild = await import('esbuild');
const out = join(tmp, 'cadence.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/cadence.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const C = await import(out);

let bad = 0;
const t = (name, fn) => { try { fn(); console.log(`ok - ${name}`); } catch (e) { bad++; console.log(`FAIL - ${name}: ${e.message}`); } };

t('HB_PERIODS', () => deepStrictEqual([...C.HB_PERIODS], [60, 900, 3600]));
t('hbPeriodOf', () => deepStrictEqual(['standard', 'fast', 'hourly', 'sixhourly', 'daily'].map(C.hbPeriodOf), [60, 60, 900, 3600, 3600]));
t('groupPeriod', () => {
  strictEqual(C.groupPeriod('hourly', 3600), 3600);
  strictEqual(C.groupPeriod('sixhourly', 900), 3600);
  strictEqual(C.groupPeriod('hourly', 123), 900);
  strictEqual(C.groupPeriod('fast'), 60);
});
t('ACCURACY_LABEL', () => deepStrictEqual({ ...C.ACCURACY_LABEL }, { standard: 'To the minute', fast: 'To the minute', hourly: 'To the quarter hour',
  sixhourly: 'To the hour', daily: 'Seen today or not' }));
t('alertDelayMaxS adds 2 x hb period', () => deepStrictEqual(['standard', 'fast', 'hourly', 'sixhourly'].map(C.alertDelayMaxS), [780, 1740, 7200, 30600]));
t('alertsText', () => {
  strictEqual(C.alertsText('hourly'), 'about 2 hours');
  strictEqual(C.alertsText('sixhourly'), 'about 8½ hours');
  strictEqual(C.alertsText('fast'), 'about 30 minutes');
});
t('LOAD_TILE_LINE reads alertsText', () => strictEqual(C.LOAD_TILE_LINE.sixhourly, 'Alerts within about 8½ hours'));
t('modal renders ACCURACY_LABEL', () => {
  const src = readFileSync(join(root, 'src/components/LoadChoiceModal.tsx'), 'utf8');
  if (!/ACCURACY_LABEL\[id\]/.test(src)) throw new Error('LoadChoiceModal does not render ACCURACY_LABEL');
});
process.exit(bad ? 1 : 0);
