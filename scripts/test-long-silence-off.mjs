// Spec 079 D5: pulse_alert_long_silence is installed only while some class has a long wait, and disabled (never
// deleted) when none does or on Once a day. alertsPlan turns an installed copy off, with its route and default
// searches and its notifications. Run: node scripts/test-long-silence-off.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-lso-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/deploy.ts'), '--bundle', '--format=esm', '--platform=neutral',
  '--main-fields=module,main', `--outfile=${join(tmp, 'd.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const D = await import(join(tmp, 'd.mjs'));

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const ID = 'pulse_alert_long_silence';
const learning = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
const cls = (alert, waitS) => ({ alert, waitS, quietM: 0, remindH: 0 });
const LONG = { 1: cls(true, 0), 2: cls(true, 0), 3: cls(true, 432000), 4: cls(true, 0) };
const NONE = { 1: cls(true, 0), 2: cls(true, 0), 3: cls(true, 0), 4: cls(true, 0) };
const mk = (load, classes) => ({ dataset: 'pulse_metrics', destination: 'pulse_lake', rollup: 'off', searchLoad: load, learning,
  rollCall: { hour: 7, tz: 'UTC', allClear: false },
  notify: { targets: ['system_notifications'], email: '', classes, routes: [{ id: 'r1', name: 'Long', final: true, when: { kinds: ['long_silence'] }, targets: ['system_notifications'] }] } });

// What a deploy with a long wait installed: the parent, its route and default searches, and their notifications.
const savedIn = () => [
  { id: ID, query: 'q', status: 'x', schedule: { enabled: true, cronSchedule: '13 * * * *', tz: 'UTC' } },
  { id: 'pulse_route_r1_long_silence', query: 'q', schedule: { enabled: true, cronSchedule: '20 * * * *' } },
  { id: 'pulse_route_default_long_silence', query: 'q', schedule: { enabled: true, cronSchedule: '20 * * * *' } },
  { id: 'pulse_route_r1_missing', query: 'q', schedule: { enabled: true, cronSchedule: '*/5 * * * *' } },
];
const notesIn = () => [
  { id: `${ID}_notification`, status: 's', targets: ['system_notifications'] },
  { id: `${ID}_route_r1`, targets: ['system_notifications'] },
  { id: `${ID}_route_r2`, disabled: true, targets: ['system_notifications'] },
  { id: 'pulse_alert_missing_notification', targets: ['system_notifications'] },
];

const run = async (s, saved, notifs) => {
  const calls = [];
  globalThis.window = { CRIBL_API_URL: 'http://x/api/v1' };
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    calls.push({ u, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined });
    const items = u.endsWith('/search/saved') ? saved : u.endsWith('/notifications') ? notifs : [];
    return { ok: true, status: 200, text: async () => JSON.stringify({ items }) };
  };
  const plan = D.alertsPlan(s, true, undefined, [{ id: 'system_notifications', type: 'bulletin_message' }]);
  const res = {};
  for (const st of plan) if (!['commit', 'deploy'].includes(st.id)) { try { res[st.id] = await st.run(); } catch { /* lookups etc. */ } }
  return { plan, calls, res };
};
const patched = (calls, re) => calls.filter((c) => c.method === 'PATCH' && re.test(c.u));

// A long wait: the search is written, not disabled.
const on = await run(mk('standard', LONG), [], []);
const onStep = on.plan.filter((x) => x.id === ID);
t('long wait: one pulse_alert_long_silence step, a write', onStep.length === 1 && /^Saved search /.test(onStep[0].title));
t('long wait: the search is written with its schedule on', on.calls.some((c) => c.method !== 'GET' && c.body?.id === ID && c.body.schedule?.enabled === true));

for (const [tag, s] of [['class reverted (standard)', mk('standard', NONE)], ['class reverted (hourly)', mk('hourly', NONE)], ['Once a day, long wait kept', mk('daily', LONG)]]) {
  const off = await run(s, savedIn(), notesIn());
  const steps = off.plan.filter((x) => x.id === ID);
  t(`${tag}: one "Disable ${ID} if installed" step`, steps.length === 1 && /^Disable pulse_alert_long_silence if installed/.test(steps[0].title) && steps[0].volatile === true);
  const sp = patched(off.calls, /\/search\/saved\/pulse_alert_long_silence$/);
  t(`${tag}: the installed search is PATCHed with its schedule off, full body minus status`, sp.length === 1 && sp[0].body.schedule.enabled === false
    && sp[0].body.schedule.cronSchedule === '13 * * * *' && sp[0].body.query === 'q' && !('status' in sp[0].body));
  const rp = patched(off.calls, /\/search\/saved\/pulse_route_(r1|default)_long_silence$/);
  t(`${tag}: its route and default searches go off too`, rp.length === 2 && rp.every((c) => c.body.schedule.enabled === false));
  const np = patched(off.calls, /\/notifications\/pulse_alert_long_silence_/);
  t(`${tag}: its notifications get disabled: true (not the already-off one)`, np.map((c) => c.body.id).sort().join() === `${ID}_notification,${ID}_route_r1`
    && np.every((c) => c.body.disabled === true && !('status' in c.body)));
  t(`${tag}: no write turns it back on`, !off.calls.some((c) => c.method !== 'GET' && c.body?.id === ID && c.body.schedule?.enabled === true));
  t(`${tag}: the step disables only long-silence objects`, typeof off.res[ID] === 'string' && /^disabled /.test(off.res[ID])
    && off.res[ID].slice('disabled '.length).split(', ').every((id) => id.includes('long_silence')));  t(`${tag}: no DELETE`, !off.calls.some((c) => c.method === 'DELETE'));
  const ix = off.plan.findIndex((x) => x.id === ID);
  const lastWrite = Math.max(...off.plan.map((x, i) => (/^Saved search /.test(x.title) ? i : -1)));
  t(`${tag}: the Disable step comes after every saved-search write`, ix > lastWrite);
}

// Already off, or never installed: the step runs and writes nothing.
const offSaved = savedIn().map((x) => ({ ...x, schedule: { ...x.schedule, enabled: false } }));
const already = await run(mk('standard', NONE), offSaved, notesIn().map((n) => ({ ...n, disabled: true })));
t('already off: skipped, no write', already.res[ID] === 'already disabled: skipped' && !already.calls.some((c) => c.method !== 'GET' && /long_silence/.test(c.u)));
const absent = await run(mk('standard', NONE), [], []);
t('not installed: skipped, no write', absent.res[ID] === 'not present: skipped' && !absent.calls.some((c) => c.method !== 'GET' && /long_silence/.test(c.u)));

process.exit(fail ? 1 : 0);
