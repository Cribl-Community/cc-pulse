// Spec 045 F10: no user-visible "asset" prose left in src/ (shared libs and remaining pages).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const t = (msg, fn) => { let r; try { r = fn(); } catch (e) { r = `threw ${e.message}`; } if (r !== true) { fail++; console.log(`FAIL ${msg}`, r === false ? '' : r); } };

// check-045.mjs is a development gate that is not part of the public source: run the sweep where it exists.
if (existsSync(join(root, 'scripts/check-045.mjs'))) {
  const list = execFileSync('node', ['scripts/check-045.mjs', '--list'], { cwd: root, encoding: 'utf8' });
  t('check-045 --list reports zero prose hits', () => /\n0 prose hit\(s\)\s*$/.test(list) && !/^src\//m.test(list));
} else console.log('skip check-045 --list (development gate, not in this tree)');

const snap = readFileSync(join(root, 'src/lib/snapshot.ts'), 'utf8');
t('snapshot gap title uses Sender', () => /SNAPSHOT_GAP_TITLE = 'Sender state not loaded'/.test(snap));
t('snapshot reason messages use sender search', () => !/runs the asset search/.test(snap) && /runs the sender search/.test(snap));

const ui = readFileSync(join(root, 'src/components/ui.tsx'), 'utf8');
t('past-range Alert says Sender status', () => /Sender status is live, as of now/.test(ui) && !/Asset status is live/.test(ui));

const dep = readFileSync(join(root, 'src/pages/Deploy.tsx'), 'utf8');
t('Deploy tags use Missing sender', () => /Missing sender/.test(dep) && !/>Missing asset</.test(dep));

process.exit(fail ? 1 : 0);