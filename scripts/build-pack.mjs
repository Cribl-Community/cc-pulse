// Builds the bundled Stream pack into public/cribl-pulse.crbl so the app can install it (GNU tar required).
// A Node script, not a shell script: Cribl's Import from Git lists every executable file in the repo under
// "Flagged Files" at install time, and cc-pulse is installed that way (scripts/build-pack.sh was flagged, 2026-12-08).
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const packDir = join(root, 'bundle/stream-pack');
const out = join(root, 'public/cribl-pulse.crbl');

// GNU tar: gtar on macOS (Homebrew), tar on Linux. bsdtar writes archives Stream rejects.
const gnuTar = ['gtar', 'tar'].find((bin) => {
  try { return execFileSync(bin, ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).includes('GNU tar'); }
  catch { return false; }
});
if (!gnuTar) {
  console.error('GNU tar required (macOS: brew install gnu-tar)');
  process.exit(1);
}
execFileSync(gnuTar, ['-cz', '--exclude', '.DS_Store', '-f', out, 'package.json', 'README.md', 'default', 'data'], { cwd: packDir, stdio: 'inherit' });
console.log(`public/cribl-pulse.crbl ${statSync(out).size} bytes`);
