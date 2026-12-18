// Spec 087 F9 (D18): an expired incident whose sender has a retire override shows retiredNote(override).
// Run: node scripts/test-incidents-retired-note.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-inc-retired-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
build('src/lib/retire.ts', 'r.mjs');
build('src/lib/history.ts', 'h.mjs');
const R = await import(join(tmp, 'r.mjs'));
const H = await import(join(tmp, 'h.mjs'));

let fails = 0;
const t = (name, ok) => { if (ok) console.log('✔ ' + name); else { fails++; console.log('✘ ' + name); } };

const retire = { input: 'syslog:in_syslog', asset: 'web-01', action: 'retire', max_gap_s: 0, ack_seen: 1000, note: 'Retired by alice.' };
const mute = { input: 'syslog:in_syslog', asset: 'web-02', action: 'mute', max_gap_s: 0, note: 'Muted by bob.' };
const ovs = [retire, mute];
const inc = (event, input = 'syslog:in_syslog', asset = 'web-01') => ({ event, entities: [{ input, asset }] });
const note = (i, o = ovs) => R.retiredNote(R.expiredOverride(i, o));

// The matching helper.
t('expired + retire override: the note', note(inc('expired')) === 'Retired by alice.');
t('open + retire override: undefined', note(inc('open')) === undefined);
t('resolved + retire override: undefined', note(inc('resolved')) === undefined);
t('missing event is not expired', note({ entities: [{ input: retire.input, asset: retire.asset }] }) === undefined);
t('expired, no override: undefined', note(inc('expired'), []) === undefined);
t('expired, other asset: undefined', note(inc('expired', retire.input, 'web-09')) === undefined);
t('expired, other input: undefined', note(inc('expired', 'tcp:in_tcp', retire.asset)) === undefined);
t('expired, mute override only: undefined', note(inc('expired', mute.input, mute.asset)) === undefined);

// history.ts: incidents carry a real event; retired senders that left the snapshot give expired incidents.
const ent = (asset, extra = {}) => ({ key: `g1|syslog:in_syslog|${asset}`, group: 'g1', input: 'syslog:in_syslog', asset, state: 'ok', raw: 'ok', signal: '',
  silent_s: 0, tolerance_s: 300, gap_s: 60, active_min: 10, events: 1, events_1h: 1, vol_ratio: 1, max_lag_s: 0, lag_now_s: 0, min_lag_s: 0,
  key_src: '', maintenance: '', cluster: '', last_seen: 0, last_seen_utc: '', overridden: false, ...extra });
const nowS = 10000, win = { from: 0, to: nowS };
const ledger = { 'g1|syslog:in_syslog|web-01': [{ start: 100, end: 900, secs: 800 }], 'g1|syslog:in_syslog|web-03': [{ start: 2000, end: 3000, secs: 1000 }] };
const fleet = [ent('web-03', { last_seen: 9990 }), ent('web-04', { state: 'missing', raw: 'missing', last_seen: 5000, silent_s: 5000 })];
const own = H.incidentsOf(fleet, ledger, win, nowS);
t('resolved incidents are event resolved', own.filter((i) => !i.ongoing).every((i) => i.event === 'resolved') && own.some((i) => i.event === 'resolved'));
t('ongoing incidents are event open', own.filter((i) => i.ongoing).every((i) => i.event === 'open') && own.some((i) => i.event === 'open'));
t('no incident from incidentsOf is expired', own.every((i) => i.event !== 'expired'));
t('incidents without a retire override: no note', own.every((i) => note(i) === undefined));

// R3: expired incidents come only from the incident ledger's own `expired` rows, never from the overrides alone.
const q = H.expiredLedgerQuery(5000.7);
t('the ledger read: pulse_ledger_asset expired rows since fromS, one per incident', /jobName == "pulse_ledger_asset"/.test(q) && /event == "expired"/.test(q) && /computed_at >= 5000\b/.test(q) && /by worker_group, input, asset, incident_id/.test(q));
const row = (extra = {}) => ({ worker_group: 'g1', input: retire.input, asset: retire.asset, incident_id: 'pulse:asset:g1:syslog:in_syslog:web-01:900', computed_at: 6000, last_seen_at_open: 1000, ...extra });
const exp = H.expiredIncidents([row()], fleet, ovs, win);
t('a ledger expired row of a retired sender gives one expired incident', exp.length === 1 && exp[0].event === 'expired' && exp[0].entities[0].asset === 'web-01' && exp[0].entities[0].group === 'g1');
t('it sits where the ledger expired it (start = end = computed_at), silent since last_seen_at_open', exp[0].start === 6000 && exp[0].end === 6000 && exp[0].since === 1000 && exp[0].secs === 5000);
t('that expired incident shows the retire note', note(exp[0]) === 'Retired by alice.');
// The reviewer's cases: none of these is an incident the ledger expired.
t('a retire override with no ledger expired row gives nothing (retired from Not seen, renamed, …)', H.expiredIncidents([], fleet, ovs, win).length === 0);
t('a ledger expiry outside the range gives nothing', H.expiredIncidents([row({ computed_at: 6000 })], fleet, ovs, { from: 7000, to: nowS }).length === 0
  && H.expiredIncidents([row({ computed_at: 6000 })], fleet, ovs, { from: 0, to: 5000 }).length === 0);
t('a stale override (the sender came back, then a later silence expired) gives nothing', H.expiredIncidents([row({ last_seen_at_open: 4000 })], fleet, ovs, win).length === 0);
t('a ledger expiry with no retire override gives nothing', H.expiredIncidents([row()], fleet, [mute], win).length === 0);
t('a mute override is not a retire', H.expiredIncidents([row({ asset: 'web-02' })], fleet, ovs, win).length === 0);
t('a sender back in the fleet gives nothing (its silence is an ordinary incident)', H.expiredIncidents([row({ asset: 'web-03' })], fleet, [{ ...retire, asset: 'web-03', ack_seen: 1000 }], win).length === 0);
const twice = H.expiredIncidents([row({ computed_at: 6900 }), row({ computed_at: 6000 })], fleet, ovs, win);
t('a pending expiry written by several runs is one incident, at its first run', twice.length === 1 && twice[0].start === 6000);
t('ack_seen + 1 s still covers the silence', H.expiredIncidents([row({ last_seen_at_open: 1001 })], fleet, ovs, win).length === 1);

// The page: imports retiredNote from src/lib/retire.ts, reads overrides once at page level (not per row, not in demo).
const page = readFileSync(join(root, 'src/pages/Incidents.tsx'), 'utf8');
t('Incidents imports retiredNote from lib/retire', /import \{[^}]*\bretiredNote\b[^}]*\} from '\.\.\/lib\/retire'/.test(page));
t('Incidents calls retiredNote(', /retiredNote\(/.test(page));
t('overrides loaded once, in Incidents()', (page.match(/loadOverrides\(/g) ?? []).length === 1 && page.indexOf('loadOverrides(') < page.indexOf('function Timeline('));
t('no overrides read in demo', /if \(pulse\.demo\) return;/.test(page));
t('read-only: no override writes', !/\bsetOverrides?\(|kvPut|retireOverrides/.test(page));
t('the page reads the ledger only when a retire override exists, never in demo', /if \(pulse\.demo \|\| !anyRetire\)/.test(page) && /runSearch\(expiredLedgerQuery\(/.test(page));
t('the page builds expired incidents from the ledger rows', /expiredIncidents\(expRows, fleet, overrides, win\)/.test(page));
t('the count and its delta include them', /const total = list\.length \+ expired\.length/.test(page) && /value=\{ledger \? total :/.test(page) && /delta\(total, pulse\.prevIncidents\.length \+ prevExpired\.length/.test(page));
t('the hourly chart includes them', /hourlyByReason\(list\)/.test(page) && !/hourlyByReason\(own\)/.test(page));

process.exit(fails ? 1 : 0);
