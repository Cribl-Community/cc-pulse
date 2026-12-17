#!/usr/bin/env node
// Spec 081 F10: "Economy" and "Search load" are gone from src/. Any case of "economy" fails anywhere in src/ (code,
// comments, strings); "Search load" fails in string literals, JSX text and template text (comments are skipped).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const walk = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|css|md|json)$/.test(n) ? [p] : [];
});
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };

const files = walk(join(root, 'src'));
ok(files.length > 0, `scanned ${files.length} files under src/`);

const hits = [];
const loadHits = [];
for (const f of files) {
  const text = readFileSync(f, 'utf8');
  text.split('\n').forEach((line, i) => { if (/economy/i.test(line)) hits.push(`${relative(root, f)}:${i + 1}: ${line.trim().slice(0, 90)}`); });
  strip(text).split('\n').forEach((line, i) => { if (/Search load/.test(line)) loadHits.push(`${relative(root, f)}:${i + 1}: ${line.trim().slice(0, 90)}`); });
}
ok(hits.length === 0, `no "economy" (any case) in src/${hits.length ? `:\n  ${hits.join('\n  ')}` : ''}`);
ok(loadHits.length === 0, `no "Search load" in a string in src/${loadHits.length ? `:\n  ${loadHits.join('\n  ')}` : ''}`);

// The stored values stay: the period id is still 'daily', and the scanner above is not blind.
ok(/'daily'/.test(readFileSync(join(root, 'src/lib/cadence.ts'), 'utf8')), "the stored period id 'daily' is still in cadence.ts");
ok(/Search load/.test(strip('const a = "Search load";')) && !/Search load/.test(strip('// Search load\n/* Search load */')), 'the scanner finds a string and skips comments');

if (fail) { console.error(`test-no-economy: ${fail} failed`); process.exit(1); }
console.log('test-no-economy: ok');
