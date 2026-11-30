// Before you deploy card (spec 044 §3). Run: node scripts/test-before-deploy.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-bd-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/beforeDeploy.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'b.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const B = await import(join(tmp, 'b.mjs'));
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

t('only in-product', B.destinations(['system_notifications']) === 'in-product only' && B.onlyInProduct(['system_notifications']));
t('slack target', B.destinations(['pulse_slack_ops']) === 'slack ops' && !B.onlyInProduct(['pulse_slack_ops']));
t('summary tail', B.summaryTail('hourly', true, ['system_notifications']) === 'checks every hour · alerts to in-product only');
t('unchosen tail', /not chosen yet/.test(B.summaryTail('standard', false, [])));
t('load line has searches a day', /^Every hour · .* · \d+ searches a day$/.test(B.loadLine('hourly')));
t('collapsed line', B.collapsedLine('hourly', ['pulse_slack_ops']) === 'Checks every hour · alerts to slack ops');

const card = readFileSync(join(root, 'src/components/BeforeDeployCard.tsx'), 'utf8');
const setup = readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8');
const lib = readFileSync(join(root, 'src/lib/beforeDeploy.ts'), 'utf8');
t('tiles', ['How often Pulse checks', 'Where alerts go', 'What to watch', 'Before you deploy', 'not chosen yet', 'Recommended:', 'Deployed now:', 'Keep in-product only', 'Add a channel…', 'Choose…'].every((s) => card.includes(s)));
t('runsPerDay from cadenceOf', /runsPerDay/.test(lib + card) && /cadenceOf\(/.test(lib));
t('card never navigates', !/navigate\(|useNavigate|\/settings\/alerts/.test(card + lib));
t('Setup renders both Modals', /<LoadChoiceModal/.test(setup) && /<AddChannelModal/.test(setup) && /<BeforeDeployCard/.test(setup));
t('keep writes add-channel key 1 via KV helper', /dismissNudge\('add-channel', '1'\)/.test(readFileSync(join(root, 'src/components/useKeepInProduct.ts'), 'utf8')) && /useKeepInProduct\(/.test(setup));
t('card sits on the Search view, above the Alerts body (spec 068)', setup.indexOf("view === 'search' && <>") < setup.indexOf('<BeforeDeployCard') && setup.indexOf('<BeforeDeployCard') < setup.indexOf('<Alerts bare'));
t('summary bar repeats choices', /summaryTail\(/.test(setup));
t('choices only initialised from rows', (setup.match(/setChoices\(reseed/g) ?? []).length === 1 && !/setChoices\(null\)/.test(setup));
t('modal save does not touch choices', !/saveLoad[^\n]*setChoices/.test(setup));
if (fail) process.exit(1);
