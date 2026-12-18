// F7: AssetInfoDrawer and Identity take gone-quiet names from 084's _seen not-seen list, no 7-day raw scan.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

for (const p of ['src/components/AssetInfoDrawer.tsx', 'src/pages/Identity.tsx']) {
  const s = readFileSync(p, 'utf8');
  assert.doesNotMatch(s, /retiredQuery/, `${p} does not use retiredQuery`);
  assert.doesNotMatch(s, /-7d/, `${p} runs no -7d search`);
  assert.match(s, /useNotSeen\(/, `${p} reads the _seen not-seen list`);
}
console.log('gone-quiet-seen: ok');
