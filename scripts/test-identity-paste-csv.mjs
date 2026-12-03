// Spec 070 F7: Paste CSV on the Sender names card (src/pages/Identity.tsx).
// Run: node scripts/test-identity-paste-csv.mjs
import { readFileSync } from 'node:fs';

const id = readFileSync(new URL('../src/pages/Identity.tsx', import.meta.url), 'utf8');
const snip = (needle) => {
  const i = id.indexOf(needle);
  return i >= 0 ? id.slice(i, i + 4000) : '';
};

let fail = 0;
const ok = (c, m) => { console.log(`${c ? 'ok' : 'FAIL'} ${m}`); if (!c) fail++; };

ok(/Paste CSV/.test(id) && /parseNamesCsv\(/.test(id), 'Identity has Paste CSV and parseNamesCsv(');

const paste = snip('const previewPaste');
ok(/setPastePreview\(parseNamesCsv/.test(paste) && !/kvPut|saveAssetInfo|saveInventory/.test(paste.split('const applyPaste')[0] ?? paste),
  'Preview only parses; no KV or lookup publish in previewPaste');

ok(/pastePreview\.rows/.test(id) && /pastePreview\.errors\.map/.test(id) && /Line \{e\.line\}: \{e\.reason\}/.test(id),
  'Preview table lists valid rows and per-line errors');

ok(/disabled=\{!pastePreview\?\.rows\.length\}/.test(id), 'Save valid rows needs a preview with rows');
ok(/const applyPaste/.test(id) && /queueWrite\(\{ kind: 'many'/.test(id), 'applyPaste queues a bulk write after parse');

ok(/queueWrite/.test(id) && /if \(demo\) void applyWrite/.test(id) && /else setPending/.test(id),
  'Live mode waits for lookup-overwrite modal before applyWrite');

const apply = snip('const applyWrite = async');
ok(/w\.kind === 'one'[\s\S]*saveAssetInfo/.test(apply) && /saveInventory\(w\.next/.test(apply),
  'One row via saveAssetInfo; paste bulk via saveInventory once');

ok(/pulse_names\.csv and pulse_assets\.csv/.test(id), 'Overwrite modal names both lookups');

ok(/row\.notSeen/.test(paste) || /notSeen/.test(snip('pastePreview.rows')), 'Preview marks rows not in fleet');

process.exit(fail ? 1 : 0);