// demo keyChanges/keyCount. Run: node scripts/test-demo-keychange.mjs
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-demokc-'));
const bundle = (name) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [
    join(root, `src/lib/${name}.ts`), '--bundle', '--format=esm', '--platform=node',
    `--outfile=${join(tmp, `${name}.mjs`)}`,
    '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error',
  ], { stdio: 'pipe' });
  return import(join(tmp, `${name}.mjs`));
};
const D = await bundle('demo');
const K = await bundle('keyChange');
const now = Math.floor(Date.now() / 1000);
const id = 'http:in_http_hostmiss:cribl';
const c = D.keyChanges()['04-2025'][id];
assert.equal(c.spec, 'host');
assert.equal(c.prev, 'field:lab');
assert.ok(Math.abs(now - 240 - c.atS) <= 3);
const rows = D.keyCount(id);
assert.equal(rows.filter((r) => /^lab-host-/.test(r.asset) && r.key_src === 'host').length, 4);
const hm = rows.find((r) => r.asset === 'hostmiss');
assert.equal(hm.key_src, 'field:lab');
assert.equal(hm.last_seen, c.atS + 20);
const old = K.oldNames(rows, c, now);
assert.equal(old.length, 1);
assert.equal(old[0].asset, 'hostmiss');
assert.equal(old[0].ticked, true);
console.log('✔ demo keychange');
