// Tests for the key rule help and json-vs-field hint helpers (spec 075).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-idj-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/identity.ts'), '--bundle', '--format=esm', `--outfile=${join(tmp, 'identity.mjs')}`], { stdio: 'pipe' });
const id = await import(join(tmp, 'identity.mjs'));

for (const s of ['', 'auto', ' auto ']) assert.equal(id.keyRuleHelp(s), id.KEY_RULE_EXAMPLE);
assert.equal(id.KEY_RULE_EXAMPLE, 'For example json:observer.hostname, field:hostname or kv:devname | ip. Chain fallbacks with " | ".');
assert.equal(id.keyRuleHelp('json:a.b'), 'JSON a.b in the raw event. Chain fallbacks with " | ".');
assert.equal(id.JSON_VS_FIELD, '`json:` reads the raw event when it is a JSON object. When Cribl has already parsed the JSON into fields, use `field:` with the same path.');

const parsed = [{ raw: 'plain text', fields: { deviceName: 'fw1' } }];
const h = id.jsonFieldHint('json:deviceName | ip', parsed);
assert.deepEqual(h, { segment: 'json:deviceName', replacement: 'field:deviceName', text: 'This source has already parsed the JSON. Use field:deviceName.' });
assert.equal(id.applyJsonFieldHint('json:deviceName | ip', h), 'field:deviceName | ip');
assert.equal(id.applyJsonFieldHint('json:deviceName | ip', { segment: 'json:deviceName', text: 'x' }), 'json:deviceName | ip');

const plain = id.jsonFieldHint('json:deviceName | ip', [{ raw: 'plain text', fields: {} }]);
assert.equal(plain.text, 'The raw events are not JSON.');
assert.equal(plain.replacement, undefined);

assert.equal(id.jsonFieldHint('json:deviceName', [{ raw: '{"deviceName":"a"}', fields: {} }]), undefined);
assert.equal(id.jsonFieldHint('host', parsed), undefined);
assert.equal(id.jsonFieldHint('json:deviceName', []), undefined);
console.log('identity-json: ok');
