// Spec 072 F6: Check all sources and the Check column (src/pages/Identity.tsx).
// Run: node scripts/test-identity-check-column.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const id = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8');

const startKa = id.indexOf('function KeyAdvisor');
const page = startKa >= 0 ? id.slice(0, startKa) : id;

for (const s of [
  'Check all sources',
  'label: \'Check\'',
  'scanEstimate(',
  'scanSources(',
  'concurrency: 2',
  'durationS: 10',
  'AbortController',
  'Capture failed',
  'Looks like a relay',
  'Better key',
  'No events',
  'color="success">OK</Tag>',
  'size="sm"',
  'keyVerdict(',
]) {
  assert.ok(page.includes(s), `Identity page slice missing ${JSON.stringify(s)}`);
}

assert.ok(/of \$\{scanProgress\.total\} finished/.test(page) || /of \$\{.*total.*\} finished/.test(page),
  'progress shows finished count out of total');
assert.ok(page.includes('Cancel'), 'Cancel control for scan');
assert.ok(page.includes('onClick={startSourceCheck}'), 'scan starts from button click only');
for (const chunk of page.split('useEffect(').slice(1)) {
  if (/^\s*\(\)\s*=>\s*\(\)\s*=>/.test(chunk)) continue;
  const end = chunk.indexOf('}, [');
  const body = end > 0 ? chunk.slice(0, end) : chunk.slice(0, 400);
  assert.doesNotMatch(body, /startSourceCheck/, 'startSourceCheck is not called from useEffect');
  assert.doesNotMatch(body, /scanSources\(/, 'scanSources is not called from useEffect');
}

const unmountFx = page.match(/useEffect\(\s*\(\)\s*=>\s*\(\)\s*=>\s*\{[^}]*abort/);
assert.ok(unmountFx, 'unmount effect aborts the scan signal');

const scanBlock = page.slice(page.indexOf('const startSourceCheck'), page.indexOf('const cancelSourceCheck') + 200);
assert.ok(/if\s*\(demo\)/.test(scanBlock), 'demo branch in startSourceCheck');
assert.ok(/\.samples\(/.test(scanBlock), 'demo uses samples(');
assert.doesNotMatch(scanBlock.split('if (demo)')[1]?.split('} else')[0] ?? '', /scanSources|captureEvents/,
  'demo branch does not call scanSources or captureEvents');
assert.ok(scanBlock.includes('scanSources('), 'live path calls scanSources');
assert.doesNotMatch(scanBlock.split('} else')[1] ?? '', /samples\(/,
  'live branch does not call demo samples()');

assert.ok(!/kvPut|kvstore/.test(scanBlock), 'scan path does not write KV');

assert.ok(page.includes("get('scan')"), 'Identity reads scan query param');
assert.ok(page.includes('highlightScan'), 'scan=1 drives highlighted Check all sources button');
assert.ok(/variant=\{highlightScan \? 'primary' : 'secondary'\}/.test(page), 'Check all sources is primary when scan=1');
assert.ok(/autoFocus=\{highlightScan\}/.test(page), 'Check all sources autoFocus when scan=1');
assert.ok(page.includes("params.get('source')"), 'source query still opens Key Advisor when scan=1 is present');
for (const chunk of page.split('useEffect(').slice(1)) {
  if (/^\s*\(\)\s*=>\s*\(\)\s*=>/.test(chunk)) continue;
  const end = chunk.indexOf('}, [');
  const body = end > 0 ? chunk.slice(0, end) : chunk.slice(0, 400);
  if (!body.includes("get('scan')") && !body.includes('highlightScan')) continue;
  assert.doesNotMatch(body, /startSourceCheck/, 'scan param does not auto-start check from useEffect');
  assert.doesNotMatch(body, /scanSources\(/, 'scan param does not call scanSources from useEffect');
  assert.doesNotMatch(body, /captureEvents/, 'scan param does not call captureEvents from useEffect');
  assert.doesNotMatch(body, /\.samples\(/, 'scan param does not call demo samples() from useEffect');
}

const setup = readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8');
const successAlert = setup.slice(setup.indexOf('title="The deploy is done"'), setup.indexOf('title="The deploy is done"') + 400);
assert.ok(successAlert.includes('/sender-names?scan=1'), 'Setup success alert links to /sender-names?scan=1');
assert.ok(successAlert.includes('Check sender names'), 'Setup success alert Check sender names link');
const failAlert = setup.slice(setup.indexOf('The deploy failed at'), setup.indexOf('The deploy failed at') + 300);
assert.doesNotMatch(failAlert, /Check sender names|\/sender-names\?scan=1|\/identity\?scan=1/, 'failed deploy alert has no check link');

const cell = id.slice(id.indexOf('function CheckVerdictCell'), id.indexOf('function CheckVerdictTag'));
assert.ok(cell.includes('onVerdict'), 'Check cell can open the Key Advisor from a verdict (F7)');

// R1: the check must not score sources before saved keys have loaded. The old path took
// keyFor(keys[group]) from useState({}), and a rejected loadKeys was stored as {}, so a source
// already on kv:devname was judged as auto and reported as a relay.
assert.ok(page.includes('specsIfReady('), 'scan specs come from specsIfReady, after keys are ready');
assert.ok(/if\s*\(\s*!list\s*\)\s*return/.test(scanBlock), 'startSourceCheck returns without scanning when saved keys are not ready');
assert.doesNotMatch(scanBlock, /keyFor\(\s*keys\[/, 'startSourceCheck does not read the keys state, which starts empty');
assert.doesNotMatch(page, /\.catch\(\s*\(\)\s*=>\s*\(\{\}\)\s*\)/, 'a rejected key load is not stored as {}');
assert.doesNotMatch(page, /useState<Record<string, Record<string, string>>>\(\{\}\)/, 'saved keys are not initialized to an empty map');
assert.ok(page.includes("status: 'loading'"), 'saved keys start as loading, not as an empty ready map');
assert.ok(page.includes('keysReady'), 'Check all sources waits until saved keys are ready');
const gated = page.slice(page.indexOf(': keysReady'), page.indexOf(': keysReady') + 800);
assert.ok(gated.includes('onClick={startSourceCheck}'), 'the clickable Check all sources button is the keys-ready branch');
assert.ok(gated.includes('autoFocus={highlightScan}'), 'scan=1 still focuses the keys-ready button');
const afterClick = gated.split('onClick={startSourceCheck}')[1] ?? '';
assert.doesNotMatch(afterClick, /onClick=\{startSourceCheck\}/, 'only the keys-ready button starts the check');
assert.ok(afterClick.includes('disabled'), 'the button shown before keys are ready is disabled');

console.log('identity-check-column tests ok');