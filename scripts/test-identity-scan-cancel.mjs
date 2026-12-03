// R2: Cancel, and leaving Identity, must keep every verdict the scan has already finished.
// scanSources returns those rows and omits in-flight ones. The page used to apply that map only
// when the signal was still live, and live progress never wrote a row, so the Check column stayed
// blank for the whole run and after Cancel. Unmount aborts the same controller.
// Run: node scripts/test-identity-scan-cancel.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const page = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8');
const startKa = page.indexOf('function KeyAdvisor');
const id = startKa >= 0 ? page.slice(0, startKa) : page;

const scanFn = id.slice(id.indexOf('const startSourceCheck'), id.indexOf('const cancelSourceCheck'));
assert.doesNotMatch(scanFn, /if\s*\(\s*!ac\.signal\.aborted\s*\)/, 'the scan does not drop its map when the signal is aborted');
assert.doesNotMatch(scanFn, /setScanResults\(\s*new Map\(\s*\)\s*\)/, 'starting a check does not throw away rows except through the keep');
assert.match(scanFn, /if\s*\(\s*p\.result\s*\)\s*noteScanRow\(/, 'a finished source writes its verdict while the scan is still running');
assert.match(scanFn, /commitScanRows\(\s*gen\s*,\s*map\s*\)/, 'the map scanSources returns is committed');
const commitAt = scanFn.indexOf('commitScanRows(gen, map)');
assert.ok(commitAt > 0, 'commitScanRows(gen, map) is in startSourceCheck');
assert.doesNotMatch(scanFn.slice(Math.max(0, commitAt - 220), commitAt), /aborted/, 'commit is not skipped when Cancel or unmount has aborted the signal');
assert.match(scanFn, /noteScanRow\(gen,\s*s\.id/, 'demo writes each finished source as it goes, and stops without clearing them');
assert.match(id, /useState<Map<string, ScanResult>>\(\(\) => scanRows\(\)\)/, 'coming back to the page reads the kept rows');
assert.match(id, /subscribeScanRows\(setScanResults\)/, 'the Check column follows the kept rows');
const unmountFx = id.match(/useEffect\(\s*\(\)\s*=>\s*\(\)\s*=>\s*\{[^}]*\}/);
assert.ok(unmountFx, 'unmount effect exists');
assert.match(unmountFx[0], /abort\(\)/, 'leaving the page aborts the scan');
assert.doesNotMatch(unmountFx[0], /beginScanRows|noteScanRow|commitScanRows|scanRows|setScanResults/, 'leaving the page does not clear finished rows');
assert.match(id, /const cancelSourceCheck = \(\) => \{ scanAbort\.current\?\.abort\(\); \}/, 'Cancel only aborts; it does not clear finished rows');

const tmp = mkdtempSync(join(tmpdir(), 'pulse-scan-cancel-'));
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

const enc = new TextEncoder();
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1' };
const realFetch = globalThis.fetch;
const abortError = (sig) => sig?.reason ?? new DOMException('Aborted', 'AbortError');

globalThis.fetch = async (_url, init) => {
  const input = JSON.parse(String(init.body)).filter.match(/"([^"]+)"/)[1];
  if (input === 'in0') {
    return new Response(enc.encode('{"_raw":"x","host":"fw-a"}\n'), { status: 200 });
  }
  await new Promise((resolve, reject) => {
    const sig = init?.signal;
    if (sig?.aborted) reject(abortError(sig));
    else sig?.addEventListener('abort', () => reject(abortError(sig)), { once: true });
    const t = setTimeout(resolve, 60_000);
    if (typeof t.unref === 'function') t.unref();
  });
  return new Response('', { status: 200 });
};

Keep.resetScanKeepForTests();
const sources = [
  { id: 's0', group: 'g', input: 'in0', spec: 'auto' },
  { id: 's1', group: 'g', input: 'in1', spec: 'auto' },
  { id: 's2', group: 'g', input: 'in2', spec: 'auto' },
];
const ac = new AbortController();
const gen = Keep.beginScanRows();
const seen = [];
const unsub = Keep.subscribeScanRows((m) => { seen.push(m); });
const progress = [];
let settled;
try {
  const pending = S.scanSources(sources, { concurrency: 1, durationS: 10, signal: ac.signal }, (p) => {
    progress.push(p);
    if (p.phase === 'done' && p.result) Keep.noteScanRow(gen, p.id, p.result);
  });
  for (let i = 0; i < 50 && !Keep.scanRows().has('s0'); i++) {
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.ok(Keep.scanRows().has('s0'), 'the Check column gets a row when that source finishes, not only at the end');
  assert.ok(!Keep.scanRows().has('s1'), 'an in-flight source has no row yet');
  const done0 = progress.find((p) => p.phase === 'done' && p.id === 's0');
  assert.ok(done0?.result && !('error' in done0.result), 'done progress carries the stored verdict');
  ac.abort();
  settled = await pending;
  assert.ok(settled.has('s0') && !settled.has('s1') && !settled.has('s2'), 'scanSources keeps the finished source and omits the rest');
  const inflight = progress.find((p) => p.phase === 'done' && p.id === 's1');
  assert.ok(inflight && !inflight.result, 'an aborted in-flight source has no verdict to write');
  Keep.commitScanRows(gen, settled);
  assert.ok(Keep.scanRows().has('s0') && !Keep.scanRows().has('s1'), 'Cancel keeps finished verdicts');
  unsub();
  assert.ok(Keep.scanRows().has('s0'), 'leaving the page does not drop finished verdicts');
  let restored;
  const back = Keep.subscribeScanRows((m) => { restored = m; });
  assert.ok(restored.has('s0') && !restored.has('s1'), 'opening the page again shows the finished verdicts');
  back();

  const newer = Keep.beginScanRows();
  assert.equal(Keep.scanRows().size, 0, 'a new check starts empty');
  Keep.commitScanRows(gen, settled);
  assert.equal(Keep.scanRows().size, 0, 'a late commit from the cancelled check does not overwrite the new one');
  Keep.noteScanRow(gen, 's0', settled.get('s0'));
  assert.equal(Keep.scanRows().size, 0, 'a late progress note from the cancelled check is ignored');
  assert.ok(newer > gen, 'a new check has a newer generation');
} finally {
  ac.abort();
  unsub();
  globalThis.fetch = realFetch;
  Keep.resetScanKeepForTests();
}

assert.ok(seen.some((m) => m.has('s0')), 'subscribers see the row while the scan is running');
console.log('identity-scan-cancel tests ok');
