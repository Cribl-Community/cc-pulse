// Spec 070 F3: senderLabel, matchesSender, nameConflict, parseNamesCsv (src/lib/senderNames.ts).
// Run: node scripts/test-sender-names.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-sender-names-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const out = join(tmp, 'senderNames.mjs');
await esbuild.build({
  entryPoints: [join(root, 'src/lib/senderNames.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: out,
  logLevel: 'silent',
  define: {
    'import.meta.env.BASE_URL': '"/"',
    'import.meta.env.DEV': 'false',
    __APP_ID__: JSON.stringify(pkg.name),
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
});
const N = await import(out);

let fail = 0;
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ok = (cond, msg) => {
  console.log(`${cond ? '✔' : '✘'} ${msg}`);
  if (!cond) fail++;
};

const inv2 = { 'ntp-01': { name: 'ntp-paris-01' }, plain: {} };
ok(eq(N.senderLabel('ntp-01', inv2), { label: 'ntp-paris-01', received: 'ntp-01' }), 'senderLabel with display name');
ok(eq(N.senderLabel('plain', inv2), { label: 'plain' }), 'senderLabel plain');
ok(eq(N.senderLabel('unknown', inv2), { label: 'unknown' }), 'senderLabel unknown');

const sameKey = { 'fw-01': { name: 'fw-01' } };
ok(eq(N.senderLabel('fw-01', sameKey), { label: 'fw-01' }), 'senderLabel omits received when display equals key');
ok(N.senderPlain('fw-01', sameKey) === 'fw-01', 'senderPlain omits parentheses when display equals key');

ok(N.matchesSender('PARIS', 'ntp-01', inv2), 'matchesSender PARIS');
ok(N.matchesSender('ntp-0', 'ntp-01', inv2), 'matchesSender received substring');
ok(!N.matchesSender('zzz', 'ntp-01', inv2), 'matchesSender no match');

const inv3 = { a: { name: 'fw' } };
const seen = [
  { asset: 'a', input: 'syslog:s1' },
  { asset: 'b', input: 'syslog:s1' },
  { asset: 'c', input: 'syslog:s2' },
];
const c1 = N.nameConflict(inv3, seen, 'b', 'FW');
ok(typeof c1 === 'string' && c1.includes('a') && c1.includes('syslog:s1') && c1.includes("To watch them as one sender, change the source's key."), 'nameConflict same input');
ok(N.nameConflict(inv3, seen, 'c', 'fw') === null, 'nameConflict other input');
ok(N.nameConflict(inv3, seen, 'a', 'fw') === null, 'nameConflict own name');

const csv = ['received,name', '10.1.2.3,fw-01', '', '10.1.2.4,', `x,${'y'.repeat(81)}`, 'bad', '10.1.2.5,fw-01', 'ghost,g1'].join('\n');
const seen4 = ['10.1.2.3', '10.1.2.4', '10.1.2.5'].map((asset) => ({ asset, input: 'syslog:s' }));
const p = N.parseNamesCsv(csv, {}, seen4);
ok(eq(p.rows, [{ asset: '10.1.2.3', name: 'fw-01', notSeen: false }, { asset: 'ghost', name: 'g1', notSeen: true }]), 'parseNamesCsv rows');
const errs = Object.fromEntries(p.errors.map((e) => [e.line, e.reason]));
ok(errs[4] === 'empty' && errs[5] === 'too long' && errs[6] === 'bad line' && String(errs[7] ?? '').startsWith('duplicate on syslog:s') && Object.keys(errs).length === 4, 'parseNamesCsv errors');

process.exit(fail ? 1 : 0);