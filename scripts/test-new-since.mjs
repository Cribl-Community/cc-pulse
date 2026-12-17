// Spec 082 F9: the Overview Section "New since last acknowledged" (static checks on the source).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const read = (p) => readFileSync(p, 'utf8');
const sec = read('src/components/NewSince.tsx');
const ov = read('src/pages/Overview.tsx');

// present only with items, above Needs attention
assert.ok(/if \(!items\.length && !confirmAll\) return null/.test(sec), 'absent when empty');
assert.ok(ov.indexOf('<NewSince') > 0 && ov.indexOf('<NewSince') < ov.indexOf('title="Needs attention"'), 'above Needs attention');
assert.ok(/span=\{12\}/.test(sec), 'spans 12');
for (const c of ['What', 'Name', 'Source', 'Worker group', 'Last heard', 'Found by', 'Actions']) assert.ok(sec.includes(`'${c}'`), `column ${c}`);

// Measure keys on a source: probe inputs are exactly that source
assert.ok(/measurePlan\(\[group\], \{ inputs: \[input\] \}\)/.test(sec), 'measurePlan inputs = [source]');
assert.ok(sec.includes('Workers send extra rows for this source for 5 minutes'), 'confirmation text');
assert.ok(/measureKeysPath\(\[group\], input\)/.test(sec), 'leads to Sender keys filtered on the source');

// acknowledge: confirmation with the count, Toast with Undo
assert.ok(/Acknowledge all \$\{items\.length\}/.test(sec) && /confirmAll/.test(sec), 'Acknowledge all confirms with the count');
assert.ok(/Toast\.info\(/.test(sec) && /duration: 10_000/.test(sec) && /label: 'Undo'/.test(sec), 'Toast with Undo (10 s)');

// burst and over-cap wording
assert.ok(sec.includes('new senders on ${srcName(input)}, names may be changing'), 'burst text');
assert.ok(sec.includes('Too many names to track on ${srcName(input)}. This usually means names change: check Sender names.'), 'over-cap text');
for (const a of ['Sender names', 'Acknowledge all ${i.count}', 'Watch it', 'Open']) assert.ok(sec.includes(a), a);

// no hard-coded colours, no browser storage
assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgb\(/.test(sec), 'no hard-coded colours');
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
for (const p of walk('src').filter((f) => /\.tsx?$/.test(f))) assert.ok(!/localStorage|sessionStorage|indexedDB|document\.cookie/.test(read(p)), `no browser storage in ${p}`);
console.log('test-new-since: all passed');
