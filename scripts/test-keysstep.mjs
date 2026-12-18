// Spec 088 F2: recommendKey.failed, verdictText, eachMinute, nothingLine.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log(`FAIL ${m}`); } };
const esbuild = await import('esbuild');
const out = join(root, 'node_modules/.cache-pulse-test-kpn.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/keyProbe.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const P = await import(out);
const out2 = join(root, 'node_modules/.cache-pulse-test-ks.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/keysStep.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out2, logLevel: 'silent' });
const KS = await import(out2);

const opt = (o) => ({ rule: 'k', senders: 50, perSlot: 50, churn: 1, matched: 1, changing: false, flags: [], names: [], namesTop: true, ...o });
const src = (options) => ({ worker_group: 'g', input: 'i', events: 1000, slots: 12, current: 'auto', used: 'z', options, why: '', srcs: [] });

ok(P.recommendKey([opt({ matched: 0.8 })], 'z').failed === 'matched', 'failed matched');
ok(P.recommendKey([opt({ changing: true })], 'z').failed === 'changing', 'failed changing');
ok(P.recommendKey([opt({ flags: ['port'] })], 'z').failed === 'port', 'failed port');
ok(P.recommendKey([opt({ senders: 1, flags: ['one-name'] })], 'z').failed === 'one-name', 'failed one-name');
ok(P.recommendKey([opt()], 'z').failed === undefined, 'no failed when recommended');

const texts = [
  KS.verdictText(src([opt({ matched: 0.8, senders: 1, names: [{ value: 'a', events: 800 }] })])),
  KS.verdictText(src([opt({ changing: true })])),
  KS.verdictText(src([opt({ flags: ['port'] })])),
  KS.verdictText(src([opt({ senders: 1, flags: ['one-name'] })])),
];
ok(new Set(texts).size === 4, 'four distinct texts');
ok(texts[0].includes('names 800 of 1,000 events (80 %), all as `a`') && texts[0].includes('at least 95 %'), `matched text ${texts[0]}`);
ok(KS.verdictText(src([opt()])) === 'Recommended: `k`. It names 100 % of events with 50 names, and the same names come back every minute.', 'recommended text');

ok(KS.eachMinute(opt({ senders: 1, perSlot: 0.83 }), 12) === 'heard in 10 of 12 min', 'eachMinute one');
ok(KS.eachMinute(opt({ senders: 214, perSlot: 207.6 }), 12) === '≈ 208 of 214 names', 'eachMinute many');

const zeros = Array.from({ length: 9 }, (_, i) => opt({ rule: `z${i}`, matched: 0 }));
const nl = KS.nothingLine({ ...src([opt(), ...zeros]), used: 'z0' });
ok(nl.shown.length === 6 && nl.more === 2 && !nl.shown.includes('z0'), 'nothingLine');
ok(KS.nothingLine(src([opt()])) === undefined, 'nothingLine none');
// F3: whyUnnamed and splitSamples
const w = (rule, raw, fields = {}) => KS.whyUnnamed(rule, { raw, fields });
const csv = '1,2026/12/17 10:20:02,013201002345,TRAFFIC,drop';
ok(w('syslog', csv) === `No syslog header: the event starts with \`${csv.slice(0, 20)}\``, 'why syslog');
ok(w('field:hostname', 'x') === 'No field `hostname`', 'why field');
ok(w('kv:devname', 'a=1 b=2') === 'No `devname=` in the event', 'why kv');
ok(w('json:host', 'plain') === 'Not JSON', 'why not json');
ok(w('json:host', '{"x":1}') === 'No `host` in the JSON', 'why json key');
ok(w('field:hostname', 'x', { hostname: 'localhost' }) === '`localhost` is on the weak-name list', 'why weak');
ok(w('regex:(\\d+)', 'abc') === undefined && w('syslog', '<14>Dec 17 10:20:01 - x') === undefined, 'why undefined');

const sm = (h) => ({ raw: 'x', fields: h === undefined ? {} : { hostname: h } });
const smp = [sm('a'), sm('a'), sm('a'), sm('b'), sm('b'), sm('c'), sm('d'), sm(undefined), sm('localhost'), sm(undefined), sm(undefined)];
const sp = KS.splitSamples('field:hostname', smp);
ok(sp.total === 11 && sp.namedCount === 7 && sp.unnamedCount === 4, 'split counts');
ok(sp.named.map((n) => n.value).slice(0, 2).join() === 'a,b' && sp.named.length === 3 && new Set(sp.named.map((n) => n.value)).size === 3, 'split named top 3');
ok(sp.unnamed.length === 3 && sp.unnamed.every((u) => typeof u.why === 'string'), 'split unnamed');
// F6: the Sample events panel helpers.
const hs = KS.highlightSplit('<14>Dec 17 10:20:01 pan-fw-01 x', 'pan-fw-01');
ok(hs && hs.before === '<14>Dec 17 10:20:01 ' && hs.match === 'pan-fw-01' && hs.after === ' x', 'highlightSplit cuts around the name');
ok(KS.highlightSplit('abc', 'zz') === undefined && KS.highlightSplit('abc', '') === undefined, 'highlightSplit: no name in raw, no highlight');
ok(KS.nameLine('field:hostname', { value: 'fw-par-01', sample: { raw: 'no name here', fields: {} } }) === 'hostname = fw-par-01', 'nameLine: field value not in raw');
ok(KS.nameLine('field:hostname', { value: 'fw-par-01', sample: { raw: 'x fw-par-01 y', fields: {} } }) === undefined, 'nameLine: value in raw, no line');
const rec = { ...src([opt({ rule: 'a', matched: 0.5 }), opt({ rule: 'b', matched: 0.9 }), opt({ rule: 'c', matched: 0 })]) };
ok(KS.sampleKey(rec) === 'b' && KS.sampleKey(rec, 'a') === 'a', 'sampleKey: the selected key, else the one that names the most events');
ok(KS.sampleKey(src([opt({ matched: 0 })])) === undefined, 'sampleKey: no key names anything');
ok(KS.ofSample(16, 20) === '16 of 20 in this sample', 'column header: N of M in this sample');
// AC1: the demo source with no recommendation (in_pantraffic) opens with ≤ 3 named and ≤ 3 unnamed, the name highlighted.
const out3 = join(root, 'node_modules/.cache-pulse-test-ks-demo.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/demo.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out3, logLevel: 'silent',
  define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false' } });
const D = await import(out3);
const out4 = join(root, 'node_modules/.cache-pulse-test-ks-id.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/identity.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out4, logLevel: 'silent' });
const I = await import(out4);
const pr = D.probeResult();
const noRec = P.sourceKeys(pr.rows, pr.totals, {}, pr.names).find((s) => s.input === 'syslog:in_pantraffic');
ok(noRec && !noRec.recommended, 'demo in_pantraffic has no recommendation (its panel opens by default)');
const dk = noRec && KS.sampleKey(noRec);
const ds = dk && KS.splitSamples(dk, I.samplesFromCapture(D.demoCapture(noRec.input)));
ok(dk === 'syslog' && ds.named.length >= 1 && ds.named.length <= 3 && ds.unnamed.length >= 1 && ds.unnamed.length <= 3, `demo panel: ≤ 3 named and ≤ 3 unnamed (got ${ds?.named?.length}, ${ds?.unnamed?.length})`);
ok(ds && ds.named.every((e) => KS.highlightSplit(e.sample.raw, e.value)?.match === e.value), 'demo panel: each named event has its name highlighted');
if (fail) process.exit(1);
console.log('ok');
