// R1: Retire… patches the fleet rows at once (D14). RetireModal, used by the Sender page and the ticked not-seen
// lists on Overview and Senders, must call usePulse().applyOverride with each retire override it writes, so the
// sender leaves the Sender page, the Senders table and Overview's counts without waiting for pulse_state.
// Run: node scripts/test-retire-modal-apply.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-retire-modal-apply-'));
const bundle = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
bundle('src/lib/overrideApply.ts', 'oa.mjs');
bundle('src/lib/retire.ts', 'r.mjs');
const OA = await import(join(tmp, 'oa.mjs'));
const R = await import(join(tmp, 'r.mjs'));

let fails = 0;
const t = (name, ok) => { if (ok) console.log('✔ ' + name); else { fails++; console.log('✘ ' + name); } };

// The modal's source: every write is followed by applyOverride on the same list, and demo mode patches only the rows.
const modal = readFileSync(join(root, 'src/components/RetireModal.tsx'), 'utf8');
const confirm = modal.slice(modal.indexOf('const confirm'), modal.indexOf('return ('));
t('RetireModal takes applyOverride from usePulse', /const \{[^}]*\bapplyOverride\b[^}]*\} = usePulse\(\)/.test(modal));
const live = confirm.slice(confirm.indexOf('try {'));
t('live path: setOverrides(list) then list.forEach(applyOverride)',
  /await setOverrides\(list\)/.test(live) && /list\.forEach\(\(o\) => applyOverride\(o\)\)/.test(live)
  && live.indexOf('setOverrides(list)') < live.indexOf('applyOverride(') && live.indexOf('applyOverride(') < live.indexOf('onDone?.(true)'));
const demo = confirm.slice(confirm.indexOf('if (demo)'), confirm.indexOf('try {'));
t('demo path: patches rows, writes nothing', /applyOverride\(/.test(demo) && !/setOverrides\(/.test(demo));

// The Sender page retires through the modal (no write of its own that would skip applyOverride).
const asset = readFileSync(join(root, 'src/pages/Asset.tsx'), 'utf8');
t('Sender page renders RetireModal with the sender row', /<RetireModal isOpen=\{retiring\} senders=\{\[\{ input: e\.input, asset: e\.asset, last_seen: e\.last_seen \}\]\}/.test(asset));
t('Sender page does not write retire overrides itself', !/setOverrides\(|retireOverrides\(/.test(asset));

// What the modal does to the rows: the overrides it builds from a fleet row drop that row through applyOverride.
const L = { LEARN_MIN: 0, FUTURE_S: 0, LAG_MAX: 0, VOL_MIN: 0 };
const fleetRows = [
  { input: 'in', asset: 'gone', last_seen: 5000, state: 'missing' },
  { input: 'in', asset: 'kept', last_seen: 5000, state: 'missing' },
  { input: 'other', asset: 'gone', last_seen: 5000, state: 'ok' },
];
const list = R.retireOverrides([{ input: 'in', asset: 'gone', last_seen: 5000 }], 'Retired by x.');
const after = list.reduce((rows, o) => OA.applyOverride(rows, o, L, 6e6), fleetRows);
t('retired sender leaves the fleet rows at once', !after.some((r) => r.input === 'in' && r.asset === 'gone'));
t('other senders stay', after.length === 2 && after.some((r) => r.asset === 'kept') && after.some((r) => r.input === 'other'));
t('missing count drops by one', after.filter((r) => r.state === 'missing').length === 1);

process.exit(fails ? 1 : 0);
