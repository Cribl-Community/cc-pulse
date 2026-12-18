// Spec 080 F8: the source Drawer (mockup C). Run: node scripts/test-source-drawer.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const read = (f) => readFileSync(join(root, f), 'utf8');

const dir = mkdtempSync(join(root, 'node_modules', '.tmp-source-drawer-'));
try {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/sourceDrawer.ts'), '--bundle', '--format=esm', '--platform=node',
    `--outfile=${join(dir, 'd.mjs')}`, '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
  const D = await import(join(dir, 'd.mjs'));

  const calls = [];
  const grab = async (g, i, o) => { calls.push(o); return [{ _raw: 'x' }]; };
  await D.drawerCaptures('g', 'syslog:p1.in', grab);
  ok(calls.length === 2 && calls[0].point.pack === 'p1' && !calls[0].before && calls[1].point.pack === 'p1' && calls[1].before === true, 'pack source: after-pack and before-pack captures');
  calls.length = 0;
  await D.drawerCaptures('g', 'syslog:in', grab);
  ok(calls.length === 1 && !calls[0].point && !calls[0].before, 'global source: one capture, today\'s body');
  const t = D.beforePackText('p1', 'json:host', 'r7');
  ok(t.includes('Pack p1 changes these events before Pulse sees them') && t.includes('json:host') && t.includes('route r7') && t.includes('measured after the pack'), 'D10 text names pack, rule, route');

  // Spec 088 D2: one capture per source, shared by the Sample events panel and the Details drawer.
  let loads = 0;
  const load = async () => { loads++; return { preview: [{ raw: `e${loads}`, fields: {} }], origin: 'capture' }; };
  D.clearSharedCaptures();
  const first = await D.sharedCapture('g/syslog:in', load);
  const second = await D.sharedCapture('g/syslog:in', load);
  ok(loads === 1 && first === second, 'shared capture: the panel then the drawer take one capture per source');
  await D.sharedCapture('h/syslog:in', load);
  ok(loads === 2, 'shared capture: the same input on another group is another source');
  const again = await D.sharedCapture('g/syslog:in', load, true);
  const after = await D.sharedCapture('g/syslog:in', load);
  ok(loads === 3 && again !== first && after === again, 'Capture again re-runs the capture, and later callers get the new one');
  let n = 0;
  const flaky = async () => { n++; if (n === 1) throw new Error('boom'); return { preview: [], origin: 'capture' }; };
  await D.sharedCapture('g/x', flaky).catch(() => undefined);
  await D.sharedCapture('g/x', flaky);
  ok(n === 2, 'a failed capture is not kept: the next open captures again');
  let e = 0;
  const empty0 = async () => { e++; return { preview: [], origin: 'capture' }; };
  await D.sharedCapture('g/quiet', empty0);
  await new Promise((r) => setTimeout(r, 0));
  await D.sharedCapture('g/quiet', empty0);
  ok(e === 2, 'an empty capture is not kept: a quiet source is captured again on the next open');
  let clock = 1_000_000, f = 0;
  const fresh = async () => { f++; return { preview: [{ raw: `f${f}`, fields: {} }], origin: 'capture' }; };
  const tick = () => clock;
  await D.sharedCapture('g/age', fresh, false, tick);
  clock += D.CAPTURE_FRESH_MS - 1;
  await D.sharedCapture('g/age', fresh, false, tick);
  ok(f === 1, 'a capture younger than CAPTURE_FRESH_MS is shared');
  clock += 2;
  await D.sharedCapture('g/age', fresh, false, tick);
  ok(f === 2 && D.CAPTURE_FRESH_MS === 60_000, 'an older capture is taken again (the drawer captures fresh after a minute)');
  D.clearSharedCaptures();

  // D2: the capture at Pulse's position, and the probe samples for a pack source whose capture is empty.
  const probeRows = [{ raw: 'p', fields: {} }];
  let probed = 0;
  const probe = async () => { probed++; return probeRows; };
  const empty = async () => [];
  const pk = await D.sourceCaptures('g', 'syslog:p1.in', empty, probe);
  ok(pk.origin === 'probe' && pk.preview === probeRows && probed === 1, 'pack source, empty capture: the probe samples');
  const gl = await D.sourceCaptures('g', 'syslog:in', empty, probe);
  ok(gl.origin === 'capture' && gl.preview.length === 0 && probed === 1, 'global source, empty capture: no probe fallback');
  const full = await D.sourceCaptures('g', 'syslog:p1.in', grab, probe);
  ok(full.origin === 'capture' && full.preview.length === 1 && probed === 1, 'pack source with events: the capture, no probe read');
  const none = await D.sourceCaptures('g', 'syslog:p1.in', empty, async () => []);
  ok(none.origin === 'capture' && none.preview.length === 0, 'pack source, no probe samples either: empty capture');

  const c = read('src/components/SourceDrawer.tsx');
  const keys = read('src/components/SetupKeys.tsx');
  ok(/captureOfSource\(/.test(c) && /captureOfSource\(/.test(keys), 'the drawer and the Sample events panel both read captureOfSource (the shared cache)');
  const refresh = (keys.match(/const refresh\s*=\s*async[\s\S]*?const refreshRef/) ?? [''])[0];
  ok(refresh && !/captureOfSource|sharedCapture|drawerCaptures/.test(refresh), 'the 60 s refresh never captures');
  ok(/Capture again/.test(keys) && /take\(true\)/.test(keys) && /in this sample/.test(read('src/lib/keysStep.ts')), 'Capture again re-runs it; the headers count the sample');
  ok(/Drawer[^;]*from '@capra\/core'/.test(c) && /examplesQuery/.test(c) && /captureMismatch/.test(c) && /packReachInfo/.test(c), 'Drawer uses Capra, examplesQuery, captureMismatch, packReachInfo');
  ok(!/recommendKey|rankKeys|onPick/.test(c) && !/caps\.before[^)]*(recommend|pick)/.test(c), 'before samples never ranked or picked');
  ok(/onDetails=\{setDetailSrc\}/.test(read('src/pages/Setup.tsx')), 'Details in Sender keys opens the Drawer');
} finally { rmSync(dir, { recursive: true, force: true }); }
process.exit(fail ? 1 : 0);
