// Spec 083 T11: the docs' heartbeat line and alert-delay lines match the app (alertsText).
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const fails = [];
let n = 0;
const ok = (cond, msg) => { n++; if (!cond) fails.push(msg); };

// alertsText in src/lib/cadence.ts is the source of truth (check-083 R5 pins these values).
const esbuild = await import('esbuild');
const out = join(mkdtempSync(join(tmpdir(), 'pulse-docs-delay-')), 'cadence.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/cadence.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const C = await import(out);
ok(C.alertsText('hourly') === 'about 2 hours' && C.alertsText('sixhourly') === 'about 8½ hours',
  `alertsText: hourly 'about 2 hours', sixhourly 'about 8½ hours' (got ${C.alertsText('hourly')}, ${C.alertsText('sixhourly')})`);

const chain = read('docs/search-chain.md');
ok(!/stays at 60 seconds/.test(chain), 'search-chain.md: no "heartbeat stays at 60 seconds"');
ok(/heartbeat follows the refresh period/.test(chain) && /60 seconds/.test(chain) && /900 seconds/.test(chain) && /3,600 seconds/.test(chain),
  'search-chain.md: the heartbeat follows the refresh period (60 / 900 / 3,600 s)');
ok(/\]\(#refresh-period-and-accuracy\)/.test(chain) && /^## Refresh period and accuracy$/m.test(chain), 'search-chain.md: points at the Refresh period and accuracy section');

for (const f of ['docs/search-chain.md', 'docs/saved-searches.md']) {
  const t = read(f);
  ok(/^\| Every hour \| 145 \| about 2 hours \|/m.test(t), `${f}: Every hour row says about 2 hours`);
  ok(/^\| Every 6 hours \| 45 \| about 8½ hours \|/m.test(t), `${f}: Every 6 hours row says about 8½ hours`);
}
ok(/\*\*Every hour\*\* runs 145 searches a day and alerts about 2 hours after/.test(read('docs/install.md')), 'install.md: Every hour alerts about 2 hours after');
ok(/On \*Every hour\* an alert comes about 2 hours after/.test(read('docs/common-problems.md')), 'common-problems.md: Every hour alert about 2 hours after');

for (const f of ['docs/search-chain.md', 'docs/saved-searches.md', 'docs/install.md', 'docs/common-problems.md'])
  ok(!/90 min/.test(read(f)) && !/about 6 hours/.test(read(f)), `${f}: no stale "90 min" / "about 6 hours"`);

const svg = read('docs/images/05-search-chain.svg');
ok(!/~90 min/.test(svg) && />~2 h</.test(svg), 'SVG: the Every hour row says ~2 h');
ok(!/>~6 h</.test(svg) && />~8½ h</.test(svg), 'SVG: the Every 6 hours row says ~8½ h');
ok(!/stays at 60 s/.test(svg) && /heartbeat follows the refresh period \(60 \/ 900 \/ 3,600 s\)/.test(svg), 'SVG: the caption says the heartbeat follows the refresh period');

if (fails.length) {
  console.error(fails.map((f) => `✘ ${f}`).join('\n'));
  process.exit(1);
}
console.log(`✔ test-docs-alert-delay (${n} checks)`);
