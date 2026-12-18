// Spec 086 D9: the demo has one QuickConnect source, http:qc_webhooks → s3_archive, on prod-us.
// Run: node scripts/test-demo-quickconnect.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-demo-qc-'));
const bundle = (entry, name) => {
  const out = join(tmp, `${name}.mjs`);
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, entry), '--bundle', '--format=esm', '--platform=neutral',
    '--define:import.meta.env.DEV=true', `--outfile=${out}`, '--log-level=error'], { stdio: 'pipe' });
  return out;
};
let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };
globalThis.window = { CRIBL_BASE_PATH: '' };
window.parent = window;

const D = await import(bundle('src/lib/demo.ts', 'demo'));
const Q = await import(bundle('src/lib/quickConnect.ts', 'qc'));
const H = await import(bundle('src/lib/health.ts', 'health'));
const R = await import(bundle('src/lib/setupRows.ts', 'rows'));

// The demo source itself.
const qc = D.DEMO_QC_INPUT;
ok(qc?.id === 'qc_webhooks' && qc.type === 'http' && qc.sendToRoutes === false, 'demo has http:qc_webhooks with sendToRoutes false');
ok(qc?.connections?.some((c) => c.output === 's3_archive'), 'qc_webhooks connects to s3_archive');
ok(Q.isQuickConnect(qc) === true, 'isQuickConnect is true for the demo source');
ok(JSON.stringify(Q.quickConnectOutputs(qc)) === '["s3_archive"]', 'quickConnectOutputs = [s3_archive]');

// It is one demo group's input in the health input, and that group gets a warn row.
const input = D.demoHealthInput(Date.now());
const groupsWith = Object.entries(input.inputs ?? {}).filter(([, slot]) => (slot.data ?? []).some((i) => i.id === 'qc_webhooks')).map(([g]) => g);
ok(groupsWith.length === 1 && groupsWith[0] === D.DEMO_QC_GROUP && D.DEMO_QC_GROUP === 'prod-us', `qc_webhooks is on exactly one demo group, prod-us (got ${groupsWith.join()})`);
ok(input.groups.some((g) => g.id === 'prod-us' && g.deployed), 'prod-us is a deployed demo group');
const row = H.healthChecks(input).find((c) => c.id === 'stream.quickconnect.prod-us');
ok(row?.status === 'warn', `the demo health checks have a warn stream.quickconnect.prod-us row (got ${row?.status})`);
ok(row?.detail === '1 source on prod-us uses QuickConnect and bypasses Routes: http:qc_webhooks.', `the warn names the source (got ${row?.detail})`);
const others = H.healthChecks(input).filter((c) => c.id.startsWith('stream.quickconnect.') && c.id !== 'stream.quickconnect.prod-us');
ok(others.every((c) => c.status !== 'warn'), 'no other demo group warns about QuickConnect');

// The Setup fleet shows it locked on prod-us, and the prod-us row says what All skips.
const fleet = D.setupFleet();
const us = fleet.groups.find((g) => g.id === 'prod-us');
const src = us?.sources.find((s) => s.id === 'qc_webhooks');
ok(!!src && src.type === 'http' && src.locked === true && src.picked === false && JSON.stringify(src.quickConnect) === '["s3_archive"]',
  'setupFleet: qc_webhooks is a locked, unpicked QuickConnect source on prod-us');
ok(fleet.groups.filter((g) => g.id !== 'prod-us').every((g) => [...g.sources, ...g.packSources].every((s) => !s.quickConnect)), 'no other demo group has a QuickConnect source');
const rows = Object.fromEntries(R.buildRows(fleet, R.defaultChoices(fleet)).map((r) => [r.name, r]));
ok(rows['prod-us'].sources === Q.everyExceptText(1) && rows['prod-us'].sources === 'Watches every source except 1 on QuickConnect',
  `the demo prod-us Setup row shows the every-except text (got ${rows['prod-us'].sources})`);
ok(rows['prod-us'].total === 4, 'the prod-us count leaves the QuickConnect source out');
const pick = { ...R.defaultChoices(fleet), modes: { ...R.defaultChoices(fleet).modes, 'prod-us': 'pick' }, picks: { ...R.defaultChoices(fleet).picks, 'prod-us': ['in_syslog_us', 'in_hec_us', 'in_kafka_us'] } };
ok(R.buildRows(fleet, pick).find((r) => r.name === 'prod-us').sources === '3 of 4', 'Pick 3 on prod-us reads 3 of 4');

if (fail) { console.log(`test-demo-quickconnect: ${fail} failure(s)`); process.exit(1); }
console.log('test-demo-quickconnect: all passed');
