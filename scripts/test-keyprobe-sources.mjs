// Spec 080 F2: sourceKeys, recommendKey, sendersAfter, captureMismatch on the read-only fixtures.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FX = join(root, 'scripts/fixtures/080');
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log(`FAIL ${m}`); } };

const esbuild = await import('esbuild');
const bundle = async (f, n) => {
  const out = join(root, `node_modules/.cache-pulse-test-${n}.mjs`);
  await esbuild.build({ entryPoints: [join(root, f)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
  return import(out);
};
const P = await bundle('src/lib/keyProbe.ts', 'kps');
const I = await bundle('src/lib/identity.ts', 'kps-identity');
const fx = JSON.parse(readFileSync(join(FX, 'probe-pack-sources.json'), 'utf8'));
const ndjson = (f) => readFileSync(join(FX, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

const sk = P.sourceKeys(fx.rows, fx.totals, fx.keys);
const S = (n) => sk.find((x) => x.input.includes(n));
const O = (n, r) => S(n)?.options.find((o) => o.rule === r);
ok(sk.length === 7 && sk.every((s, i) => !i || sk[i - 1].events >= s.events), '7 sources by events desc');
ok(S('scalance').recommended === 'json:host' && O('scalance', 'json:host').senders === 212, 'scalance');
ok(O('scalance', 'ip').changing && O('scalance', 'ip').flags.includes('ip') && O('scalance', 'ip').flags.includes('port'), 'scalance ip');
ok(O('scalance', 'host').matched === 0 && O('scalance', 'syslog').matched === 0, 'unprobed rules matched 0');
ok(S('aruba').recommended === undefined && /Key Advisor/.test(S('aruba').why), 'aruba');
ok(S('forescout').recommended === 'json:host' && S('forescout').options.find((o) => o.rule === 'kv:dvchost') === undefined ? true : S('forescout').recommended === 'json:host', 'forescout');
ok(S('thales').recommended === 'json:host' && O('thales', 'json:host').senders === 4, 'thales');
ok(S('checkpoint').recommended === 'ip' && S('skyhigh').recommended === 'ip', 'ip wins when used today');
ok(O('in_syslog_new', 'ip').changing === false, 'slots < 3 never changing');

const six = sk.filter((s) => !s.input.includes('in_syslog_new'));
const choice = Object.fromEntries(six.map((s) => [s.input, s.recommended ?? s.used]));
const sa = P.sendersAfter(six, choice);
ok(sa.before === 7133 && sa.after === 2233, `sendersAfter ${JSON.stringify(sa)}`);

const before = I.samplesFromCapture(ndjson('capture-scalance-before.ndjson'));
const after = I.samplesFromCapture(ndjson('capture-scalance-after.ndjson'));
const mm = P.captureMismatch(before, S('scalance').options);
ok(mm && mm.rule === 'host' && mm.capture === 1 && mm.probe === 0, `mismatch before ${JSON.stringify(mm)}`);
ok(P.captureMismatch(after, S('scalance').options) === undefined, 'mismatch after');
ok(after.length === 20 && after.every((s) => /^plc-/.test(I.resolve({ ...s.fields, _raw: s.raw, src_ip: s.src_ip }, 'json:host').asset)), 'resolve json:host');

if (fail) process.exit(1);
console.log('ok keyprobe-sources');
