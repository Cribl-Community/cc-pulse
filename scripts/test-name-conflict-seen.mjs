// T10: nameConflict must refuse a display name already used on the same source when the sender
// being edited is gone-quiet or an orphan (no row in the live fleet). Overview lists ntp-01 as late
// so the demo name ntp-paris-01 shows up. Run: node scripts/test-name-conflict-seen.mjs
import { readFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-name-conflict-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const define = {
  'import.meta.env.BASE_URL': '"/"',
  'import.meta.env.DEV': 'false',
  __APP_ID__: JSON.stringify(pkg.name),
  __APP_VERSION__: JSON.stringify(pkg.version),
};
const bundle = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({
    entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'silent', define,
  });
  return import(out);
};

const N = await bundle('src/lib/senderNames.ts', 'names');
const D = await bundle('src/lib/demo.ts', 'demo');
const M = await bundle('src/lib/model.ts', 'model');

let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const KEY = "To watch them as one sender, change the source's key.";

const inv = { a: { name: 'fw' } };
const live = [{ asset: 'a', input: 'syslog:s1' }, { asset: 'b', input: 'syslog:s2' }];
const quiet = [{ asset: 'old', input: 'syslog:s1' }];
const seen = N.knownSeen(live, quiet, {});

ok(seen.some((s) => s.asset === 'old' && s.input === 'syslog:s1') && seen.some((s) => s.asset === 'a' && s.input === 'syslog:s1'),
  'knownSeen keeps live entities and gone-quiet rows');

const onSame = N.nameConflict(inv, seen, 'old', 'FW');
ok(typeof onSame === 'string' && onSame.includes('a') && onSame.includes('syslog:s1') && onSame.includes(KEY),
  'a gone-quiet sender cannot take a display name already used on its source');

const otherQuiet = N.knownSeen(live, [{ asset: 'old', input: 'syslog:s2' }], {});
ok(N.nameConflict(inv, otherQuiet, 'old', 'fw') === null, 'the same name on a different known input is still allowed');

ok(N.nameConflict(inv, live, 'b', 'fw') === null && N.nameConflict(inv, live, 'a', 'fw') === null,
  'a live sender on another input, and a sender keeping its own name, are not conflicts');

const orphan = N.nameConflict(inv, live, 'ghost', 'fw');
ok(typeof orphan === 'string' && orphan.includes('a') && orphan.includes('syslog:s1') && orphan.includes(KEY),
  'an orphan with no known input is refused a name already used on any source');

const stored = { a: { name: 'fw' }, quiet: { input: 'syslog:s2' } };
const fromInv = N.knownSeen([], [], stored);
ok(fromInv.some((s) => s.asset === 'quiet' && s.input === 'syslog:s2'), 'knownSeen reads an inventory row\'s last input');
ok(N.nameConflict(stored, fromInv, 'quiet', 'fw') === null, 'a stored input on another source does not collide');
ok(typeof N.nameConflict({ a: { name: 'fw', input: 'syslog:s1' }, lone: {} }, N.knownSeen([], [], { a: { name: 'fw', input: 'syslog:s1' } }), 'lone', 'fw') === 'string',
  'a sender with no input at all is refused a name used anywhere');

const nowhere = { a: { name: 'fw' } };
const noRows = N.nameConflict(nowhere, [], 'ghost', 'fw');
ok(typeof noRows === 'string' && noRows.includes('a') && noRows.includes(KEY) && !noRows.includes(' on '),
  'when nobody has an input, the refusal still names the other sender');
ok(N.nameConflict(nowhere, [], 'ghost', 'other') === null, 'an unused name is accepted when the input is unknown');
ok(N.nameConflict({ ghost: { name: 'fw' } }, [], 'ghost', 'FW') === null, 'an orphan keeping its own name is not a conflict');

const pasted = N.parseNamesCsv('ghost,fw\nfree,other', inv, live);
ok(pasted.rows.length === 1 && pasted.rows[0].asset === 'free', 'paste keeps the row whose name is free');
ok(pasted.errors.some((e) => e.line === 1 && e.reason === 'duplicate on syslog:s1'),
  'paste of an unseen received name refuses a display name already used on a source');

const stamped = N.stampLastInput({ name: 'edge' }, 'old', seen);
ok(stamped.input === 'syslog:s1' && stamped.name === 'edge', 'one known input is stored on the inventory row');
ok(N.stampLastInput({ name: 'edge', input: 'syslog:s9' }, 'missing', []).input === 'syslog:s9',
  'a row with no current source keeps the input it already has');

const ntp = D.entities().find((r) => r.asset === 'ntp-01');
ok(ntp?.state === 'late', 'demo ntp-01 is late, a state Overview lists');
ok(M.ALARM.includes('late') && M.ALARM.includes(ntp.state), 'Overview attention includes late senders');
ok(D.inventory()['ntp-01']?.name === 'ntp-paris-01', 'demo ntp-01 is still named ntp-paris-01');
const label = N.senderLabel('ntp-01', D.inventory());
ok(label.label === 'ntp-paris-01' && label.received === 'ntp-01', 'Overview would show ntp-paris-01 with ntp-01 beside it');

const read = (p) => readFileSync(join(root, p), 'utf8');
const drawer = read('src/components/AssetInfoDrawer.tsx');
const identity = read('src/pages/Identity.tsx');
const assets = read('src/pages/Assets.tsx');
const card = identity.slice(identity.indexOf('export function SenderNamesCard'), identity.indexOf('const now = Date.now()'));
ok(/knownSeen\(/.test(drawer) && /nameConflict\(inventory, seen, asset/.test(drawer),
  'the asset drawer builds seen with knownSeen and still calls nameConflict');
ok(/quiet/.test(drawer) && /loadedQuiet/.test(drawer) && /useNotSeen\(/.test(drawer) && !/retiredQuery/.test(drawer),
  'the drawer includes gone-quiet rows passed in and read from the _seen not-seen list');
ok(/knownSeen\(/.test(card) && /quiet/.test(card) && /rawInventory/.test(card),
  'the Identity card builds seen from entities, quiet rows, and inventory');
ok(/useNotSeen\(/.test(identity.slice(0, identity.indexOf('export function SenderNamesCard'))) && !/retiredQuery/.test(identity),
  'Identity reads gone-quiet rows for the card from the _seen not-seen list');
// Spec 087 D17: the Gone quiet Section is gone; the drawer reads gone-quiet names from _seen itself.
ok(!/Gone quiet/.test(assets) && !/retiredQuery/.test(assets) && !/'-7d'/.test(assets),
  'Assets has no Gone quiet Section and runs no 7-day retiredQuery search');
ok(!/quiet=\{/.test(assets.slice(assets.indexOf('<AssetInfoDrawer'))),
  'Assets no longer passes gone-quiet rows into the drawer (it reads _seen itself)');

process.exit(fail ? 1 : 0);
