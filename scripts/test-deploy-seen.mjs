// Spec 084 D11a: the deploy step dataset-seen ensures `${dataset}_seen` on every period.
// Run: node scripts/test-deploy-seen.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-ds-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/deploy.ts'), '--bundle', '--format=esm', '--platform=neutral',
  '--main-fields=module,main', `--outfile=${join(tmp, 'd.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const D = await import(join(tmp, 'd.mjs'));

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const reqs = [];
globalThis.window = { CRIBL_API_URL: 'http://x/api/v1' };
globalThis.fetch = async (url, init = {}) => {
  reqs.push({ m: init.method ?? 'GET', u: String(url), body: init.body ? JSON.parse(init.body) : undefined });
  return { ok: true, status: 200, text: async () => JSON.stringify({ items: [] }) };
};

const base = { dataset: 'pulse_metrics', destination: 'pulse_lake', rollup: 'off', notify: { targets: [], email: '', routes: [] },
  learning: { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 } };
for (const load of ['fast', 'standard', 'hourly', 'sixhourly', 'daily']) {
  const s = { ...base, searchLoad: load };
  for (const [name, plan] of [['deployPlan', D.deployPlan('prod', ['syslog:a'], s)], ['periodPlan', D.periodPlan(['prod'], s)]]) {
    const st = plan.find((x) => x.id === 'dataset-seen');
    t(`${name} ${load}: has dataset-seen for pulse_metrics_seen`, !!st && `${st.title} ${st.detail}`.includes('pulse_metrics_seen'));
    if (name === 'deployPlan') t(`${name} ${load}: before the destination`, plan.findIndex((x) => x.id === 'dataset-seen') < plan.findIndex((x) => x.id === 'dest'));
  }
}
const st = D.periodPlan(['prod'], { ...base, searchLoad: 'daily' }).find((x) => x.id === 'dataset-seen');
reqs.length = 0;
await st.run();
const post = reqs.find((r) => r.m === 'POST' && /\/datasets$/.test(r.u));
t('run creates pulse_metrics_seen when missing', post?.body?.id === 'pulse_metrics_seen');

const ap = D.alertsPlan({ ...base, searchLoad: 'fast' }, true, undefined, [], { origin: 'https://o', base: '/a' });
t('alertsPlan publishes pulse_seen', ap.some((x) => `${x.id} ${x.title}`.includes('pulse_seen')));

if (fail) { console.log(`${fail} failed`); process.exit(1); }
