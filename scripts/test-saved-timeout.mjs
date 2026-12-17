// A saved-search write that Search answers after the app proxy's 30 s ("Request timeout") is re-read, not failed.
// On the org, saving pulse_state takes ~27–34 s (about 5 s per lookup, six lookups; 0.2.24 added pulse_names).
// Run: node scripts/test-saved-timeout.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-st-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/deploy.ts'), '--bundle', '--format=esm', '--platform=neutral',
  '--main-fields=module,main', `--outfile=${join(tmp, 'd.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const D = await import(join(tmp, 'd.mjs'));

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };
globalThis.setTimeout = (f) => { f(); return 0; }; // the re-read delays run at once

const learning = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
const s = { dataset: 'pulse_metrics', destination: 'pulse_lake', rollup: 'off', searchLoad: 'fast', notify: { targets: ['system_notifications'], email: '', routes: [] }, learning };
const known = [{ id: 'system_notifications', type: 'bulletin_message' }];

/** Fake Search. `slow(id)`: how a write of that id behaves — 'late' stores it then times out, 'lost' times out
 *  without storing, 'bad' answers 400, anything else answers 200. `appearAfter` GETs before a late write shows. */
function fakeCribl(slow, appearAfter = 0) {
  const store = { 'search/saved': [], notifications: [] };
  const calls = [];
  let pending = null, gets = 0;
  globalThis.window = { CRIBL_API_URL: 'http://x/api/v1' };
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url)).pathname.replace(/^\/api\/v1/, '');
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ u, method, id: body?.id });
    const reply = (status, v) => ({ ok: status < 400, status, text: async () => JSON.stringify(v) });
    const m = /^\/m\/default_search\/(search\/saved|notifications)(?:\/([^/]+))?$/.exec(u);
    if (!m) return reply(404, { error: `no route ${u}` });
    const col = store[m[1]];
    if (method === 'GET' && !m[2]) {
      if (pending && ++gets > appearAfter) { col.push(pending); pending = null; }
      return reply(200, { items: col });
    }
    if (method === 'POST' && !m[2]) {
      const how = m[1] === 'search/saved' ? slow(body.id) : 'ok';
      if (how === 'bad') return reply(400, { message: 'bad query' });
      if (how === 'lost') throw new Error('Request timeout');
      if (how === 'late504') { col.push(body); return reply(504, { message: 'Gateway Timeout' }); }
      if (how === 'late') { if (appearAfter) { pending = body; gets = 0; } else col.push(body); throw new Error('Request timeout'); }
      col.push(body); return reply(200, { items: [body] });
    }
    if (method === 'PATCH' && m[2]) { const i = col.findIndex((x) => x.id === m[2]); col[i] = body; return reply(200, { items: [body] }); }
    return reply(405, {});
  };
  return { store, calls };
}

const stateStep = () => D.alertsPlan(s, true, undefined, known, { origin: 'https://org.cribl.cloud', base: '/app-ui/pulse' }).find((x) => x.id === 'pulse_state');

t('isProxyTimeout: "Request timeout" yes, "Failed to fetch" no',
  D.isProxyTimeout(new Error('Request timeout')) && !D.isProxyTimeout(new Error('Failed to fetch')));

{
  const { store } = fakeCribl((id) => (id === 'pulse_state' ? 'late' : 'ok'));
  const r = await stateStep().run().catch((e) => `THREW ${e.message}`);
  t(`late write on pulse_state: step passes and says so (${r})`, /^created \(Search answered after 30 s; re-read and confirmed: pulse_state\)$/.test(r));
  t('late write: pulse_state is stored once', store['search/saved'].filter((x) => x.id === 'pulse_state').length === 1);
}
{
  fakeCribl((id) => (id === 'pulse_state' ? 'late' : 'ok'), 3);
  const r = await stateStep().run().catch((e) => `THREW ${e.message}`);
  t(`write that shows on the 3rd re-read: step passes (${r})`, /confirmed: pulse_state/.test(r));
}
{
  const { calls } = fakeCribl((id) => (id === 'pulse_state' ? 'lost' : 'ok'));
  const r = await stateStep().run().then(() => 'passed', (e) => e.message);
  t(`write that never lands: the timeout is still the step's error (${r})`, r === 'Request timeout');
  const rereads = calls.filter((c) => c.method === 'GET' && c.u.endsWith('/search/saved')).length;
  t(`never lands: re-read ${D.LANDED_POLL_MS.length + 1} times after the first list (${rereads - 1})`, rereads - 1 === D.LANDED_POLL_MS.length + 1);
}
{
  const { calls } = fakeCribl((id) => (id === 'pulse_state' ? 'bad' : 'ok'));
  const r = await stateStep().run().then(() => 'passed', (e) => e.message);
  t(`a 400 is not retried or re-read (${r.slice(0, 40)})`, /^400 /.test(r) && calls.filter((c) => c.method === 'GET' && !c.u.includes('/kvstore/')).length === 1); // the one kvstore GET is the deploy's periodSince read (083 D13)
}
{
  fakeCribl((id) => (id === 'pulse_state' ? 'late504' : 'ok'));
  const r = await stateStep().run().catch((e) => `THREW ${e.message}`);
  t(`504 after the write landed: step passes (${r})`, /confirmed: pulse_state/.test(r));
}
{
  fakeCribl(() => 'ok');
  const r = await stateStep().run();
  t(`write answered in time: plain result (${r})`, r === 'created');
}
t('savedLanded: an older body with another query does not count',
  !D.savedLanded({ id: 'a', query: 'old', earliest: '-24h', latest: 'now', schedule: { cronSchedule: '* * * * *' } },
    { id: 'a', query: 'new', earliest: '-24h', latest: 'now', schedule: { cronSchedule: '* * * * *' } }));
t('savedLanded: schedule on vs off differs',
  !D.savedLanded({ query: 'q', earliest: '-24h', latest: 'now', schedule: { cronSchedule: 'c', enabled: true } },
    { query: 'q', earliest: '-24h', latest: 'now', schedule: { cronSchedule: 'c', enabled: false } }));

console.log(fail ? `saved-timeout: ${fail} failure(s)` : 'saved-timeout OK');
process.exit(fail ? 1 : 0);
