// Spec 080 F11: the "Choosing sender keys" docs page is in the docs tree, covers the required topics, and is linked
// from the Sender keys step and the Sender names page. Run: node scripts/test-docs-sender-keys.mjs
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
let failed = 0;
const ok = (cond, name) => { if (cond) console.log(`✔ ${name}`); else { failed++; console.log(`✘ ${name}`); } };

const tree = read('src/lib/docsTree.ts');
ok(/slug: 'sender-keys', title: 'Choosing sender keys', file: 'sender-keys\.md'/.test(tree), 'docs tree: Choosing sender keys page is listed');
const doc = read('docs/sender-keys.md');
ok(doc.startsWith('# Choosing sender keys'), 'page heading is Choosing sender keys');
ok(/listen mode/i.test(doc) && /5-minute/.test(doc) && /extend/.test(doc) && /auto-stop/.test(doc), 'covers listen mode, the 5-minute window, extend and auto-stop');
ok(/senders/.test(doc) && /churn/.test(doc) && /matched/.test(doc) && /\bip\b/.test(doc) && /\bport\b/.test(doc) && /one-name/.test(doc), 'covers the per-key counts and flags');
ok(/pack/.test(doc) && /hide/.test(doc) && /_raw/.test(doc) && /fall/.test(doc), 'covers a pack source hiding host and the ip fallback');
ok(/after the pack/.test(doc), 'covers captures taken after the pack');
ok(/Measure keys/.test(doc) && /existing installs/.test(doc), 'covers Measure keys for existing installs');

// Review R6: the page must agree with the spec (D1, D6, D7, D8, D9, Problem).
const section = (title) => (doc.split(/^## /m).find((s) => s.startsWith(title)) ?? '');
const listen = section('Listen mode');
ok(!/no Cribl config change|writes no .*config/i.test(doc), 'does not claim listen mode writes no config change');
ok(/pack/.test(listen) && /route/.test(listen) && /PULSE_PROBE_UNTIL/.test(listen) && /PULSE_PROBE_RULES/.test(listen) && /commits and deploys/.test(listen),
  'listen mode names the pack, route, probe variables and the commit/deploy it does');
ok(/no saved search, alert or roll call/.test(listen), 'listen mode installs no saved search, alert or roll call (D6)');
const churnLine = (doc.match(/^\* \*\*churn\*\*.*$/m) ?? [''])[0];
ok(/senders \/ perSlot/.test(churnLine) && !/did not look stable/.test(churnLine), 'churn is defined as senders / perSlot (D8)');
const hide = section('Why a pack source can hide host');
ok(!/bundled Stream pack/i.test(doc) && /source's pack|source pack/.test(hide) && /not the Pulse pack/.test(hide),
  "the pack that hides host is the customer's source pack, not the Pulse pack");
ok(!/safe choice/.test(doc.replace(/not a safe choice/g, '')) && /not a safe choice/.test(hide), 'the ip fallback is not called safe');
ok(/port/.test(hide) && /fake sender/.test(hide), 'the hide-host section explains ip with a port gives fake senders');
ok(/25,000/.test(section('Senders, churn')) && /never recommended/.test(section('Senders, churn')), 'the port flag explains the 25,000 senders and is never recommended (D9)');
const measure = section('Measure keys');
ok(/PULSE_PROBE_UNTIL/.test(measure) && /commits and deploys/.test(measure) && /raw events/.test(measure), 'Measure keys says what it PATCHes and deploys (D7)');
const setupKeys = read('src/components/SetupKeys.tsx');
ok(/to="\/docs\/sender-keys"/.test(setupKeys), 'Sender keys step links to the page');
const identity = read('src/pages/Identity.tsx');
ok(/to="\/docs\/sender-keys"/.test(identity), 'Sender names page links to the page');

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\ndocs sender-keys tests OK');
