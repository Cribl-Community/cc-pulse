// F8: compact Search alerts card on Setup (source checks). Run: node scripts/test-setup-search-section.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'src/components/SetupAlerts.tsx'), 'utf8');
const css = readFileSync(join(root, 'src/App.css'), 'utf8');
const page = readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8');
let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };

ok(/<Section span=\{12\}/.test(src), 'Section span 12');
ok(/setup-alerts-card/.test(src) && /max-height:\s*120px/.test(css), 'card capped at 120px');
ok(!/include Search in this deploy/.test(src) && /setup-alerts-title/.test(src), 'no include checkbox on the title line (spec 068 D5)');
ok(/saved searches, notifications and lookups/.test(src), 'title-line subtle plan text');
ok(/Reads \$\{settings\.dataset\} \\u00b7 Notify/.test(src), 'Reads … · Notify … line');
ok(!/RouterLink|change in Alerts/.test(src) && !/<a[ >]/.test(src), 'Capra Link only, no bare <a, no link to the old Alerts tab');
ok(/saved searches \\u00b7 \$\{info\.lookups\} lookups/.test(src), 'counts on line 2');
ok(/Refresh period:/.test(src) && /LOAD_ITEMS/.test(src), 'Refresh period shown as text');
ok(!/SelectField/.test(src) && !/label="Refresh period"/.test(src), 'no Refresh period select on Setup');
ok(/info\.outdated > 0/.test(src) && /searches outdated/.test(src), 'outdated Tag only when outdated');
ok(!/roll-call time on the Alerts tab/.test(src), 'no Economy roll-call link on Setup');
ok(!/#[0-9a-fA-F]{3,8}\b/.test(src), 'no hex colors');
ok(/setSearchInfo\(f\.search\)/.test(page) && /info=\{searchInfo\}/.test(page), 'Setup feeds loadFleet search info');
ok(/alerts:\s*inp\.alerts/.test(page), 'the scope decides whether alerts are in the plan');
ok(!/saveSettings\(/.test(page), 'Setup does not call saveSettings');
process.exit(fail ? 1 : 0);