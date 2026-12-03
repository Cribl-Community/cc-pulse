// Spec 070 review: pulse_names.csv is its own plan step. Keep mine on pulse_assets.csv
// must still publish pulse_names.csv (Search rejects a query whose lookup does not exist).
// Run: node scripts/test-names-keep.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-names-keep-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const load = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({
    entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral',
    mainFields: ['module', 'main'], outfile: out, logLevel: 'silent',
    define: {
      'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false',
      __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version),
    },
  });
  return import(out);
};

globalThis.window = { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '', location: { href: 'http://x/', origin: 'http://x' } };
const R = await load('src/lib/review.ts', 'review');
const D = await load('src/lib/deploy.ts', 'deploy');
const S = await load('src/lib/settings.ts', 'settings');

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const settings = { ...S.DEFAULT_SETTINGS, searchLoad: 'standard' };
const ids = (keep) => D.alertsPlan(settings, true, undefined, [], {}, keep ? { keep } : {}).map((s) => s.id);
const lookupIds = D.lookupSteps().map((s) => s.id);
const full = ids();
const assetsAt = full.indexOf('assets');
const namesAt = full.indexOf('names');
const savedAt = full.findIndex((id) => id.startsWith('pulse_'));

t("keepStepId maps pulse_names.csv to 'names'", R.keepStepId({ kind: 'lookup', id: 'pulse_names.csv' }) === 'names');
t("keepStepId still maps pulse_assets.csv to 'assets'", R.keepStepId({ kind: 'lookup', id: 'pulse_assets.csv' }) === 'assets');
t('lookupSteps runs names right after assets', lookupIds.indexOf('names') === lookupIds.indexOf('assets') + 1);
t('names is before any saved search', assetsAt >= 0 && namesAt === assetsAt + 1 && savedAt > namesAt);

const keepAssets = R.keepStepId({ kind: 'lookup', id: 'pulse_assets.csv' });
const keptAssets = ids([keepAssets]);
t('keep pulse_assets.csv drops the assets step', !keptAssets.includes('assets'));
t('keep pulse_assets.csv -> the plan still has the names step', keptAssets.includes('names'));

const keepNames = R.keepStepId({ kind: 'lookup', id: 'pulse_names.csv' });
const keptNames = ids([keepNames]);
t('keep pulse_names.csv drops the names step', !keptNames.includes('names'));
t('keep pulse_names.csv still publishes pulse_assets.csv', keptNames.includes('assets'));

process.exit(fail ? 1 : 0);
