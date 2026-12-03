// T1: creating an HA cluster resolves each Members token to a fleet received name.
// A display name must not become an inventory key. A token that matches no sender
// or more than one refuses the save and is named in the error.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-t1-'));
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const pol = strip(readFileSync(join(root, 'src/pages/Policies.tsx'), 'utf8'));
const create = pol.slice(pol.indexOf('const create = () => {'), pol.indexOf('return (<>', pol.indexOf('const create = () => {')));
ok(/resolveClusterMembers\(members,\s*fleet,\s*inventory\)/.test(create), 'create resolves each member against the fleet');
ok(/clusterMemberError\(rejected\)/.test(create), 'a refused save names the bad tokens');
ok(/if \(rejected\.length\)[\s\S]*return;[\s\S]*list\.forEach\(\(a\) => \{ inv\[a\] = \{ \.\.\.inv\[a\], cluster: name \}/.test(create), 'rejection returns before any inventory write, and the key is the resolved name');
ok(!/members\.split\(/.test(create), 'create does not write the raw split tokens');
ok(/void persist\(inv,/.test(create), 'a resolved cluster still persists');

const esbuild = await import('esbuild');
const out = join(tmp, 'names.mjs');
await esbuild.build({
  entryPoints: [join(root, 'src/lib/senderNames.ts')],
  bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent',
});
const { resolveClusterMembers, clusterMemberError } = await import(out);

const fleet = [
  { asset: 'ntp-01' },
  { asset: '10.1.2.4' },
  { asset: '10.9.9.9' },
  { asset: 'plain' },
  { asset: 'edge-a' },
  { asset: '10.0.0.8' },
];
const inv = {
  'ntp-01': { name: 'ntp-paris-01', team: 'net' },
  '10.1.2.4': { name: 'fw-paris-01' },
  '10.9.9.9': { name: 'fw-paris-01' },
  '007200001234': { name: 'PA-3260-PAR-A' },
  plain: {},
  'edge-a': {},
  '10.0.0.8': { name: 'edge-a' },
};

const apply = (raw, members, name) => {
  const next = { ...raw };
  members.forEach((a) => { next[a] = { ...next[a], cluster: name }; });
  return next;
};

const named = resolveClusterMembers('ntp-paris-01, plain', fleet, inv);
ok(named.rejected.length === 0 && named.members.join() === 'ntp-01,plain', 'a display name and a received name both resolve to received names');
const written = apply(inv, named.members, 'edge');
ok(written['ntp-01'].cluster === 'edge' && written['ntp-01'].team === 'net', 'the received name keeps its inventory row and gains the cluster');
ok(written.plain.cluster === 'edge', 'a sender with no display name is stored under its received name');
ok(written['ntp-paris-01'] === undefined, 'the display name is not an inventory key');

ok(resolveClusterMembers('NTP-PARIS-01 ntp-01', fleet, inv).members.join() === 'ntp-01', 'display and received of one sender collapse to one received name');
ok(resolveClusterMembers('NTP-01', fleet, inv).members.join() === 'ntp-01', 'a received name matches case-insensitively');
ok(resolveClusterMembers('ntp-0', fleet, inv).members.join() === 'ntp-01', 'a unique substring matches one sender');
ok(resolveClusterMembers('edge-a', fleet, inv).members.join() === 'edge-a', 'an exact received name wins over another sender\'s display name');
ok(resolveClusterMembers('10.1.2.4', fleet, inv).members.join() === '10.1.2.4', 'an exact received name is used even when that sender shares a display name');

const ambiguous = resolveClusterMembers('fw-paris-01, paris', fleet, inv);
ok(ambiguous.members.length === 0, 'an ambiguous token resolves to no received name');
ok(ambiguous.rejected.map((r) => `${r.token}:${r.reason}`).join() === 'fw-paris-01:many,paris:many', 'a shared display name and a shared substring match more than one sender');

const missing = resolveClusterMembers('ntp-paris-01, ghost, PA-3260-PAR-A', fleet, inv);
ok(missing.members.join() === 'ntp-01', 'a good member still resolves when another token is refused');
ok(!missing.members.includes('ghost') && !missing.members.includes('ntp-paris-01') && !missing.members.includes('PA-3260-PAR-A'), 'a display name, an unknown token, and an inventory-only name are not keys');
ok(missing.rejected.map((r) => `${r.token}:${r.reason}`).join() === 'ghost:none,PA-3260-PAR-A:none', 'an unknown token and an inventory-only name match no fleet sender');
const msg = clusterMemberError(missing.rejected);
ok(msg === 'ghost matches no sender. PA-3260-PAR-A matches no sender.', 'the refusal names each token that matches no sender');
ok(clusterMemberError(ambiguous.rejected) === 'fw-paris-01 matches more than one sender. paris matches more than one sender.', 'the refusal names each token that matches more than one sender');

// The page returns before persist when any token is rejected, so a good member is not written either.
const refused = missing.rejected.length ? inv : apply(inv, missing.members, 'edge');
ok(refused === inv && refused['ntp-paris-01'] === undefined && refused.ghost === undefined, 'a refused save leaves inventory unchanged and adds no phantom key');

const empty = resolveClusterMembers('  ,  ', fleet, inv);
ok(empty.members.length === 0 && empty.rejected.length === 0, 'a blank Members field resolves to nothing');

if (fail) process.exit(1);
console.log('cluster-members: ok');
