// F6: ticked retire selection in the not-seen lists of Overview and Senders.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

for (const p of ['src/pages/Overview.tsx', 'src/pages/Assets.tsx']) {
  const s = readFileSync(p, 'utf8');
  assert.match(s, /import \{ RetireModal \}/, `${p} imports RetireModal`);
  assert.match(s, /<RetireModal /, `${p} renders RetireModal`);
  assert.match(s, /disabled=\{!ticked\.length\}[^\n]*>Retire…<\/Button>/, `${p}: Retire… disabled with no selection`);
  assert.doesNotMatch(s, /setOverrides\(|retireOverrides\(/, `${p} writes only through RetireModal`);
}
const hook = readFileSync('src/components/useNotSeen.ts', 'utf8');
assert.match(hook, /applyOverride\(/, 'retired rows leave through applyOverride');
console.log('retire-select: ok');
