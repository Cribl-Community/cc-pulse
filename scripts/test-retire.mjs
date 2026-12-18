// Spec 087 F2: retire.ts pure helpers.
// Run: node scripts/test-retire.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-retire-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/retire.ts'), '--bundle', '--format=esm', '--platform=neutral', '--main-fields=module,main', `--outfile=${join(tmp, 'r.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const R = await import(join(tmp, 'r.mjs'));
const F = JSON.parse(readFileSync(join(root, 'scripts/fixtures/087/retire.json'), 'utf8'));

let fails = 0;
const t = (name, ok) => { if (ok) console.log('✔ ' + name); else { fails++; console.log('✘ ' + name); } };
const j = JSON.stringify;

const got = R.retireOverrides(F.retire.senders, F.retire.note);
t('retireOverrides matches fixture', j(got) === j(F.retire.want));
t('no until', got.every((o) => !('until' in o)));

const names = (l) => l.map((o) => o.asset);
const withRows = R.pruneOverrides(F.prune.list, F.nowS, F.rows);
t('prune with rows', j(names(withRows)) === j(F.prune.keep));
const noRows = R.pruneOverrides(F.prune.list, F.nowS);
t('prune without rows', j(names(noRows)) === j(F.prune.keepWithoutRows));
t('kept overrides unchanged', withRows.every((o) => F.prune.list.includes(o)));

t('retireTitle(1)', R.retireTitle(1) === 'Retire 1 sender?');
t('retireTitle(3)', R.retireTitle(3) === 'Retire 3 senders?');
t('RETIRE_BODY', R.RETIRE_BODY === 'Pulse stops expecting them now: no alert, not counted. If one sends again, it comes back as new.');
t('retiredNote retire', R.retiredNote(F.retire.want[0]) === 'Retired by admin.');
t('retiredNote mute', R.retiredNote(F.prune.list[3]) === undefined);
t('retiredNote undefined', R.retiredNote(undefined) === undefined);

process.exit(fails ? 1 : 0);
