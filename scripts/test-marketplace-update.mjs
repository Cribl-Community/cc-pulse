// Spec 043 §8: marketplaceUpdate.ts, the proxies.yml host, the popup source.
// Run: node scripts/test-marketplace-update.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-mk-'));
const esbuild = await import('esbuild');
const out = join(tmp, 'm.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/marketplaceUpdate.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const M = await import(out);
const read = (p) => readFileSync(join(root, p), 'utf8');

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const cat = [{ name: 'cc-pulse', version: '0.9.0', status: 'approved', displayName: 'Pulse' }];
const dec = (c, v) => M.decideMarketplaceUpdate(c, 'cc-pulse', v);
t('newer approved → update', dec(cat, '0.2.12')?.latest === '0.9.0');
t('same or older → null', dec(cat, '0.9.0') === null && dec(cat, '1.0.0') === null);
t('not approved → null', dec([{ ...cat[0], status: 'pending' }], '0.2.12') === null);
t('no listing → null', dec([{ name: 'cc-x', version: '9.9.9' }], '0.2.12') === null && dec('nope', '0.1.0') === null);
t('compare', M.compareVersions('0.10.0', '0.9.0') > 0 && M.compareVersions('1.0', '1.0.0') === null);

const chk = (fetchImpl, timeoutMs) => M.checkMarketplaceUpdate({ appId: 'cc-pulse', installed: '0.2.12', criblApiBase: 'http://o/api/v1', fetchImpl, timeoutMs });
t('ok → update', (await chk(async () => new Response(JSON.stringify(cat))))?.latest === '0.9.0');
t('rejection → null', (await chk(async () => { throw new Error('x'); })) === null);
t('403 → null', (await chk(async () => new Response('no', { status: 403 }))) === null);
t('bad JSON → null', (await chk(async () => new Response('{not'))) === null);
t('timeout → null', (await chk(() => new Promise(() => {}), 20)) === null);
t('catalog url', M.marketplaceCatalogUrl('http://o/api/v1/') === 'http://o/api/v1/proxy/marketplace.cribl.io/api/v1/apps/dispensary');
t('shouldCheck', M.shouldCheckMarketplace('cc-pulse', true) && !M.shouldCheckMarketplace('cc-pulse', false) && !M.shouldCheckMarketplace('pulse', true));
t('links', M.marketplaceUpdateLinks('https://o.cribl.cloud/', 'cc-pulse').installedApps === 'https://o.cribl.cloud/apps');

const px = read('config/proxies.yml');
const mk = /^marketplace\.cribl\.io:[\s\S]*?(?=^\S|$(?![\s\S]))/m.exec(px)?.[0] ?? '';
t('proxies: host, one path, accept, timeout, no inject', /\/api\/v1\/apps\/dispensary/.test(mk) && /allowlist: \[accept\]/.test(mk) && /timeout: 15000/.test(mk) && !/inject/.test(mk)
  && [...mk.matchAll(/'(\/[^']*)'/g)].length === 1);
{
  const ALLOWED = new Set(["  - { object: '/m/*/system/capture', actions: ['POST'] }",
    // spec 085 F2: Remove Pulse's 5 DELETE grants (check-085 pins them to exactly these)
    "  - { object: '/m/default_search/search/saved/*', actions: ['DELETE'] }",
    "  - { object: '/m/default_search/notifications/*', actions: ['DELETE'] }",
    "  - { object: '/m/default_search/system/lookups/*', actions: ['DELETE'] }",
    "  - { object: '/m/*/packs/*', actions: ['DELETE'] }",
    "  - { object: '/m/*/system/outputs/*', actions: ['DELETE'] }"]);
  const diff = execFileSync('git', ['diff', 'HEAD', '--', 'config/policies.yml'], { cwd: root, encoding: 'utf8' });
  const changes = diff.split('\n')
    .filter((l) => /^[+-](?![+-]{2})/.test(l))
    .map((l) => [l[0], l.slice(1)])
    .filter(([, body]) => !/^\s*#/.test(body) && body.trim() !== '');
  t('policies.yml unchanged apart from live capture', changes.length === 0 || changes.every(([sign, body]) => sign === '+' && ALLOWED.has(body)));
}

const c = read('src/components/MarketplaceUpdate.tsx');
t('popup texts and links', /Open Apps to update/.test(c) && /What's new/.test(c) && /Later/.test(c) && /target="_blank"/.test(c)
  // The listing link is built by marketplaceUpdateLinks (7d58ffa): the popup uses it, the URL lives in the module.
  && /marketplaceUpdateLinks\([^)]*'cc-pulse'\)/.test(c) && /href=\{links\.listing\}/.test(c)
  && M.marketplaceUpdateLinks(null, 'cc-pulse').listing === 'https://marketplace.cribl.io/apps/cc-pulse'
  && /is in the Cribl Marketplace\. You are running/.test(c));
t('5 s then 6 h', /5_000/.test(c) && /6 \* 60 \* 60 \* 1000/.test(c));
t('Later writes no storage', !/localStorage|sessionStorage|indexedDB|kvstore|document\.cookie/.test(c));
t('demo ?update=', /get\('update'\)/.test(c));
t('renders nothing without update', /if \(!update \|\| later\) return null/.test(c));
t('fixed bottom right, tokens only', /\.update-popup \{[^}]*position: fixed; right: token[^}]*bottom: token/.test(read('src/App.css')) && !/\.update-popup \{[^}]*#[0-9a-f]{3}/i.test(read('src/App.css')));
t('mounted in App', /<MarketplaceUpdate \/>/.test(read('src/App.tsx')));

if (fail) { console.log(`${fail} failed`); process.exit(1); }
