// Spec 080 F4: Key Advisor and Check all sources pass the capture point; D14 probe samples.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import('esbuild');
const bundle = async (f, n) => {
  const out = join(root, `node_modules/.cache-pulse-test-${n}.mjs`);
  await esbuild.build({ entryPoints: [join(root, f)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
  return import(out);
};
const PS = await bundle('src/lib/packSources.ts', 'ap-packsources');
const P = await bundle('src/lib/keyProbe.ts', 'ap-keyprobe');
const SC = await bundle('src/lib/identityScan.ts', 'ap-scan');
const C = await bundle('src/lib/capture.ts', 'ap-capture');

/* Pack of a source: packInputKey `<type>:<pack>.<id>` → pack; a global input has none. */
assert.equal(PS.packOfInput(PS.packInputKey('syslog', 'pck-src-siemens-scalance', 'in_syslog')), 'pck-src-siemens-scalance');
assert.equal(PS.packOfInput('syslog:in_syslog'), undefined);
assert.equal(PS.packOfInput('http:my-pack.in.http'), 'my-pack');
assert.deepEqual(PS.capturePointOf('syslog:p.s'), { pack: 'p', level: 2 });
assert.deepEqual(PS.capturePointOf('syslog:s'), {});
// The Advisor's capture body: after the pack for a pack source, today's body for a global one.
// Level 2 (080 T0-2: level 1 with __srcPack returns nothing); Pulse's own pulse.* rows are left out there.
assert.equal(C.captureBody('syslog:p.s', { point: PS.capturePointOf('syslog:p.s') }).filter, `__inputId === "syslog:p.s" && __srcPack === "p" && !String(_metric).startsWith('pulse.')`);
assert.equal(C.captureBody('syslog:p.s', { point: PS.capturePointOf('syslog:p.s') }).level, 2);
assert.equal(C.captureBody('syslog:s', { point: PS.capturePointOf('syslog:s') }).filter, '__inputId === "syslog:s"');

/* D14 probe-sample rows (pulse.keysample: raw events, own fields at top level). */
const row = {
  _time: 1700000000, _metric: 'pulse.keysample', _value: 1, worker_group: 'wg-prod', input: 'syslog:p.s',
  _raw: '<134>1 2026-12-14T10:00:00Z plc-0042 app - - {"host":"plc-0042"}', host: '10.1.2.3', appname: 'app',
  meta: { a: 1 }, src_ip: '10.1.2.3',
};
const s = P.sampleFromProbeRow(row);
assert.ok(s.raw.length > 0 && s.raw.includes('plc-0042'));
assert.deepEqual(s.fields, { host: '10.1.2.3', appname: 'app', meta: '{"a":1}' });
assert.equal(s.src_ip, '10.1.2.3');
// Old sample columns are still read when a row has them.
const old = P.sampleFromProbeRow({ raw_sample: 'x y', fields_json: '{"host":"h1"}', src_ip: '1.2.3.4', worker_group: 'g', input: 'i' });
assert.deepEqual(old, { raw: 'x y', fields: { host: 'h1' }, src_ip: '1.2.3.4' });
// __srcIpPort gives the IP when src_ip is not a column.
assert.equal(P.sampleFromProbeRow({ _raw: 'a', __srcIpPort: '10.0.0.9:5514' }).src_ip, '10.0.0.9');
assert.equal(P.sampleFromProbeRow({ _raw: 'a', __srcIpPort: '10.0.0.9:5514' }).fields.__srcIpPort, undefined);

/* D14 message names the pack. */
assert.equal(P.noAfterPackText('pck-a'), "Pulse can't sample this source after pack pck-a. Measure keys (5 min) to get samples from where Pulse runs.");
assert.equal(P.sourceSending([{ state: 'ok' }]), true);
assert.equal(P.sourceSending([{ state: 'missing' }, { state: 'muted' }]), false);
assert.equal(P.sourceSending([]), false);

/* Check all sources: captures at the point and passes { pack, sending } to keyVerdict. */
const bodies = [];
globalThis.window = { CRIBL_API_URL: 'https://x/api/v1' };
globalThis.fetch = async (url, init) => { bodies.push({ url, method: init.method, body: JSON.parse(init.body) }); return { ok: true, body: null }; };
const res = await SC.scanSources([
  { id: 'a', group: 'g', input: 'syslog:p.s', spec: 'auto', point: { pack: 'p' }, sending: true },
  { id: 'b', group: 'g', input: 'syslog:s', spec: 'auto', point: {}, sending: true },
  { id: 'c', group: 'g', input: 'syslog:q.s', spec: 'auto', point: { pack: 'q' }, sending: false },
], { concurrency: 1, durationS: 10 });
const byInput = Object.fromEntries(bodies.map((b) => [b.body.filter.match(/"([^"]+)"/)[1], b.body.filter]));
assert.equal(byInput['syslog:p.s'], '__inputId === "syslog:p.s" && __srcPack === "p"');
assert.equal(byInput['syslog:s'], '__inputId === "syslog:s"');
assert.ok(bodies.every((b) => b.method === 'POST' && b.url.endsWith('/m/g/system/capture')));
assert.equal(res.get('a').verdict.status, 'measure');
assert.equal(res.get('b').verdict.status, 'none');
assert.equal(res.get('c').verdict.status, 'none');

/* The page: Advisor passes the point, D14 never captures before the pack, Check shows Measure keys. */
const page = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8') + readFileSync(join(root, 'src/components/KeyRuleEditor.tsx'), 'utf8');
assert.ok(/captureEvents\(src\.group, src\.input, opts/.test(page) && /durationS: 10, maxEvents: 100, point \}/.test(page) && /durationS: 25, maxEvents: 100, point \}/.test(page), 'Advisor capture passes point');
assert.ok(!/before:\s*true/.test(page), 'no before-pack capture in the Advisor');
assert.ok(/if \(srcPack && sending\) \{ await loadProbeSamples/.test(page), 'empty after-pack capture of a sending source reads probe samples');
assert.ok(/probeSamplesQuery\(settings\.dataset, src\.input/.test(page) && /rows\.map\(sampleFromProbeRow\)/.test(page));
assert.ok(/noAfterPackText\(pack\)/.test(page));
assert.ok(/case 'measure': return <Tag[^>]*>Measure keys<\/Tag>/.test(page), "Check cell shows 'Measure keys'");
assert.ok(/keyVerdict\(s\.spec, samples, \{ pack: s\.point\.pack, sending: s\.sending \}\)/.test(page), 'demo Check passes ctx');
console.log('ok advisor-point');
