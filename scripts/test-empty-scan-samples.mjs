// Spec 072 T2: a No events verdict opens the Key Advisor with scanSamples = [].
// An empty list is not final — fall through to live capture, then the dataset query —
// and the pack ≤ 1.3 "dataset has no samples" sentence shows only when both came back empty.
// Run: node scripts/test-empty-scan-samples.mjs
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-empty-scan-'));
const out = join(tmp, 'identity.mjs');
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/lib/identity.ts'), '--bundle', '--format=esm', `--outfile=${out}`,
], { stdio: 'pipe' });
const I = await import(out);

assert.equal(I.scanSamplesFinal(undefined), false, 'no scan samples is not a final check open');
assert.equal(I.scanSamplesFinal(null), false, 'null scan samples is not final');
assert.equal(I.scanSamplesFinal([]), false, 'No events ([]) is not a final sample set');
assert.equal(I.scanSamplesFinal([{ raw: 'host=fw-1' }]), true, 'a check with events is final');

const args = { input: 'tcp:in_raw', durationS: 10 };
const pack13 = I.noSamplesText({ ...args, pack: '1.3.0' });
const pack12 = I.noSamplesText({ ...args, pack: '1.2.0' });
const pack14 = I.noSamplesText({ ...args, pack: '1.4.0' });
const packUnknown = I.noSamplesText(args);

assert.match(pack13, /no samples in the dataset/);
assert.match(pack13, /15 minutes/);
assert.equal(I.showNoSamplesCopy(pack13, false), false, 'pack 1.3 sentence stays hidden until both queries are empty');
assert.equal(I.showNoSamplesCopy(pack13, true), true, 'pack 1.3 sentence shows when capture and the dataset query were both empty');
assert.equal(I.showNoSamplesCopy(pack12, false), false, 'pack 1.2 uses the same dataset sentence and the same gate');
assert.equal(I.showNoSamplesCopy(pack12, true), true);
assert.equal(I.showNoSamplesCopy(pack14, false), true, 'pack ≥ 1.4 copy does not claim the dataset is empty');
assert.equal(I.showNoSamplesCopy(pack14, true), true);
assert.match(pack14, /Capture 25 s/);
assert.equal(I.showNoSamplesCopy(packUnknown, false), true, 'unknown pack uses the live-capture sentence');
assert.doesNotMatch(pack13, /1\.2 or later/);

const id = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8');
const start = id.indexOf('function KeyAdvisor');
// Spec 090 B1: the capture and sample half of the Advisor lives in KeyRuleEditor.tsx, rendered inside KeyAdvisor.
const editor = readFileSync(join(root, 'src/components/KeyRuleEditor.tsx'), 'utf8');
const adv = id.slice(start, id.indexOf('\nfunction ', start + 10)) + editor;
assert.ok(start >= 0 && adv.length > 0, 'KeyAdvisor slice found');

const fx = editor.slice(editor.indexOf('useEffect(() =>'), editor.indexOf('const cands = useMemo'));
const scanBlock = fx.split('if (scanSamples !== undefined)')[1]?.split('if (import.meta.env.DEV && demo)')[0] ?? '';
assert.ok(scanBlock.length > 0, 'scanSamples branch is present');
const guardAt = scanBlock.indexOf('scanSamplesFinal(scanSamples)');
const originAt = scanBlock.indexOf("setOrigin('check')");
const assignAt = scanBlock.indexOf('setSamples(scanSamples)');
assert.ok(guardAt >= 0 && originAt > guardAt && assignAt > guardAt, 'check samples are committed only inside scanSamplesFinal');
const returns = scanBlock.match(/return /g) ?? [];
assert.equal(returns.length, 1, 'the scan block returns only for a non-empty sample list');
assert.ok(!/return\s+/.test(scanBlock.slice(0, guardAt)), 'an empty list does not return before the final check');
assert.doesNotMatch(scanBlock, /captureEvents|startCapture\(/, 'empty scan samples fall through; they are not captured inside the scan if');
assert.match(fx, /startCapture\(10\)/, 'fallthrough starts the normal live capture');
assert.match(adv, /samplesQuery\(/, 'the capture-empty path still runs the dataset samples query');

assert.match(adv, /setBothEmpty\(captureEmpty && rows\.length === 0\)/, 'bothEmpty is true only when the dataset query returned nothing');
assert.match(adv, /loadDataset\(ticket, `No events from \$\{src\.input\} in \$\{durationS\} s\.`, \{ captureEmpty: true \}\)/, 'only a zero-event capture marks captureEmpty');
const marked = adv.match(/captureEmpty: true/g) ?? [];
assert.equal(marked.length, 1, 'node-refused and other capture errors do not count as an empty capture');

assert.match(adv, /noSamplesText\(\{ input: src\.input, durationS: lastCaptureS, pack \}\)/, 'empty copy still comes from noSamplesText');
assert.match(adv, /showNoSamplesCopy\(emptyCopy, bothEmpty\) \? <Text color="subtle">\{emptyCopy\}<\/Text> : null/, 'the dataset sentence is gated on bothEmpty');

console.log('empty-scan-samples tests ok');
