// Spec 072 F2: keyVerdict and the local D5 renamed count (src/lib/identity.ts).
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-kv-'));
const out = join(tmp, 'identity.mjs');
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/lib/identity.ts'), '--bundle', '--format=esm', `--outfile=${out}`,
], { stdio: 'pipe' });
const I = await import(out);

const fix = (name) => JSON.parse(readFileSync(join(root, 'scripts/fixtures/072', `${name}.json`), 'utf8'));

assert.deepEqual([...I.AUTO], [
  'host', 'field:hostname', 'field:host.name', 'field:hostName', 'field:ComputerName', 'field:Computer',
  'field:computer_name', 'field:device_name', 'field:dvchost', 'field:devname', 'field:agent.hostname', 'syslog',
  'kv:devname', 'kv:dvchost', 'ip',
]);
assert.equal(I.AUTO.includes('host-name'), false);
assert.equal(I.applyRule('host-name', { host: 'web-01', _raw: 'devname=fw-a' }), '');

const shape = (v) => {
  assert.ok(v.why && typeof v.why === 'string');
  assert.equal(typeof v.current.distinct, 'number');
  assert.equal(typeof v.current.ipShare, 'number');
  assert.equal(typeof v.renamed, 'number');
  assert.ok(['ok', 'better', 'relay', 'none'].includes(v.status));
  if (v.best) {
    for (const k of ['spec', 'label', 'coverage', 'distinct', 'examples', 'score', 'note']) assert.ok(k in v.best);
    assert.ok(Array.isArray(v.best.examples));
  }
};

const empty = I.keyVerdict('auto', []);
assert.equal(empty.status, 'none');
assert.equal(empty.current.distinct, 0);
assert.equal(empty.current.ipShare, 0);
assert.equal(empty.renamed, 0);
assert.equal(empty.best, undefined);
assert.equal(Object.hasOwn(empty, 'best'), false);
shape(empty);
assert.equal(I.keyVerdict('host', []).status, 'none');

const relay = I.keyVerdict('auto', fix('relay'));
assert.equal(relay.status, 'relay');
assert.equal(relay.best.spec, 'kv:devname');
assert.equal(relay.renamed, 1);
assert.equal(relay.current.distinct, 1);
assert.equal(relay.current.ipShare, 1);
shape(relay);

const per = I.keyVerdict('auto', fix('ip-per-device'));
assert.equal(per.status, 'better');
assert.equal(per.best.spec, 'kv:dvchost');
assert.equal(per.renamed, 12);
assert.ok(per.current.ipShare >= 0.5);
shape(per);

const named = I.keyVerdict('auto', fix('named'));
assert.equal(named.status, 'ok');
assert.equal(named.renamed, 0);
assert.equal(named.current.ipShare, 0);
shape(named);

const only = I.keyVerdict('auto', fix('ip-only'));
assert.equal(only.status, 'ok');
assert.equal(only.renamed, 0);
shape(only);

const explicit = I.keyVerdict('host', fix('relay'));
assert.equal(explicit.renamed, 0);
assert.equal(explicit.status, 'relay');

// Same current IP on two samples. Only the later one has devname, so D5 renames that sample.
// The asset still counts: renamed is distinct current assets with at least one differing sample.
const later = I.keyVerdict('auto', [
  { raw: 'seq=1 msg=ok', fields: { host: '10.9.9.9' }, src_ip: '10.9.9.9' },
  { raw: 'devname=fw-a seq=2', fields: { host: '10.9.9.9' }, src_ip: '10.9.9.9' },
]);
assert.equal(later.renamed, 1);

const earlier = I.keyVerdict('auto', [
  { raw: 'devname=fw-a seq=2', fields: { host: '10.9.9.9' }, src_ip: '10.9.9.9' },
  { raw: 'seq=1 msg=ok', fields: { host: '10.9.9.9' }, src_ip: '10.9.9.9' },
]);
assert.equal(earlier.renamed, 1);

// Two devnames behind one IP is still one current asset.
const split = I.keyVerdict('auto', [
  { raw: 'devname=fw-a', fields: { host: '10.9.9.9' }, src_ip: '10.9.9.9' },
  { raw: 'devname=fw-b', fields: { host: '10.9.9.9' }, src_ip: '10.9.9.9' },
]);
assert.equal(split.renamed, 1);

// A named host is unchanged; a second asset renames on a later sample only.
const mixed = I.keyVerdict('auto', [
  { raw: 'seq=1', fields: { host: 'web-01' }, src_ip: '10.0.0.1' },
  { raw: 'seq=2', fields: { host: '10.9.9.9' }, src_ip: '10.9.9.9' },
  { raw: 'devname=fw-a', fields: { host: '10.9.9.9' }, src_ip: '10.9.9.9' },
]);
assert.equal(mixed.renamed, 1);

const both = I.keyVerdict('auto', [
  { raw: 'devname=fw-a', fields: { host: '10.0.0.1' }, src_ip: '10.0.0.1' },
  { raw: 'devname=fw-b', fields: { host: '10.0.0.2' }, src_ip: '10.0.0.2' },
]);
assert.equal(both.renamed, 2);

// host-name keeps a real hostname, so a different devname does not rename.
const hostWins = I.keyVerdict('auto', [
  { raw: 'devname=fw-a', fields: { host: 'web-01' }, src_ip: '10.0.0.1' },
]);
assert.equal(hostWins.renamed, 0);

// host-name skips an IP. With nothing else, the later host rule keeps that IP (not the source IP).
const hostFallback = I.keyVerdict('auto', [
  { raw: 'hello', fields: { host: '10.1.2.3' }, src_ip: '10.9.9.9' },
]);
assert.equal(hostFallback.renamed, 0);

// kv:dvchost is on the local chain, ahead of the IP-accepting host rule.
const dvc = I.keyVerdict('auto', [
  { raw: 'CEF:0|V|F|1|1|c|1|dvchost=fw-lyon-01 act=allow', fields: { host: '10.0.0.1' }, src_ip: '10.0.0.1' },
]);
assert.equal(dvc.renamed, 1);

// Best is scored from every extracted value, not the four examples. The first four devnames are
// IPs; two later names still make this a relay.
const buried = [];
for (const ip of ['10.1.1.1', '10.1.1.2', '10.1.1.3', '10.1.1.4']) {
  buried.push({ raw: `devname=${ip}`, fields: { host: '10.9.9.9' }, src_ip: '10.9.9.9' });
}
buried.push({ raw: 'devname=fw-a1', fields: { host: '10.9.9.9' }, src_ip: '10.9.9.9' });
buried.push({ raw: 'devname=fw-b2', fields: { host: '10.9.9.9' }, src_ip: '10.9.9.9' });
buried.push({ raw: 'devname=fw-a1', fields: { host: '10.9.9.9' }, src_ip: '10.9.9.9' });
buried.push({ raw: 'devname=fw-b2', fields: { host: '10.9.9.9' }, src_ip: '10.9.9.9' });
const buriedV = I.keyVerdict('auto', buried);
assert.equal(buriedV.status, 'relay');
assert.equal(buriedV.best.spec, 'kv:devname');
assert.equal(buriedV.renamed, 1);

// Two current IPs, so not a relay. The alternative names score under host, so not better.
const weaker = [];
for (let i = 0; i < 4; i++) {
  weaker.push({ raw: `foo=name-a n=${i}`, fields: { host: '10.0.0.1' }, src_ip: '10.0.0.1' });
  weaker.push({ raw: `foo=name-b n=${i}`, fields: { host: '10.0.0.2' }, src_ip: '10.0.0.2' });
}
const weakerV = I.keyVerdict('host', weaker);
assert.equal(weakerV.status, 'ok');
assert.equal(weakerV.current.distinct, 2);
assert.equal(weakerV.current.ipShare, 1);
assert.ok(weakerV.best);
assert.notEqual(weakerV.best.spec, 'host');
assert.equal(weakerV.renamed, 0);

// A spec absent from candidates() (auto) still yields better when the other gates pass.
assert.equal(per.status, 'better');

// R5: n <= 6 and digit-less device names. The single-value penalty used to wait
// for n > 6, so one NAT address scored the same 85 as kv:devname (hostShape
// needs a digit). host is inserted first, the sort kept it, and the verdict was OK.
const shortRelay = (n, names) => Array.from({ length: n }, (_, i) => ({
  raw: `devname=${names[i % names.length]}`,
  fields: { host: '10.1.2.3' },
  src_ip: '10.1.2.3',
}));
for (const [n, names] of [[2, ['edge-a', 'edge-b']], [6, ['paris-fw-a', 'paris-fw-b']]]) {
  const rows = shortRelay(n, names);
  const v = I.keyVerdict('auto', rows);
  assert.equal(v.status, 'relay', `n=${n} digit-less relay`);
  assert.equal(v.best.spec, 'kv:devname', `n=${n} best spec`);
  assert.equal(v.renamed, 1, `n=${n} renamed`);
  assert.ok(v.best.examples.every((name) => !/\d/.test(name)), `n=${n} names have no digit`);
  const ranked = I.candidates(rows);
  const hostScore = ranked.find((c) => c.spec === 'host')?.score;
  const devScore = ranked.find((c) => c.spec === 'kv:devname')?.score;
  assert.ok(devScore > hostScore, `n=${n} devname outscores the single IP (dev ${devScore}, host ${hostScore})`);
  assert.equal(I.keyVerdict('host', rows).status, 'relay', `n=${n} explicit host is still a relay`);
  assert.equal(I.keyVerdict('host', rows).renamed, 0, `n=${n} renamed stays 0 off auto`);
}
// The same shape with a digit in the name, and a short capture with nothing but the IP.
const digitRelay = I.keyVerdict('auto', shortRelay(2, ['edge-a1', 'edge-b2']));
assert.equal(digitRelay.status, 'relay');
assert.equal(digitRelay.best.spec, 'kv:devname');
const ipOnlyShort = I.keyVerdict('auto', [
  { raw: 'hello world seq=0', fields: { host: '10.1.2.3' }, src_ip: '10.1.2.3' },
  { raw: 'hello world seq=1', fields: { host: '10.1.2.3' }, src_ip: '10.1.2.3' },
]);
assert.equal(ipOnlyShort.status, 'ok');
assert.equal(ipOnlyShort.renamed, 0);

console.log('test-key-verdict: ok');
