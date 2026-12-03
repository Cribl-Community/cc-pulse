// Spec 070 F10: display names on Groups, Policies, charts, vitals, and Thresholds.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.log(`FAIL ${msg}`); } };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

for (const f of ['src/pages/Groups.tsx', 'src/pages/Policies.tsx', 'src/components/charts.tsx', 'src/components/vitals.tsx', 'src/pages/Thresholds.tsx']) {
  const code = strip(readFileSync(join(root, f), 'utf8'));
  ok(/senderLabel\(/.test(code), `${f} calls senderLabel`);
  ok(/color="subtle"/.test(code), `${f} shows received name in subtle Text (or section description)`);
}

const groups = strip(readFileSync(join(root, 'src/pages/Groups.tsx'), 'utf8'));
ok(/to=\{assetPath\(/.test(groups) && /SenderLink/.test(groups), 'Groups sender links still use assetPath');

const policies = strip(readFileSync(join(root, 'src/pages/Policies.tsx'), 'utf8'));
ok(/to=\{assetPath\(/.test(policies), 'Policies cluster links still use assetPath');

const charts = strip(readFileSync(join(root, 'src/components/charts.tsx'), 'utf8'));
ok(/to=\{assetPath\(/.test(charts), 'charts lane links still use assetPath');

const vitals = strip(readFileSync(join(root, 'src/components/vitals.tsx'), 'utf8'));
ok(/to=\{assetPath\(/.test(vitals), 'vitals tiles still use assetPath');

const thr = strip(readFileSync(join(root, 'src/pages/Thresholds.tsx'), 'utf8'));
ok(/Replay · \$\{selNamed\.label\}/.test(thr) && /selNamed\.received/.test(thr), 'Thresholds replay title uses label; received in description');

const colorRe = /#[0-9a-fA-F]{3,8}\b|rgb\(|rgba\(/;
for (const f of ['src/pages/Groups.tsx', 'src/pages/Policies.tsx', 'src/components/charts.tsx', 'src/components/vitals.tsx', 'src/pages/Thresholds.tsx']) {
  const added = strip(readFileSync(join(root, f), 'utf8'));
  ok(!colorRe.test(added.slice(added.indexOf('senderLabel'))), `${f}: no hardcoded colors near senderLabel`);
}

if (fail) process.exit(1);
console.log('display-names-other-surfaces: ok');