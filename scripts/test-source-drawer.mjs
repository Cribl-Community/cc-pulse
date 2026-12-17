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

  const c = read('src/components/SourceDrawer.tsx');
  ok(/Drawer[^;]*from '@capra\/core'/.test(c) && /examplesQuery/.test(c) && /captureMismatch/.test(c) && /packReachInfo/.test(c), 'Drawer uses Capra, examplesQuery, captureMismatch, packReachInfo');
  ok(!/recommendKey|rankKeys|onPick/.test(c) && !/caps\.before[^)]*(recommend|pick)/.test(c), 'before samples never ranked or picked');
  ok(/onDetails=\{setDetailSrc\}/.test(read('src/pages/Setup.tsx')), 'Details in Sender keys opens the Drawer');
} finally { rmSync(dir, { recursive: true, force: true }); }
process.exit(fail ? 1 : 0);
