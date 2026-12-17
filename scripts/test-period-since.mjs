// Spec 083 D6/D13: settings accuracy/periodSince and deploy periodSinceFor.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-period-since-'));
const build = (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, out));
};
const S = await build('src/lib/settings.ts', 's.mjs');
const D = await build('src/lib/deploy.ts', 'd.mjs');

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } };

const n = S.normalizeSettings({ accuracy: { a: 3600, b: 120, c: 900 }, periodSince: 1000 });
t('valid accuracy kept', n.accuracy.a === 3600 && n.accuracy.c === 900);
t('invalid accuracy dropped', !('b' in n.accuracy));
t('periodSince kept', n.periodSince === 1000);
const bad = S.normalizeSettings({ periodSince: 'x', accuracy: { a: 120 } });
t('non-numeric periodSince dropped', !('periodSince' in bad) && !('accuracy' in bad));
t('infinite periodSince dropped', !('periodSince' in S.normalizeSettings({ periodSince: Infinity })));

const s = { searchLoad: 'hourly', accuracy: { g: 3600 } };
const prev = { load: 'hourly', settings: { accuracy: { g: 3600 } }, periodSince: 1000 };
t('null prev', D.periodSinceFor(null, s, 5000) === undefined);
t('load changed', D.periodSinceFor({ ...prev, load: 'fast' }, s, 5000) === 5000);
t('accuracy changed', D.periodSinceFor({ ...prev, settings: { accuracy: {} } }, s, 5000) === 5000);
t('unchanged within 26h', D.periodSinceFor(prev, s, 1000 + 93599) === 1000);
t('unchanged after 26h', D.periodSinceFor(prev, s, 1000 + 93600) === undefined);

if (fail) process.exit(1);
console.log('ok test-period-since');
