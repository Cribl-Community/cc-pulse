// Spec 084 D11b: seenReadQuery and withKnown.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'seen-'));
const bundle = (src, name) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, name)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, name));
};
const N = await bundle('src/lib/seen.ts', 'n.mjs');
const S = await bundle('src/lib/settings.ts', 's.mjs');

let fail = 0;
const t = (msg, ok) => { if (!ok) { fail++; console.log(`FAIL ${msg}`); } else console.log(`ok ${msg}`); };

const q = N.seenReadQuery(S.normalizeSettings({ dataset: 'pulse_metrics', searchLoad: 'fast' }));
t('starts with the bounded _seen read', q.startsWith('dataset="pulse_metrics_seen" | where _time >= now() - 266400'));
t('summarizes by sender', /by worker_group, input, asset/.test(q) && q.includes('min(first_seen)') && q.includes('max(last_seen)'));
t('forget bound, no export', q.includes('2592000') && !/export/.test(q));

const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/084/seen.json'), 'utf8'));
const got = N.withKnown(structuredClone(fx.snapshot), structuredClone(fx.seen), fx.nowS);
const key = (r) => `${r.worker_group}|${r.input}|${r.asset}`;
const by = new Map(got.map((r) => [key(r), r]));
t('row count and uniqueness', got.length === fx.expected.length && by.size === got.length);
for (const want of fx.expected) {
  const r = by.get(key(want));
  t(`row ${want.worker_group}/${want.asset}`, !!r && Object.entries(want).every(([k, v]) => r[k] === v));
}
t('31 days silent is forgotten', !by.has('g1|syslog:in|fw-04'));
process.exit(fail ? 1 : 0);
