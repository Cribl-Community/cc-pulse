// Spec 080 F10: demo probe data. Run: node scripts/test-demo-probe.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const dir = mkdtempSync(join(root, 'node_modules', '.tmp-demo-probe-'));
const bundle = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=node',
  `--outfile=${join(dir, out)}`, '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
try {
  bundle('src/lib/demo.ts', 'demo.mjs'); bundle('src/lib/keyProbe.ts', 'kp.mjs'); bundle('src/lib/sourceDrawer.ts', 'sd.mjs');
  const D = await import(join(dir, 'demo.mjs'));
  const P = await import(join(dir, 'kp.mjs'));
  const SD = await import(join(dir, 'sd.mjs'));

  const all = D.probeResult();
  const six0 = (r) => !r.input.includes('pantraffic'); // F4 adds a seventh, no-recommendation source
  const rows = all.rows.filter(six0), totals = all.totals.filter(six0);
  const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/080/probe-pack-sources.json'), 'utf8'));
  const six = (r) => !r.input.includes('in_syslog_new');
  ok(totals.length === 6 && rows.every((r) => fx.rows.some((f) => f.input === r.input && f.rule === r.rule && f.senders === r.senders && f.events === r.events)), 'demo rows agree with probe-pack-sources.json');
  ok(fx.totals.filter(six).every((t) => totals.some((d) => d.input === t.input && d.events === t.events)), 'six totals match the fixture');

  const sk = P.sourceKeys(rows, totals, {});
  const rec = (s) => sk.find((x) => x.input.includes(s));
  ok(sk.length === 6 && rec('scalance').recommended === 'json:host' && rec('aruba').recommended === undefined && rec('forescout').recommended === 'json:host'
    && rec('thales').recommended === 'json:host' && rec('checkpoint').recommended === 'ip' && rec('skyhigh').recommended === 'ip', 'sourceKeys on demo data gives the AC2 recommendations (Aruba none)');
  const choice = Object.fromEntries(sk.map((s) => [s.input, s.recommended ?? s.used]));
  const sa = P.sendersAfter(sk, choice);
  ok(sa.before === 7133 && sa.after === 2233, `sendersAfter 7,133 → 2,233 (got ${sa.before} → ${sa.after})`);
  ok(P.listenReady(0, 1000, totals), 'listenReady with the demo totals');

  const caps = await SD.drawerCaptures('wg-prod', rec('scalance').input, async (_g, i, o) => D.demoCapture(i, o));
  const hit = P.captureMismatch(caps.before, rec('scalance').options);
  ok(caps.preview.length > 0 && hit?.rule === 'host', `Scalance before-capture gives the D10 mismatch for rule host (got ${hit?.rule})`);
  ok(P.captureMismatch(caps.preview, rec('scalance').options)?.rule !== 'host', 'the after capture does not show rule host');
  ok(D.probeSamples(rec('scalance').input).length > 0 && D.probeSamples('syslog:other').length === 0, 'probe samples for Scalance only');
} finally { rmSync(dir, { recursive: true, force: true }); }
process.exit(fail ? 1 : 0);
