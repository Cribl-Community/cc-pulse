// Spec 071 F5: KeyAdvisor listens with captureEvents and falls back to samplesQuery.
// Run: node scripts/test-advisor-capture.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const idp = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8');
const start = idp.indexOf('function KeyAdvisor');
// Spec 090 B1: the rule-building half of the Advisor lives in KeyRuleEditor.tsx, rendered inside KeyAdvisor.
const edp = readFileSync(join(root, 'src/components/KeyRuleEditor.tsx'), 'utf8');
const adv = idp.slice(start, idp.indexOf('\nfunction ', start + 10)) + edp.slice(edp.indexOf('export function KeyRuleEditor'));
assert.ok(start >= 0 && adv.length > 0, 'KeyAdvisor slice found');

for (const s of ['captureEvents(', 'samplesQuery(', 'Capture again', 'Capture 25 s', 'Listening to', 'node-refused', 'not stored', 'Which rule finds', 'rulesFor(']) {
  assert.ok(adv.includes(s), `KeyAdvisor slice missing ${JSON.stringify(s)}`);
}

assert.match(adv, /durationS: 10,\s*maxEvents: 100/, 'open / Capture again uses 10 s and 100 events');
assert.match(adv, /durationS: 25,\s*maxEvents: 100/, 'Capture 25 s uses 25 s and 100 events');
assert.match(adv, /No events from \$\{src\.input\} in \$\{durationS\} s\./, 'zero-event sentence');
assert.match(adv, /A worker in \$\{src\.group\} refuses live capture \(\\`CRIBL_DISABLE_FEATURES=remote_capture\\`\)\./, 'node-refused sentence');
assert.match(adv, /e\.kind === 'node-refused'/, 'node-refused is checked on CaptureError.kind');
assert.ok(adv.includes('Samples from the dataset, last 24 h'), 'dataset source line');
assert.ok(adv.includes('Live sample from '), 'live sample line');
assert.match(adv, /Live, \$\{liveMeta\.duration\} s, \$\{liveMeta\.n\} events/, 'live source line');
assert.ok(adv.includes('samplesFromCapture('), 'live events become samples');
assert.ok(adv.includes('slice(0, 253)'), 'selection / field text capped at 253 before rulesFor');
assert.ok(adv.includes('onMouseUp'), 'raw sample listens for text selection');
assert.ok(adv.includes('Listening to ${src.input} on ${src.group} for ${listening.left} s\u2026'), 'countdown uses a one-second ellipsis sentence');
assert.ok(adv.includes('setInterval('), 'countdown is a timer');
assert.ok(adv.includes('(await import(\'../lib/demo\')).samples(src.input)'), 'demo still loads demo.samples()');
assert.ok(adv.includes('if (import.meta.env.DEV && demo) return'), 'demo capture does not POST');
assert.ok(!adv.includes('kvPut('), 'no kvPut on the capture path');
assert.ok(!/\nfunction /.test(adv.slice(adv.indexOf('\n') + 1)), 'no nested function declaration inside KeyAdvisor');
assert.ok(adv.includes('noSamplesText('), 'empty samples use noSamplesText');
assert.ok(!adv.includes('1.2 or later'), 'KeyAdvisor does not mention pack 1.2 or later');

// A capture failure must not hide dataset suggestions behind the samples-not-available alert,
// and a later samplesQuery throw must not replace the capture message.
assert.doesNotMatch(adv, /setErr\(message\)/, 'dataset loader does not store the capture message in err');
assert.match(adv, /setCaptureMsg\(message\)/, 'capture message is kept on its own');
const listAt = adv.indexOf('samples.length ?');
const unavailableAt = adv.indexOf('Samples not available');
assert.ok(listAt > 0 && unavailableAt > listAt, 'suggestion list is chosen before the samples-not-available alert');
assert.ok(adv.indexOf('{captureMsg &&') < listAt, 'capture message renders even when suggestions do');

const page = idp.slice(0, start);
assert.match(page, /listens to the Cribl source when the drawer opens/, 'page copy describes a live capture on open');
assert.match(page, /pack 1\.3 or older/, 'dataset samples only for pack 1.3 or older');
assert.doesNotMatch(page, /3 events per source, truncated/, 'old pack-sample sentence is gone');

console.log('advisor capture ok');
