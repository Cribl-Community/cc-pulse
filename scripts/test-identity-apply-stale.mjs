// T4: after Apply, drop that source's pre-apply Check verdict and recompute the renamed summary.
// Aborted scan workers must not advance "N of M finished". Key Advisor seeds the rule in an effect.
// Run: node scripts/test-identity-apply-stale.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-apply-stale-'));
const bundle = (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [
    join(root, src), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, out)}`,
    '--log-level=error',
  ], { stdio: 'pipe' });
};
bundle('src/lib/identityScan.ts', 'identityScan.mjs');
bundle('src/lib/scanKeep.ts', 'scanKeep.mjs');
const S = await import(join(tmp, 'identityScan.mjs'));
const Keep = await import(join(tmp, 'scanKeep.mjs'));

const row = (renamed) => ({
  verdict: { status: 'ok', current: { distinct: 1, ipShare: 0 }, renamed, why: '' },
  samples: [{ raw: 'host=fw-1' }],
});

Keep.resetScanKeepForTests();
const gen = Keep.beginScanRows();
Keep.noteScanRow(gen, 'g|a', row(3));
Keep.noteScanRow(gen, 'g|b', row(2));
const before = Keep.scanRows();
assert.equal(S.scanRenamedTotal(before), 5);
const base = S.scanEstimate(2);
assert.equal(S.scanSummaryLine(base, S.scanRenamedTotal(before)), `${base} · 5 names would change`);

const seen = [];
const unsub = Keep.subscribeScanRows((m) => { seen.push(m); });
Keep.staleScanRow('g|a');
const after = Keep.scanRows();
assert.equal(after.get('g|a').stale, true, 'the saved source loses its pre-apply verdict');
assert.equal('verdict' in after.get('g|a'), false, 'Check again is not the old OK / renamed line');
assert.equal(after.get('g|b').verdict.renamed, 2, 'another source keeps its verdict');
assert.equal(S.scanRenamedTotal(after), 2, 'the renamed summary drops the stale row');
assert.equal(S.scanSummaryLine(base, S.scanRenamedTotal(after)), `${base} · 2 names would change`);
assert.ok(seen.some((m) => m.get('g|a')?.stale === true), 'subscribers (the Check column) see the stale row');

Keep.noteScanRow(gen, 'g|a', row(3));
assert.equal(Keep.scanRows().get('g|a').stale, true, 'a later progress note does not put the pre-apply verdict back');
assert.equal(S.scanRenamedTotal(Keep.scanRows()), 2);
Keep.commitScanRows(gen, new Map([['g|a', row(3)], ['g|b', row(2)]]));
assert.equal(Keep.scanRows().get('g|a').stale, true, 'the scan map commit does not restore the pre-apply verdict');
assert.equal(Keep.scanRows().get('g|b').verdict.renamed, 2);
assert.equal(S.scanRenamedTotal(Keep.scanRows()), 2);

Keep.staleScanRow('g|never');
assert.equal(Keep.scanRows().has('g|never'), false, 'a source that was never checked stays blank');
Keep.commitScanRows(gen, new Map([['g|b', row(2)]]));
assert.equal(Keep.scanRows().has('g|never'), false, 'commit does not invent a Check again row');
assert.equal(Keep.scanRows().get('g|a').stale, true, 'a row already marked stale stays stale across commit');

const gen2 = Keep.beginScanRows();
assert.equal(Keep.scanRows().size, 0, 'Check all sources starts clean');
Keep.noteScanRow(gen2, 'g|a', row(1));
assert.equal(Keep.scanRows().get('g|a').verdict.renamed, 1, 'a new check can store a verdict again');
unsub();
Keep.resetScanKeepForTests();

const id = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8');
const startKa = id.indexOf('function KeyAdvisor');
const page = id.slice(0, startKa);
const adv = id.slice(startKa, id.indexOf('\nfunction ', startKa + 10));
const cell = id.slice(id.indexOf('function CheckVerdictCell'), id.indexOf('function CheckVerdictTag'));

assert.match(page, /staleScanRow\(open\.id\)/, 'a successful save marks that source stale');
assert.equal((page.match(/staleScanRow\(/g) ?? []).length, 1, 'only the save path marks a row stale');
const saved = page.slice(page.indexOf('onSaved='), page.indexOf('/>', page.indexOf('onSaved=')));
assert.match(saved, /setKeyLoad\(/, 'save still updates the loaded key map');
assert.match(saved, /staleScanRow\(open\.id\)/);
assert.match(page, /scanRenamedTotal\(scanResults\)/, 'the summary is recomputed from the kept rows');
assert.match(cell, /'stale' in result/, 'the Check cell has a stale branch');
assert.match(cell, />Check again</, 'the stale branch is a Check again tag');
const staleBranch = cell.split("'stale' in result")[1] ?? '';
assert.doesNotMatch(staleBranch.split('return (')[0], /onClick|onVerdict/, 'Check again does not open the advisor on the old samples');
assert.match(page, /!\('error' in r\) && 'verdict' in r/, 'only a real verdict opens the advisor');

assert.doesNotMatch(adv, /if\s*\(\s*current\s*!==\s*undefined\s*&&\s*seededId\s*!==\s*src\.id\s*\)/, 'the rule is not seeded during render');
const seed = adv.slice(adv.indexOf('const [seededId'), adv.indexOf('const specReady'));
assert.match(seed, /useEffect\(\(\) => \{/, 'seeding runs in an effect');
assert.match(seed, /setSeededId\(src\.id\)/);
assert.match(seed, /setSpec\(keyFor\(current, src\.input\)\)/, 'the effect seeds the rule from the loaded keys');
assert.match(seed, /\[loadedKeysKey, src\.id, src\.input\]/, 'the effect is keyed on the loaded keys and the source id');
const outside = seed.replace(/useEffect\(\(\) => \{[\s\S]*?\}, \[loadedKeysKey, src\.id, src\.input\]\);/, '');
assert.doesNotMatch(outside, /setSeededId\(|setSpec\(/, 'setSeededId and setSpec are not called during render');

const scanSrc = readFileSync(join(root, 'src/lib/identityScan.ts'), 'utf8');
const fin = scanSrc.slice(scanSrc.indexOf('} finally {'), scanSrc.indexOf('pump();', scanSrc.indexOf('} finally {')));
assert.match(fin, /const result = results\.get\(src\.id\);\s*if \(result\) settled\+\+;/, 'settled counts a source only after it stored a result');
assert.doesNotMatch(fin, /settled\+\+;\s*const result/, 'settled is not incremented for every worker that exits');

const enc = new TextEncoder();
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1' };
const realFetch = globalThis.fetch;
const sources = (n) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, group: 'g', input: `in${i}`, spec: 'auto' }));
const abortError = (sig) => sig?.reason ?? new DOMException('Aborted', 'AbortError');

const hang = (init) => new Promise((resolve, reject) => {
  const sig = init?.signal;
  const fail = () => reject(abortError(sig));
  if (sig?.aborted) { fail(); return; }
  const t = setTimeout(resolve, 60_000);
  if (typeof t.unref === 'function') t.unref();
  sig?.addEventListener('abort', () => { clearTimeout(t); fail(); }, { once: true });
});

const watch = () => {
  let stored = 0;
  const prog = [];
  const onProgress = (p) => {
    prog.push(p);
    if (p.phase !== 'done') return;
    if (p.result) stored++;
    assert.equal(p.done, stored, `${p.id} finished count is the number of stored results, not workers that exited`);
  };
  return { prog, onProgress, stored: () => stored };
};

try {
  // One stored verdict, one aborted in-flight worker, one never started.
  globalThis.fetch = async (_url, init) => {
    const input = JSON.parse(String(init.body)).filter.match(/"([^"]+)"/)[1];
    if (input === 'in0') return new Response(enc.encode('{"_raw":"x","host":"fw-a"}\n'), { status: 200 });
    await hang(init);
    return new Response('', { status: 200 });
  };
  const ac = new AbortController();
  const w = watch();
  const pending = S.scanSources(sources(3), { concurrency: 1, durationS: 10, signal: ac.signal }, w.onProgress);
  for (let i = 0; i < 50 && !w.prog.some((p) => p.phase === 'done' && p.id === 's0' && p.result); i++) {
    await new Promise((r) => setTimeout(r, 10));
  }
  ac.abort();
  const map = await pending;
  assert.equal(map.size, 1);
  assert.ok(map.has('s0') && !map.has('s1') && !map.has('s2'));
  assert.equal(w.stored(), 1);
  const aborted = w.prog.find((p) => p.phase === 'done' && p.id === 's1');
  assert.ok(aborted && !aborted.result, 'the aborted worker still reports done');
  assert.equal(aborted.done, 1, 'the aborted worker does not advance N of M past the stored verdict');

  // Every in-flight worker aborts. "0 of M finished", not the number of workers that exited.
  globalThis.fetch = async (_url, init) => { await hang(init); return new Response('', { status: 200 }); };
  const ac2 = new AbortController();
  const w2 = watch();
  const pending2 = S.scanSources(sources(3), { concurrency: 2, durationS: 10, signal: ac2.signal }, w2.onProgress);
  await new Promise((r) => setTimeout(r, 20));
  ac2.abort();
  const none = await pending2;
  assert.equal(none.size, 0);
  const exited = w2.prog.filter((p) => p.phase === 'done');
  assert.ok(exited.length >= 1, 'aborted workers report done');
  assert.ok(exited.every((p) => p.done === 0 && !p.result), 'abort with nothing stored stays at 0 finished');

  // A stored failure counts. An aborted sibling does not.
  globalThis.fetch = async (_url, init) => {
    const input = JSON.parse(String(init.body)).filter.match(/"([^"]+)"/)[1];
    if (input === 'in0') throw new TypeError('Failed to fetch');
    await hang(init);
    return new Response('', { status: 200 });
  };
  const ac3 = new AbortController();
  const w3 = watch();
  const pending3 = S.scanSources(sources(2), { concurrency: 2, durationS: 10, signal: ac3.signal }, w3.onProgress);
  for (let i = 0; i < 50 && !w3.prog.some((p) => p.phase === 'done' && p.id === 's0'); i++) {
    await new Promise((r) => setTimeout(r, 10));
  }
  ac3.abort();
  const failed = await pending3;
  assert.equal(failed.size, 1);
  assert.ok('error' in failed.get('s0'));
  assert.equal(w3.stored(), 1, 'a stored Capture failed row counts as finished');
  const sibling = w3.prog.find((p) => p.phase === 'done' && p.id === 's1');
  assert.ok(sibling && !sibling.result && sibling.done === 1);
} finally {
  globalThis.fetch = realFetch;
}

console.log('identity-apply-stale tests ok');
