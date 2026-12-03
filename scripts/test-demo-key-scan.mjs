// Spec 072 F5: demo relay and better-key sample sources (src/lib/demo.ts).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-dks-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'),
  [join(root, src), '--bundle', '--format=esm', `--outfile=${join(tmp, out)}`], { stdio: 'pipe' });
build('src/lib/demo.ts', 'demo.mjs');
build('src/lib/identity.ts', 'identity.mjs');

const D = await import(join(tmp, 'demo.mjs'));
const I = await import(join(tmp, 'identity.mjs'));

const toSample = (r) => ({
  raw: String(r.raw_sample ?? ''),
  fields: JSON.parse(r.fields_json),
  src_ip: r.src_ip ?? '',
});

assert.ok(Array.isArray(D.sampleInputs()), 'sampleInputs() returns an array');
assert.ok(D.sampleInputs().includes(D.DEMO_RELAY_INPUT), 'sampleInputs includes relay input');
assert.ok(D.sampleInputs().includes(D.DEMO_BETTER_INPUT), 'sampleInputs includes better-key input');

for (const id of D.sampleInputs()) {
  const rows = D.samples(id);
  assert.ok(rows?.length > 0, `samples(${id}) is non-empty`);
}

const relayRows = D.samples(D.DEMO_RELAY_INPUT).map(toSample);
const relay = I.keyVerdict('auto', relayRows);
assert.equal(relay.status, 'relay');
assert.equal(relay.best?.spec, 'kv:devname');
assert.ok(relayRows.length > new Set(relayRows.map((s) => s.fields.host)).size, 'relay has more events than distinct hosts');

const devSet = new Set(relayRows.map((s) => {
  const m = s.raw.match(/devname="([^"]+)"/);
  return m?.[1];
}));
assert.ok(devSet.size >= 2, 'relay has at least two device names');
assert.ok([...devSet].every((n) => !I.isIpShaped(n)), 'relay device names are not IP-shaped');

const betterRows = D.samples(D.DEMO_BETTER_INPUT).map(toSample);
const better = I.keyVerdict('auto', betterRows);
assert.equal(better.status, 'better');
assert.equal(better.best?.spec, 'kv:dvchost');
const dvchostCount = new Set(betterRows.map((s) => {
  const m = s.raw.match(/dvchost=([^\s|]+)/);
  return m?.[1];
})).size;
assert.ok(betterRows.length > dvchostCount, 'better has more events than devices');

// Check all sources scores each watched input with its saved key, on that input's own events.
// The old samples() fallback handed every other input the same sw-par-acc syslog lines, so
// tcp:in_pan_traffic (csv:2 | ip) and tcp:in_fortigate (kv:devname | ip) came back Better key,
// and http:in_iot (none) came back OK, without a PAN serial or a devname= in the raw line.
const entities = D.entities();
const keyIdOf = (input) => input.split(':').slice(0, 2).join(':');
const keyFor = (keys, input) => keys[input] ?? keys[keyIdOf(input)] ?? keys[input.split(':')[1] ?? ''] ?? 'auto';
const saved = D.keys();
const groupOf = new Map(entities.map((e) => [e.input, e.worker_group]));
const fleetInputs = [...groupOf.keys()];
const listed = new Set(D.sampleInputs());

const verdictFor = (input) => {
  const spec = keyFor(saved[groupOf.get(input)] ?? {}, input);
  const rows = D.samples(input).map(toSample);
  return { spec, rows, v: I.keyVerdict(spec, rows) };
};

for (const input of fleetInputs) {
  const rows = D.samples(input);
  if (rows.length) assert.ok(listed.has(input), `samples(${input}) has rows, so sampleInputs() must list that source`);
  else assert.ok(!listed.has(input), `sampleInputs() lists ${input} but samples() is empty`);
  if (input !== 'syslog:in_syslog:tcp') {
    assert.ok(rows.every((r) => !String(r.raw_sample).includes('sw-par-acc-')),
      `${input} is not scored on syslog:in_syslog:tcp's sw-par-acc events`);
  }
}

const syslog = verdictFor('syslog:in_syslog:tcp');
assert.equal(syslog.spec, 'auto');
assert.ok(syslog.rows.some((r) => r.raw.includes('sw-par-acc-')), 'syslog source keeps its own switch events');
assert.equal(syslog.v.status, 'ok', 'named switch hosts on their own source are OK');

const pan = verdictFor('tcp:in_pan_traffic');
assert.equal(pan.spec, 'csv:2 | ip');
assert.ok(pan.rows.length > 0 && pan.rows.every((r) => /007200001234|007200001377/.test(r.raw)), 'PAN samples carry that source\'s serials');
assert.equal(pan.v.status, 'ok', 'csv:2 | ip on PAN events is OK, not Better key from foreign syslog');

const fgt = verdictFor('tcp:in_fortigate');
assert.equal(fgt.spec, 'kv:devname | ip');
assert.ok(fgt.rows.some((r) => r.raw.includes('devname="FGT-LYS-01"')) && fgt.rows.some((r) => r.raw.includes('devname="FGT-LYS-02"')),
  'FortiGate samples carry that source\'s devname=');
assert.equal(fgt.v.status, 'ok', 'kv:devname | ip on FortiGate events is OK, not Better key from foreign syslog');

const datagen = verdictFor('datagen:pantraffic');
assert.equal(datagen.spec, 'auto');
const datagenHealth = I.sourceIdentity(entities.filter((e) => e.input === 'datagen:pantraffic').map((e) => ({ asset: e.asset, key_src: e.key_src })));
assert.equal(datagenHealth.health, 'weak', 'datagen:pantraffic stays Unreliable on the Identity badge');
assert.equal(datagen.v.status, 'better', 'auto on PAN rows (localhost host, real serials) is Better key, not OK');
assert.ok(datagen.rows.every((r) => r.src_ip && !I.isIpShaped(r.fields.host)), 'PAN src_ip is the event\'s own address; host stays the weak localhost');
const ranked = I.candidates(datagen.rows);
assert.equal(ranked.find((c) => c.spec === 'csv:2')?.score, ranked[0]?.score, 'PAN advisor still proposes CSV column 3');

const iot = verdictFor('http:in_iot:cribl');
assert.equal(iot.spec, 'none');
assert.equal(iot.rows.length, 0, 'iot has no foreign events to score');
assert.equal(iot.v.status, 'none', 'keyed none is not OK from another source\'s syslog lines');

const hec = verdictFor('http:in_splunk_hec:cribl');
assert.equal(hec.rows.length, 0);
assert.equal(hec.v.status, 'none');

const relayEnt = entities.filter((e) => e.input === D.DEMO_RELAY_INPUT);
const betterEnt = entities.filter((e) => e.input === D.DEMO_BETTER_INPUT);
assert.ok(relayEnt.length >= 1, 'relay input appears on entities');
assert.ok(betterEnt.length >= 2, 'better input appears on entities');
assert.ok(relayEnt.every((e) => e.key_src === 'host' && I.isIpShaped(e.asset)), 'relay entities are IP hosts');
assert.ok(betterEnt.every((e) => e.key_src === 'host' && I.isIpShaped(e.asset)), 'better entities are IP hosts');

// demo-guidance health statuses still present (no regression from new entities)
build('src/lib/health.ts', 'health.mjs');
const health = await import(join(tmp, 'health.mjs'));
const now = Date.parse('2026-11-26T10:00:00Z');
const rows = health.healthChecks(D.demoHealthInput(now));
for (const s of ['ok', 'warn', 'fail', 'unknown']) {
  assert.ok(rows.some((r) => r.status === s), `demo health still has ${s}`);
}

console.log('demo-key-scan tests ok');