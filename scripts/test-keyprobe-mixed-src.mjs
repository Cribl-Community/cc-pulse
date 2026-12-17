// Spec 080 D8 (review R3): a source that resolves to several asset_src values under `auto` is one source, not one per
// asset_src. probeTotalsQuery returns a row per (worker_group, input, asset_src); sourceKeys, listenReady and
// sendersAfter must merge them.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log(`FAIL ${m}`); } else console.log(`ok ${m}`); };

const esbuild = await import('esbuild');
const out = join(root, 'node_modules/.cache-pulse-test-kp-mixed.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/keyProbe.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const P = await import(out);

const G = 'wg', IN = 'syslog:mixed', OTHER = 'syslog:other';
// 1000 events: 700 named by host (slots 0..4), 300 fell back to ip (slots 3..5). The source was heard in 6 slots.
const totals = [
  { worker_group: G, input: IN, events: 700, slots: 5, asset_src: 'host', slot_list: [0, 60, 120, 180, 240] },
  { worker_group: G, input: IN, events: 300, slots: 3, asset_src: 'ip', slot_list: [180, 240, 300] },
  { worker_group: G, input: OTHER, events: 50, slots: 6, asset_src: 'ip', slot_list: [0, 60, 120, 180, 240, 300] },
];
const rows = [
  { worker_group: G, input: IN, rule: 'host', senders: 10, events: 700, sender_slots: 50, port_values: 0, ip_values: 0 },
  { worker_group: G, input: IN, rule: 'ip', senders: 4, events: 1000, sender_slots: 24, port_values: 0, ip_values: 4 },
  { worker_group: G, input: OTHER, rule: 'ip', senders: 2, events: 50, sender_slots: 12, port_values: 0, ip_values: 2 },
];

const m = P.mergeTotals(totals);
const mt = m.find((t) => t.input === IN);
ok(m.length === 2, `mergeTotals: one total per source (got ${m.length})`);
ok(mt.events === 1000, `merged events add up (got ${mt.events})`);
ok(mt.slots === 6, `merged slots = the union of slot_list (got ${mt.slots})`);
ok(mt.asset_src === 'host', 'merged asset_src = the one naming the most events');
ok(JSON.stringify(mt.srcs) === JSON.stringify([{ asset_src: 'host', events: 700 }, { asset_src: 'ip', events: 300 }]), 'srcs lists every asset_src by events');
const noList = P.mergeTotals(totals.map(({ slot_list, ...t }) => t)).find((t) => t.input === IN);
ok(noList.slots === 5 && noList.events === 1000, 'without slot_list: slots = the largest row (a lower bound), events still add up');

const sk = P.sourceKeys(rows, totals, {});
const S = sk.filter((s) => s.input === IN);
ok(sk.length === 2 && S.length === 1, `sourceKeys: the mixed source appears once (got ${S.length})`);
const keys = sk.map((s) => `${s.worker_group}/${s.input}`);
ok(new Set(keys).size === keys.length, 'React row keys worker_group/input are unique');
const s = S[0];
const host = s.options.find((o) => o.rule === 'host');
const ip = s.options.find((o) => o.rule === 'ip');
ok(s.events === 1000 && s.slots === 6 && s.used === 'host', `the source's events, slots and used (got ${s.events}, ${s.slots}, ${s.used})`);
ok(Math.abs(host.matched - 0.7) < 1e-9, `host matched against all the source's events: 0.7 (got ${host.matched})`);
ok(ip.matched === 1, 'ip matched 1');
ok(Math.abs(host.perSlot - 50 / 6) < 1e-9 && Math.abs(ip.perSlot - 4) < 1e-9, 'perSlot over the source\'s slots');
ok(s.recommended === 'ip', `host names only 70 %: not recommended (got ${s.recommended})`);

const sa = P.sendersAfter(sk, {});
ok(sa.before === 12 && sa.after === 12, `sendersAfter counts the mixed source once (got ${JSON.stringify(sa)})`);
const sa2 = P.sendersAfter(sk, { [IN]: 'ip' });
ok(sa2.before === 12 && sa2.after === 6, `sendersAfter with ip chosen (got ${JSON.stringify(sa2)})`);

// listenReady: the source has 2 slots overall even though each asset_src row has 1.
const early = [
  { worker_group: G, input: IN, events: 5, slots: 1, asset_src: 'host', slot_list: [0] },
  { worker_group: G, input: IN, events: 5, slots: 1, asset_src: 'ip', slot_list: [60] },
];
ok(P.listenReady(0, 60, early) === true, 'listenReady merges the asset_src rows (2 slots overall)');
ok(P.listenReady(0, 60, early.map((t) => ({ ...t, slot_list: [0] }))) === false, 'listenReady: the same slot twice is 1 slot');

// splitListenRows reads slot_list as an array or as values() JSON text.
const split = P.splitListenRows([
  { part: 'totals', worker_group: G, input: IN, events: '7', slots: '2', asset_src: 'host', slot_list: '[0,60]' },
  { part: 'totals', worker_group: G, input: IN, events: 3, slots: 1, asset_src: 'ip', slot_list: [120] },
]);
ok(JSON.stringify(split.totals.map((t) => t.slot_list)) === '[[0,60],[120]]', 'splitListenRows parses slot_list');
ok(P.mergeTotals(split.totals)[0].slots === 3, 'parsed rows merge to 3 slots');

const tq = P.probeTotalsQuery('pulse_metrics', 100, 400);
ok(/slot_list\s*=\s*values\(slot\)/.test(tq) && /by\s+worker_group,\s*input/.test(tq) && !/\bsort\b/.test(tq), 'probeTotalsQuery returns slot_list = values(slot)');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('keyprobe mixed asset_src: all pass');
