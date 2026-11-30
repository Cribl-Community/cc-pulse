// Spec 049 §1: quiet period per sender in the ledger reference (src/lib/ledger.ts). Own cases; the gate
// (scripts/check-049.mjs --final) grades against specs/049-sender-quiet-period/fixtures/quiet.json.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-ledger-quiet-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/ledger.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'l.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const { step, seed } = await import(join(tmp, 'l.mjs'));

let fail = 0, n = 0;
const t = (msg, fn) => { n++; let r; try { r = fn(); } catch (e) { r = `threw ${e.message}`; } if (r !== true) { fail++; console.log(`FAIL ${msg}`, r === false ? '' : r); } };

const t0 = 1_800_000_000;
const Q = 900; // 15 minutes
const e = (asset, over = {}) => ({ worker_group: 'g', input: 'i', asset, state: 'missing', raw_state: 'missing', eligible: true, last_seen: t0 - 900, criticality: '2', team: 'net', ...over });
const ok = (asset) => e(asset, { state: 'ok', raw_state: 'ok', eligible: false });
const late = (asset) => e(asset, { state: 'late', raw_state: 'late', eligible: false });
const acked = (asset) => e(asset, { state: 'acked', eligible: false });
const opts = (last, extra = {}) => ({ remindH: 0, kind: 'asset', quietS: Q, lastOpened: last, ...extra });
const evs = (r) => r.events.map((x) => `${x.asset}:${x.event}`).sort().join(',');
const led = (r) => r.ledger.map((x) => `${x.asset}:${x.event}`).sort().join(',');
const lastOf = (r) => Object.fromEntries((r.lastOpened ?? []).map((x) => [x.asset, x.last_opened_at - t0]));

// A flap inside the window is held, then opened when the window is up, with its own opened_at / incident_id.
const r1 = step([], [e('a')], t0, opts([]));
t('first incident opens and starts the window', () => evs(r1) === 'a:opened' && isDeepStrictEqual(lastOf(r1), { a: 0 }));
const r2 = step(r1.ledger, [ok('a')], t0 + 300, opts(r1.lastOpened));
t('resolved is sent and does not move the window', () => evs(r2) === 'a:resolved' && isDeepStrictEqual(lastOf(r2), { a: 0 }));
const r3 = step(r2.ledger, [e('a')], t0 + 600, opts(r2.lastOpened));
const held = r3.ledger[0];
t('a new incident inside the window is held, not sent', () => evs(r3) === '' && led(r3) === 'a:held' && held.opened_at === t0 + 600 && held.notified_at === t0 + 600 && held.incident_id === `pulse:asset:g:i:a:${t0 + 600}`);
const r4 = step(r3.ledger, [e('a')], t0 + 900, opts(r3.lastOpened));
t('the window is up (900 − 0 is not < 900): the held incident opens', () => evs(r4) === 'a:opened' && r4.events[0].opened_at === t0 + 600 && r4.events[0].notified_at === t0 + 900 && r4.events[0].incident_id === held.incident_id);
t('the late opened restarts the window', () => isDeepStrictEqual(lastOf(r4), { a: 900 }));

// A held incident whose sender is late (not missing) is dropped silently, never resolved.
const h = step([], [e('b')], t0, opts([{ worker_group: 'g', input: 'i', asset: 'b', last_opened_at: t0 - 60 }]));
t('held when the sender opened a minute ago', () => led(h) === 'b:held' && evs(h) === '');
const hl = step(h.ledger, [late('b')], t0 + 300, opts(h.lastOpened));
t('late counts as back: dropped, no resolved', () => led(hl) === '' && evs(hl) === '' && isDeepStrictEqual(lastOf(hl), { b: -60 }));

// Acked while held: stays held after the window, then opens once eligible again.
const ha = step(h.ledger, [acked('b')], t0 + 900, opts(h.lastOpened));
t('acked while held: still held, no event', () => led(ha) === 'b:held' && evs(ha) === '');
const hb = step(ha.ledger, [e('b')], t0 + 1200, opts(ha.lastOpened));
t('eligible again after the window: opened with the held opened_at', () => evs(hb) === 'b:opened' && hb.events[0].opened_at === t0 && hb.events[0].notified_at === t0 + 1200);

// A held row is never pending, whatever delivered says.
const hd = step(h.ledger, [e('b')], t0 + 300, opts(h.lastOpened, { delivered: [] }));
t('held is never pending: still held, nothing re-sent', () => led(hd) === 'b:held' && evs(hd) === '');

// Off: quietS 0 or a source ledger give exactly what no quietS gives.
const plain = step(r2.ledger, [e('a')], t0 + 600, { remindH: 0, kind: 'asset' });
t('quietS 0 = no quietS (deep-equal, no lastOpened key)', () => isDeepStrictEqual(step(r2.ledger, [e('a')], t0 + 600, { remindH: 0, kind: 'asset', quietS: 0, lastOpened: r2.lastOpened }), plain) && !('lastOpened' in plain));
const src = step([], [e('')], t0, { remindH: 0, kind: 'source', quietS: Q, lastOpened: [] });
t('source kind ignores quietS', () => isDeepStrictEqual(src, step([], [e('')], t0, { remindH: 0, kind: 'source' })));

// Seeding is unchanged: seed() writes open rows, which are not an opened and start no window.
const sd = seed([e('c')], t0);
const s2 = step(sd, [e('c')], t0 + 300, opts([]));
t('seeded rows stay open and start no window', () => led(s2) === 'c:open' && evs(s2) === '' && isDeepStrictEqual(lastOf(s2), {}));

// Senders that leave the snapshot are forgotten; the others keep their time until it is out of the window.
const m = step([], [ok('x'), ok('y')], t0 + 600, opts([{ worker_group: 'g', input: 'i', asset: 'x', last_opened_at: t0 }, { worker_group: 'g', input: 'i', asset: 'z', last_opened_at: t0 }]));
t('lastOpened keeps only senders in the snapshot and inside the window', () => isDeepStrictEqual(lastOf(m), { x: 0 }));
t('events never contain held or open', () => [r1, r2, r3, r4, h, hl, ha, hb, hd, s2].every((r) => r.events.every((x) => x.event !== 'held' && x.event !== 'open')));

console.log(fail ? `\n${fail} of ${n} ledger quiet-period test(s) failed` : `ledger quiet-period tests passed (${n})`);
process.exit(fail ? 1 : 0);
