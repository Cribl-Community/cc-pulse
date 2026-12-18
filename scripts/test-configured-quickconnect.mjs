// Spec 086 AC6: configuredFor marks QuickConnect inputs; NewSince shows the D3 text.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import('esbuild');
const out = join(root, 'node_modules/.cache-pulse-test-configured-qc.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/configSources.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const c = await import(out);
let pass = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; } };

const inputs = [{ id: 'fw', type: 'syslog', sendToRoutes: false }, { id: 'ok', type: 'syslog' }, { id: 'r', type: 'tcp', sendToRoutes: true }];
t('quickconnect is not watched even when chosen', () => {
  for (const chosen of [undefined, ['syslog:fw']]) {
    const got = c.configuredFor({ group: 'g', inputs, packs: [], chosen });
    assert.deepEqual(got[0], { group: 'g', input: 'syslog:fw', watched: false, reason: 'quickconnect' });
  }
});
t('other items have no reason key', () => {
  const got = c.configuredFor({ group: 'g', inputs, packs: [] });
  assert.equal('reason' in got[1], false);
  assert.equal('reason' in got[2], false);
  assert.equal(got[1].watched, true);
});
t('source text', () => {
  assert.match(readFileSync(join(root, 'src/lib/novelty.ts'), 'utf8'), /reason\?\s*:\s*'quickconnect'/);
  const ns = readFileSync(join(root, 'src/components/NewSince.tsx'), 'utf8');
  assert.match(ns, /quickConnectText/);
  assert.match(ns, /reason === 'quickconnect'/);
});

console.log(`test-configured-quickconnect: ${pass} passed${process.exitCode ? ', some FAILED' : ''}`);
