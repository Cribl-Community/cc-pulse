// Spec 072 F7: Key Advisor opened from Check verdict uses scan samples (src/pages/Identity.tsx).
// Run: node scripts/test-identity-scan-advisor.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const id = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8');

const startKa = id.indexOf('function KeyAdvisor');
const page = startKa >= 0 ? id.slice(0, startKa) : id;
// Spec 090 B1: the capture and sample half of the Advisor lives in KeyRuleEditor.tsx, rendered inside KeyAdvisor.
const editor = readFileSync(join(root, 'src/components/KeyRuleEditor.tsx'), 'utf8');
const adv = (startKa >= 0 ? id.slice(startKa, id.indexOf('\nfunction ', startKa + 10)) : '') + editor;

assert.ok(page.includes('openAdvisor'), 'openAdvisor helper opens the Key Advisor');
assert.ok(page.includes('advisorScanSamples'), 'scan samples for the advisor are kept in state');
assert.ok(/scanSamples=\{advisorScanSamples/.test(page), 'KeyAdvisor receives scan samples from check state');
assert.ok(page.includes('setAdvisorScanSamples(undefined)'), 'closing the advisor clears scan-sample open state');
assert.doesNotMatch(page, /onClose=\{\(\) => setParams\(\{\}\)\}/, 'onClose does not only clear the source query');

const cell = id.slice(id.indexOf('function CheckVerdictCell'), id.indexOf('function CheckVerdictTag'));
assert.ok(cell.includes('onVerdict'), 'Check cell accepts a verdict click handler');
assert.ok(/onClick=\{onVerdict\}/.test(cell), 'verdict cell is clickable');
assert.ok(/'error' in result/.test(cell), 'capture error branch is distinct');
const errBranch = cell.split("'error' in result")[1]?.split('return')[1]?.split('onVerdict')[0] ?? '';
assert.doesNotMatch(errBranch, /onClick|onVerdict/, 'Capture failed cell does not open the advisor');

const verdictOpen = page.slice(page.indexOf("id: 'check'"), page.indexOf("id: 'act'"));
assert.ok(verdictOpen.includes('!(\'error\' in r)'), 'only successful scan rows open the advisor');
assert.ok(verdictOpen.includes('r.samples'), 'verdict open passes scan samples');

const actOpen = page.match(/id: 'act'[\s\S]*?openAdvisor\(s\)/);
assert.ok(actOpen, 'Choose key / Change uses openAdvisor without scan samples');

const closeBlock = page.slice(page.indexOf('onClose={() =>'), page.indexOf('onSaved'));
assert.doesNotMatch(closeBlock, /setScanResults/, 'closing the advisor does not clear scan results');

assert.ok(adv.includes('scanSamples?: Sample[]'), 'KeyAdvisor scanSamples prop');
assert.ok(adv.includes("setOrigin('check')"), 'scan open sets check origin');
assert.ok(adv.includes('Check sample from'), 'check origin line names the check');
assert.ok(adv.includes('(not stored)'), 'check samples marked not stored');

const fx = editor.slice(editor.indexOf('useEffect(() =>'), editor.indexOf('const cands = useMemo'));
assert.ok(/if\s*\(scanSamples\s*!==\s*undefined\)/.test(fx), 'scan samples branch runs on open');
const scanBranch = fx.split('if (scanSamples !== undefined)')[1]?.split('if (import.meta.env.DEV && demo)')[0] ?? '';
assert.doesNotMatch(scanBranch, /captureEvents/, 'scan open does not call captureEvents');
assert.doesNotMatch(scanBranch, /\.samples\(/, 'scan open does not load demo samples()');
assert.ok(adv.includes('Capture again'), 'Capture again remains on the advisor');
assert.ok(adv.includes('Capture 25 s'), 'Capture 25 s remains on the advisor');
assert.ok(adv.includes('keyPlan('), 'keyPlan confirmation path unchanged');
assert.ok(adv.includes('old names'), 'old-names warning unchanged');

console.log('identity-scan-advisor tests ok');