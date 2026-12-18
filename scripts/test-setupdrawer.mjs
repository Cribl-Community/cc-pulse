// Spec 090 F6: SetupKeyDrawer static checks.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'src/components/SetupKeyDrawer.tsx'), 'utf8');
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log(`FAIL ${m}`); } };
ok(/from '\.\/KeyRuleEditor'/.test(src), 'imports KeyRuleEditor');
ok(/Drawer/.test(src) && /@capra\/core/.test(src), 'Capra Drawer');
for (const s of ['Use this rule', 'Open in Sender names', '/sender-names?source=', 'Listen again to measure this rule.', 'Sender key · ']) ok(src.includes(s), `contains ${s}`);
ok(/onPick\(/.test(src) && /onExtra\(/.test(src), 'calls onPick and onExtra');
ok(/probeRulePlan\(/.test(src) && /<PlanRunner/.test(src), 'probeRulePlan in PlanRunner');
ok(/if \(demo\)/.test(src) && /nowS < win\.endS/.test(src), 'demo and window-open guards');
ok(!/keyPlan/.test(src), 'no keyPlan');

// Review R3: "Open in Sender names" must use the Sender names id (`<group>|<input>`), not the step's sourceId
// (`<group>/<input>`), or Identity.tsx's `tableSrcs.find((s) => s.id === params.get('source'))` finds nothing.
ok(/senderNamesLink\(\{ worker_group: group, input \}\)/.test(src), 'the link is built with senderNamesLink from group and input');
ok(!/encodeURIComponent\(sourceId\)/.test(src), 'the link does not use the step sourceId');
const identity = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8');
ok(identity.includes("tableSrcs.find((s) => s.id === params.get('source'))") && identity.includes('`${e.group}|${e.input}`'),
  'Sender names opens the Advisor by `<group>|<input>` ids');
const dir = mkdtempSync(join(root, 'node_modules', '.tmp-setupdrawer-'));
try {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/keysStep.ts'), '--bundle', '--format=esm', '--platform=node',
    `--outfile=${join(dir, 'keys.mjs')}`, '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
  const K = await import(join(dir, 'keys.mjs'));
  const s = { worker_group: 'g1', input: 'syslog:in_syslog' };
  ok(K.senderNamesSource(s) === 'g1|syslog:in_syslog', 'senderNamesSource is <group>|<input>');
  const link = K.senderNamesLink(s);
  ok(link === `/sender-names?source=${encodeURIComponent('g1|syslog:in_syslog')}`, `senderNamesLink: ${link}`);
  // What Identity.tsx does with it: the query param must equal the Advisor's source id.
  const param = new URLSearchParams(link.split('?')[1]).get('source');
  const ids = [{ group: 'g1', input: 'syslog:in_syslog' }, { group: 'g2', input: 'syslog:in_syslog' }].map((e) => `${e.group}|${e.input}`);
  ok(ids.find((id) => id === param) === 'g1|syslog:in_syslog', 'the link selects the same source in Sender names');
  ok(param !== K.sourceId(s), 'the link is not the step sourceId');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(fail ? `${fail} failed` : 'setupdrawer ok');
process.exit(fail ? 1 : 0);
