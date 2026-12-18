// Spec 085 AC3: the one guarded delete site (src/lib/remove.ts removeObject), api.ts kvDelete and the 5 DELETE grants.
// Run: node scripts/test-remove-object.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-remove-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const load = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
};
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/app-ui/cc-pulse', location: { href: 'http://org/', origin: 'http://org' },
  addEventListener() {}, removeEventListener() {} };

let fail = 0;
const t = (name, cond) => { console.log(`${cond ? 'ok' : 'FAIL'} ${name}`); if (!cond) fail++; };
const read = (p) => readFileSync(join(root, p), 'utf8');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/* A stubbed fetch: records every call; `status` maps "METHOD path" to a status (default 200, KV DELETE 204). */
const calls = [];
let status = {};
globalThis.fetch = async (url, init = {}) => {
  const method = (init.method ?? 'GET').toUpperCase();
  const path = String(url).replace('http://org/api/v1', '').split('?')[0];
  calls.push(`${method} ${path}`);
  const st = status[`${method} ${path}`] ?? (path.startsWith('/kvstore/') && method === 'DELETE' ? 204 : 200);
  const body = st === 204 ? null : JSON.stringify(st >= 400 ? { status: 'error', message: 'Item not found' } : { items: [], count: 1 });
  return new Response(body, { status: st, headers: { 'content-type': 'application/json' } });
};

const R = await load('src/lib/remove.ts', 'remove');
const A = await load('src/lib/api.ts', 'api');
const attempt = async (f) => { try { await f(); return undefined; } catch (e) { return e; } };

/* Refusals: each throws and never calls fetch. */
const refused = [
  ['a non-family saved id', ['saved', 'pulse_my_report']],
  ['a user saved id', ['saved', 'firewall_daily']],
  ['a non-family notification id', ['notification', 'pulse_my_report_notification']],
  ['a non-Pulse lookup', ['lookup', 'geo_ip.csv']],
  ['a pack other than cribl-pulse', ['pack', 'cc-paloalto', 'g1']],
  ['the pack without a group', ['pack', 'cribl-pulse']],
  ['the destination without a group', ['output', 'pulse_lake']],
  ['a destination id with a slash', ['output', 'pulse_lake/../x', 'g1']],
  ['a group with a slash', ['pack', 'cribl-pulse', 'g1/../g2']],
  ['an unknown kind', ['bogus', 'pulse_state']],
  ['a family id under an unknown kind', ['dataset', 'pulse_metrics']],
  ['an empty id', ['saved', '']],
];
for (const [name, args] of refused) {
  calls.length = 0;
  const e = await attempt(() => R.removeObject(...args));
  t(`refuses ${name}, no request`, e instanceof Error && calls.length === 0);
}

/* The paths, one DELETE each. */
const paths = [
  [['saved', 'pulse_state'], 'DELETE /m/default_search/search/saved/pulse_state'],
  [['saved', 'pulse_route_r2_missing_s1'], 'DELETE /m/default_search/search/saved/pulse_route_r2_missing_s1'],
  [['notification', 'pulse_alert_missing_notification__slack_net'], 'DELETE /m/default_search/notifications/pulse_alert_missing_notification__slack_net'],
  [['lookup', 'pulse_overrides.csv'], 'DELETE /m/default_search/system/lookups/pulse_overrides.csv'],
  [['pack', 'cribl-pulse', 'g1'], 'DELETE /m/g1/packs/cribl-pulse'],
  [['output', 'pulse_lake', 'g1'], 'DELETE /m/g1/system/outputs/pulse_lake'],
];
for (const [args, want] of paths) {
  calls.length = 0; status = {};
  const e = await attempt(() => R.removeObject(...args));
  t(`${args.join(' ')} → ${want}`, e === undefined && isDeepStrictEqual(calls, [want]));
}

/* A 404 counts as done (T0-1); any other failure throws. */
calls.length = 0; status = { 'DELETE /m/default_search/notifications/pulse_state_notification': 404 };
t('a 404 resolves (already gone)', (await attempt(() => R.removeObject('notification', 'pulse_state_notification'))) === undefined && calls.length === 1);
calls.length = 0; status = { 'DELETE /m/g1/packs/cribl-pulse': 500 };
t('a 500 throws', (await attempt(() => R.removeObject('pack', 'cribl-pulse', 'g1'))) instanceof Error && calls.length === 1);
calls.length = 0; status = { 'DELETE /m/default_search/search/saved/pulse_seen': 403 };
t('a 403 throws', (await attempt(() => R.removeObject('saved', 'pulse_seen'))) instanceof Error);

/* kvDelete: DELETE on the app's own kvstore path; 204 and 404 are done, 500 throws. */
calls.length = 0; status = {};
t('kvDelete sends DELETE /kvstore/<key>', (await attempt(() => A.kvDelete('deployments/g1'))) === undefined && isDeepStrictEqual(calls, ['DELETE /kvstore/deployments/g1']));
calls.length = 0; status = { 'DELETE /kvstore/known/senders/g1/0': 404 };
t('kvDelete: a 404 resolves', (await attempt(() => A.kvDelete('known/senders/g1/0'))) === undefined);
calls.length = 0; status = { 'DELETE /kvstore/keys/g1': 500 };
t('kvDelete: a 500 throws', (await attempt(() => A.kvDelete('keys/g1'))) instanceof Error);
status = {};

/* D10: no DELETE in src outside remove.ts and api.ts kvDelete. */
const walk = (dir) => readdirSync(join(root, dir)).flatMap((n) => { const p = `${dir}/${n}`; return statSync(join(root, p)).isDirectory() ? walk(p) : [p]; });
const src = walk('src').filter((p) => /\.(tsx?|jsx?)$/.test(p));
const withDelete = src.filter((p) => /['"`]DELETE['"`]/.test(strip(read(p))));
t(`DELETE appears only in src/lib/remove.ts and src/lib/api.ts (${withDelete.join(', ')})`, withDelete.every((p) => p === 'src/lib/remove.ts' || p === 'src/lib/api.ts'));
const api = strip(read('src/lib/api.ts'));
t("api.ts has exactly one 'DELETE', inside kvDelete", (api.match(/['"`]DELETE['"`]/g) ?? []).length === 1
  && /export async function kvDelete\([^)]*\)[^{]*\{[^}]*['"`]DELETE['"`]/.test(api));
t("remove.ts has exactly one 'DELETE', inside removeObject", (strip(read('src/lib/remove.ts')).match(/['"`]DELETE['"`]/g) ?? []).length === 1
  && /export async function removeObject\([\s\S]*?\n\}/.exec(strip(read('src/lib/remove.ts')))?.[0].includes("'DELETE'"));
const callers = src.filter((p) => p !== 'src/lib/remove.ts' && p !== 'src/lib/api.ts' && /\bkvDelete\(/.test(strip(read(p))));
t(`kvDelete is called from remove.ts only (${callers.join(', ')})`, callers.length === 0);

/* policies.yml: main (4f13ef3) plus exactly the 5 DELETE grants. */
const GRANTS = ['/m/default_search/search/saved/*', '/m/default_search/notifications/*', '/m/default_search/system/lookups/*', '/m/*/packs/*', '/m/*/system/outputs/*'];
const policies = (text) => {
  const out = {};
  for (const m of String(text).matchAll(/object:\s*'([^']+)',\s*actions:\s*\[([^\]]*)\]/g))
    out[m[1]] = [...new Set([...(out[m[1]] ?? []), ...[...m[2].matchAll(/'([A-Z*]+)'/g)].map((a) => a[1])])].sort();
  return out;
};
const now = policies(read('config/policies.yml'));
let base = null;
try { base = policies(execFileSync('git', ['show', '4f13ef3:config/policies.yml'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { /* shallow clone */ }
if (base) {
  const objs = [...new Set([...Object.keys(now), ...Object.keys(base)])];
  const diff = objs.filter((o) => !isDeepStrictEqual(now[o] ?? [], base[o] ?? []));
  t(`policies.yml differs from main only on the 5 grants (${diff.join(', ')})`, isDeepStrictEqual(diff.sort(), [...GRANTS].sort()));
  t('each of the 5 adds DELETE and nothing else', GRANTS.every((o) => isDeepStrictEqual(now[o], [...new Set([...(base[o] ?? []), 'DELETE'])].sort())));
}
const withDel = Object.entries(now).filter(([, a]) => a.includes('DELETE') || a.includes('*')).map(([o]) => o);
t(`DELETE is granted on exactly the 5 objects (${withDel.join(', ')})`, isDeepStrictEqual(withDel.sort(), [...GRANTS].sort()));
t('no DELETE on Lake datasets or notification targets', !withDel.some((o) => /lake|notification-targets/.test(o)) && existsSync(join(root, 'config/policies.yml')));

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('remove-object ok');
