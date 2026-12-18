// Spec 086 F2: Setup sources Drawer locks QuickConnect sources. Source-level checks.
// Run: node scripts/test-setup-quickconnect.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => readFileSync(join(root, p), 'utf8');
const drawer = rd('src/components/SetupSourcesDrawer.tsx');
const setup = rd('src/pages/Setup.tsx');
const fleet = rd('src/lib/setupFleet.ts');

let fail = 0;
const ok = (c, msg) => { console.log(`${c ? '✔' : '✘'} ${msg}`); if (!c) fail++; };

ok(/quickConnectLabel\(/.test(drawer) && /quickConnectText\(s\.quickConnect\)/.test(drawer), 'drawer shows quickConnectLabel and quickConnectText');
ok(/const open = list\.filter\(\(s\) => !s\.locked \|\| s\.wasWatched\)/.test(drawer), 'locked sources are not tickable (only was-watched ones stay open)');
ok(/setTicked\(\(t\) => \[\.\.\.open\.filter\(\(s\) => !s\.locked\)\.map/.test(drawer), 'Tick all ticks the unlocked sources');
ok(/t\.filter\(\(id\) => list\.some\(\(s\) => s\.id === id && s\.locked && s\.wasWatched\)\)/.test(drawer), 'Tick all keeps a was-watched QuickConnect tick (D5: only the user drops it)');
ok(/\$\{chosen\(\)\.length\}\/\$\{open\.length\} selected/.test(drawer), 'x/y selected counts only tickable sources');
ok(/disabled=\{s\.locked && !s\.wasWatched\}/.test(drawer), 'locked checkbox is disabled');
// F4: was watched, now QuickConnect
ok(/<Alert appearance="warning" layout="inline">\{WAS_WATCHED\}<\/Alert>/.test(drawer), 'F4: drawer shows WAS_WATCHED in a warning Alert');
ok(/nowQuickConnect\(prev\?\.inputs, inputs\)/.test(setup) && /wasWatched: true/.test(setup), 'F4: Setup finds them with nowQuickConnect on the inputs already read');
const loadRows = setup.slice(setup.indexOf('function loadRows'), setup.indexOf('function evPerSec'));
ok(!/kvSet|kvPut|kvDelete|saveDeployment|createInput|updateInput/.test(loadRows), 'F4: loading writes nothing');
ok(/picked: !!c\?\.picked\.includes\(s\.key\)/.test(setup), 'F4: the stored selection is kept, not dropped on load');
ok(/markQuickConnect\(/.test(setup) && /markQuickConnect\(/.test(fleet), 'Setup and setupFleet mark QuickConnect from already-fetched inputs');
ok(/tickable: !s\.locked/.test(setup), 'a QuickConnect own source is not tickable in live Setup');
ok(/c\.mode === 'all' \? everyExceptText\(g\.qcEnabled\)/.test(setup) && /`All sources \(\$\{keys\.length\}\)`/.test(setup), 'row shows everyExceptText(N) whenever the group is on All; All counts the tickable sources');
ok(/qcEnabled: inputs\.filter\(\(i\) => !i\.disabled && isQuickConnect\(i\)\)/.test(setup), 'N counts enabled QuickConnect sources');
ok(!/localStorage|sessionStorage|indexedDB/.test(drawer + setup + fleet), 'no browser storage');

// Spec 086 F3: Deploy picker (source-level checks).
const d = rd('src/pages/Deploy.tsx');
ok(/markQuickConnect\(/.test(d) && /quickConnectLabel\(i\)/.test(d) && /quickConnectText\(r\.qc\)/.test(d), 'Deploy: picker marks sources, shows label and text');
ok(/<Checkbox checked=\{false\} disabled/.test(d), 'Deploy: locked source is a disabled, unchecked checkbox');
ok(/setPicked\(tickable\)/.test(d), 'Deploy: Tick all ticks only tickable sources');
ok(/\/\$\{tickable\.length\} selected/.test(d), 'Deploy: denominator excludes QuickConnect sources');
ok(/everyExceptText\(qcEnabled\)/.test(d) && /isQuickConnect\(i\) && !i\.disabled/.test(d), 'Deploy: summary uses everyExceptText(N) for enabled QuickConnect');
ok(/mode === 'all' \? everyExceptText/.test(d), 'Deploy: shown only when every source is watched');
ok(/routePlan\(activeGroup!, sources, settings/.test(d) && /deployPlan\(activeGroup!, sources, s\)/.test(d), 'Deploy: route plan inputs unchanged');

process.exit(fail ? 1 : 0);
