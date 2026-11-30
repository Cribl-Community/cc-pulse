// Tests src/lib/settingsDiff.ts (spec 043 §2) and the Alerts tab's pending-changes line.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-sdiff-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, out)}`], { stdio: 'pipe' });
build('src/lib/settingsDiff.ts', 'sd.mjs');
const { pendingChanges, pendingPhrase, pendingLine, pendingList } = await import(join(tmp, 'sd.mjs'));

const B = {
  dataset: 'pulse_metrics', destination: 'pulse_lake', routeFilter: 'x',
  learning: { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 },
  notify: { targets: ['system_notifications'], email: 'ops@acme.io', routes: [], remindH: 0, recovery: true },
  refresh: 60, rollup: 'auto', searchLoad: 'standard', rollCall: { hour: 6, tz: 'UTC', allClear: false },
};
const man = (settings) => ({ app: '0.2.12', at: '2026-11-25T10:00:00Z', load: settings.searchLoad, rollCall: settings.rollCall, dataset: settings.dataset, rollupMode: 'raw', settings, objects: [] });
const one = (rows) => { assert.equal(rows.length, 1, JSON.stringify(rows)); return rows[0]; };

// Nothing changed → [], with both deployed shapes.
assert.deepEqual(pendingChanges(B, B), []);
assert.deepEqual(pendingChanges(man(B), structuredClone(B)), []);
// No record → null (not computed); a manifest without settings → null.
assert.equal(pendingChanges(null, B), null);
assert.equal(pendingChanges(undefined, B), null);
assert.equal(pendingChanges({ objects: [] }, B), null);

// Search load.
let r = one(pendingChanges(man(B), { ...B, searchLoad: 'daily' }));
assert.deepEqual(r, { area: 'Search load', label: 'Search load', now: 'Every 5 minutes (experimental)', after: 'Economy · once a day' });
assert.equal(pendingPhrase(r), 'Search load Every 5 minutes (experimental) → Economy · once a day');
assert.equal(one(pendingChanges(B, { ...B, searchLoad: 'daily' })).after, 'Economy · once a day');
// Spec 046: the standard → fast switch.
r = one(pendingChanges(man(B), { ...B, searchLoad: 'fast' }));
assert.deepEqual(r, { area: 'Search load', label: 'Search load', now: 'Every 5 minutes (experimental)', after: 'Every 15 minutes' });

// Roll call: 06:00 UTC → 07:00 Europe/Paris.
r = one(pendingChanges(man(B), { ...B, rollCall: { hour: 7, tz: 'Europe/Paris', allClear: false } }));
assert.deepEqual(r, { area: 'Roll call', label: 'Roll call', now: '06:00 UTC', after: '07:00 Europe/Paris' });

// Notify + pulse_slack (Slack), − ops@acme.io (Email).
let rows = pendingChanges(man(B), { ...B, notify: { ...B.notify, targets: ['system_notifications', 'pulse_slack'], email: '' } });
assert.equal(rows.length, 2);
assert.ok(rows.every((x) => x.area === 'Notify'));
assert.equal(rows[0].after, '+ pulse_slack (Slack)');
assert.equal(rows[1].after, '− ops@acme.io (Email)');
assert.equal(rows[1].now, 'ops@acme.io (Email)');
// A kind map from Cribl's targets wins over the guess.
assert.equal(pendingChanges(B, { ...B, notify: { ...B.notify, targets: ['pulse_x'] } }, { pulse_x: 'Teams' })[0].after, '+ pulse_x (Teams)');
assert.equal(pendingChanges(B, { ...B, notify: { ...B.notify, targets: [] } })[0].after, '− system_notifications (Cribl notifications)');

// Route r2: added, removed, changed (targets).
const r2 = { id: 'r2', name: 'NOC', when: { criticality: ['high'] }, targets: ['pulse_pd'] };
const withR2 = { ...B, notify: { ...B.notify, routes: [r2] } };
r = one(pendingChanges(B, withR2));
assert.equal(r.area, 'Route');
assert.equal(r.label, 'Route r2');
assert.equal(r.after, 'added · criticality = high → pulse_pd (PagerDuty)');
assert.equal(pendingPhrase(r), 'route r2 added');
r = one(pendingChanges(man(withR2), B));
assert.equal(r.after, 'removed');
assert.equal(pendingPhrase(r), 'route r2 removed');
r = one(pendingChanges(man(withR2), { ...B, notify: { ...B.notify, routes: [{ ...r2, targets: ['pulse_slack'] }] } }));
assert.match(r.after, /^changed \(targets\)/);
assert.equal(r.now, 'criticality = high → pulse_pd (PagerDuty)');
assert.equal(pendingPhrase(r), 'route r2 changed (targets)');
assert.deepEqual(pendingChanges(man(withR2), structuredClone(withR2)), []);

// Dataset.
r = one(pendingChanges(man(B), { ...B, dataset: 'pulse_metrics_pq' }));
assert.deepEqual(r, { area: 'Dataset', label: 'Dataset', now: 'pulse_metrics', after: 'pulse_metrics_pq' });

// Learning thresholds, by name.
r = one(pendingChanges(man(B), { ...B, learning: { ...B.learning, GRACE_S: 120 } }));
assert.deepEqual(r, { area: 'Threshold', label: 'learning.GRACE_S', now: '0', after: '120' });
assert.equal(pendingChanges(B, { ...B, learning: { ...B.learning, K: 4, LOOKBACK: '-48h' } }).map((x) => x.label).join(','), 'learning.K,learning.LOOKBACK');

// A partial, older deployed record: missing areas are skipped, never a crash.
assert.deepEqual(pendingChanges({ settings: { dataset: 'pulse_metrics' }, objects: [] }, B), []);
assert.deepEqual(pendingChanges({ dataset: 'old' }, B).map((x) => x.area), ['Dataset']);
assert.deepEqual(pendingChanges({ settings: { notify: { targets: ['system_notifications'] } }, objects: [] }, B).map((x) => x.label), ['Notify + ops@acme.io']);

// The Alerts line: first three, then +N more.
const many = pendingChanges(man(B), { ...B, searchLoad: 'daily', dataset: 'd2', notify: { ...B.notify, routes: [r2] }, learning: { ...B.learning, K: 4, MIN_GAP: 60 } });
assert.equal(many.length, 5);
assert.equal(pendingLine(many), '5 changes not deployed yet: Search load Every 5 minutes (experimental) → Economy · once a day, route r2 added, Dataset pulse_metrics → d2, +2 more');
assert.equal(pendingLine(many.slice(0, 2)), '2 changes not deployed yet: Search load Every 5 minutes (experimental) → Economy · once a day, route r2 added');
assert.equal(pendingLine(many.slice(0, 1)), '1 change not deployed yet: Search load Every 5 minutes (experimental) → Economy · once a day');
assert.equal(pendingList(many.slice(0, 4)), 'Search load Every 5 minutes (experimental) → Economy · once a day, route r2 added, Dataset pulse_metrics → d2, +1 more');

// The Alerts tab wires the three states, with Capra only and no browser storage.
const alerts = readFileSync(join(root, 'src/pages/Alerts.tsx'), 'utf8');
const has = (re, msg) => assert.ok(re.test(alerts), `Alerts.tsx: ${msg}`);
assert.ok(!/Changes here apply when you deploy from Setup/.test(alerts), 'Alerts.tsx: the old line is gone');
has(/pendingChanges\(deployed, settings, kinds\)/, 'computes pendingChanges');
has(/\$\{pending\.length\} \$\{pending\.length === 1 \? 'change' : 'changes'\} not deployed yet: \$\{pendingList\(pending\)\}/, 'shows the k-changes line');
has(/<Button [^\n]*navigate\('\/settings\/setup\?view=search'\)[^\n]*>Deploy from Setup<\/Button>/, 'a Deploy from Setup button (alone) and, hosted by Setup, a Deploy Search button');
has(/onClick=\{onDeploy\}>Deploy Search<\/Button>/, 'a Deploy Search button when Setup hosts it');
has(/Everything here is deployed\./, 'the nothing-pending line');
has(/Pulse can't tell what is deployed yet: the next deploy records it\./, 'the no-manifest line');
has(/loadSearchManifest\(\)/, 'reads deployments/search');
const sd = readFileSync(join(root, 'src/lib/settingsDiff.ts'), 'utf8');
for (const s of [alerts, sd]) assert.ok(!/\b(localStorage|sessionStorage|indexedDB)\b|document\.cookie/.test(s));
assert.ok(!/style=\{|#[0-9a-fA-F]{3,6}\b/.test(sd));
assert.ok(!/\bfetch\(|kvGet|kvPut/.test(sd), 'settingsDiff.ts is pure');
console.log('settings-diff ok');
