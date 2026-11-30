// Spec 044 §2 / review R6: on Setup the "Deployed N min ago" clock must move with the page's refresh — the Refresh
// button / the nudge's Refresh action (reloadAll), the end of a refresh cycle, and a deploy — not stay fixed at mount.
// Run: node scripts/test-setup-nudge-clock.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };

/* ── a one-component stand-in for React: useState / useEffect (deps compared) / useCallback / useMemo ── */
const tmp = mkdtempSync(join(tmpdir(), 'pulse-clock-'));
const fakeReact = join(tmp, 'react.mjs');
writeFileSync(fakeReact, `
let slots = [], i = 0, effects = [];
const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, k) => Object.is(x, b[k]));
export function useState(init) {
  const k = i++;
  if (!(k in slots)) slots[k] = { v: typeof init === 'function' ? init() : init };
  const s = slots[k];
  return [s.v, (n) => { s.v = typeof n === 'function' ? n(s.v) : n; }];
}
export function useEffect(fn, deps) {
  const k = i++, prev = slots[k];
  if (!prev || !deps || !same(prev.deps, deps)) effects.push(fn);
  slots[k] = { deps };
}
export function useCallback(fn, deps) { const k = i++; const p = slots[k]; if (!p || !same(p.deps, deps)) slots[k] = { v: fn, deps }; return slots[k].v; }
export function useMemo(fn, deps) { const k = i++; const p = slots[k]; if (!p || !same(p.deps, deps)) slots[k] = { v: fn(), deps }; return slots[k].v; }
/** Renders the hook, runs the effects it scheduled, and renders again so state set by an effect is read. */
export function render(hook) { i = 0; effects = []; hook(); const run = effects; effects = []; run.forEach((f) => f()); i = 0; return hook(); }
export default { useState, useEffect, useCallback, useMemo };
`);
const esbuild = join(root, 'node_modules/.bin/esbuild');
const out = join(tmp, 'ns.mjs');
execFileSync(esbuild, [join(root, 'src/components/useNextSteps.ts'), '--bundle', '--format=esm', '--platform=node',
  `--alias:react=${fakeReact}`, `--external:${fakeReact}`, `--outfile=${out}`], { stdio: 'pipe' });
const gOut = join(tmp, 'g.mjs');
execFileSync(esbuild, [join(root, 'src/lib/guidance.ts'), '--bundle', '--format=esm', '--platform=node', `--outfile=${gOut}`], { stdio: 'pipe' });
globalThis.window = { CRIBL_API_URL: 'http://x/api/v1' };
const NS = await import(out);
const R = await import(fakeReact);
const G = await import(gOut);

ok(typeof NS.useGuideClock === 'function', 'useNextSteps exports useGuideClock');

/* ── the hook: a fixed mount clock is the bug; each refresh signal and bump() must move it ── */
const realNow = Date.now;
let fake = Date.parse('2026-11-26T10:00:00Z');
Date.now = () => fake;
try {
  let deps = [false, 'fleet-1', '2026-11-26T09:50:00Z'];
  let [now, bump] = R.render(() => NS.useGuideClock(deps));
  ok(now === fake, 'the clock starts at mount time');
  fake += 5 * 60000;
  [now] = R.render(() => NS.useGuideClock(deps));
  ok(now === fake - 5 * 60000, 'with nothing refreshed, the clock does not tick on its own (no timer)');
  bump();
  [now, bump] = R.render(() => NS.useGuideClock(deps));
  ok(now === fake, 'bump() (Refresh / the nudge Refresh action) moves the clock to now');
  fake += 7 * 60000;
  deps = [true, 'fleet-1', deps[2]]; R.render(() => NS.useGuideClock(deps));
  fake += 1000; deps = [false, 'fleet-2', deps[2]];
  [now] = R.render(() => NS.useGuideClock(deps));
  ok(now === fake, 'the end of a refresh cycle (loading / fleet change) moves the clock to now');
  fake += 60000; const at = new Date(fake).toISOString();
  deps = [false, 'fleet-2', at];
  [now] = R.render(() => NS.useGuideClock(deps));
  ok(now === fake, 'a deploy (newer deployedAt) moves the clock to now');

  /* ── the nudge text that comes out of it: a deploy from Setup goes 0 min → overdue as the page refreshes ── */
  const base = { setup: 'waiting', deployedAt: at, targets: ['slack'], sources: [], dismissed: {} };
  const first = G.nudges({ ...base, nowMs: now });
  ok(first[0]?.id === 'wait-heartbeats' && /Deployed 0 min ago, about 15 min to go/.test(first[0].body), 'right after the deploy: Deployed 0 min ago, about 15 min to go');
  fake += 31 * 60000; bump();
  [now] = R.render(() => NS.useGuideClock(deps));
  const later = G.nudges({ ...base, nowMs: now });
  ok(later.some((n) => n.id === 'wait-overdue') && !later.some((n) => n.id === 'wait-heartbeats'), '31 min later, after a Refresh: wait-overdue replaces wait-heartbeats');
} finally { Date.now = realNow; }

/* ── Setup wires it: no mount-only clock; reloadAll bumps it; the refresh cycle and the deploy are its deps ── */
const setup = read('src/pages/Setup.tsx');
ok(!/useState\(\s*\(\)\s*=>\s*Date\.now\(\)\s*\)/.test(setup), 'Setup has no mount-only useState(() => Date.now()) clock');
const clock = setup.match(/const \[guideNow, (\w+)\] = useGuideClock\(\[([^\]]*)\]\)/);
ok(!!clock, 'Setup takes guideNow from useGuideClock');
ok(!!clock && /newestDeployment\?\.at/.test(clock[2]) && /\bfleet\b/.test(clock[2]) && /pulseLoading/.test(clock[2]), 'the clock follows the refresh cycle (pulseLoading, fleet) and the deploy (newestDeployment?.at)');
const reload = setup.match(/function reloadAll\(\) \{([\s\S]*?)\n  \}/);
ok(!!clock && !!reload && new RegExp(`\\b${clock[1]}\\(\\)`).test(reload[1]), 'reloadAll (Refresh and the nudge Refresh action) bumps the clock');
ok(/nowMs: guideNow/.test(setup), 'the Next steps nudges read nowMs from that clock');
ok(/if \(n\.id === 'wait-heartbeats'\) \{ reloadAll\(\); return true; \}/.test(setup), "the nudge's Refresh action runs reloadAll");

process.exit(fail ? 1 : 0);
