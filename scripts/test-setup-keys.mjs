// Spec 080 F7: the Sender keys step (mockup B): choices, summary, wording, and the hand-off to the final plan and the load picker.
// Run: node scripts/test-setup-keys.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const src = (f) => strip(readFileSync(join(root, f), 'utf8'));

const dir = mkdtempSync(join(root, 'node_modules', '.tmp-setup-keys-'));
try {
  const esb = (s, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, s), '--bundle', '--format=esm', '--platform=node',
    `--outfile=${join(dir, out)}`, '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
  esb('src/lib/keysStep.ts', 'keys.mjs'); esb('src/lib/keyProbe.ts', 'probe.mjs'); esb('src/lib/fleetPlan.ts', 'fleet.mjs');
  const K = await import(join(dir, 'keys.mjs'));
  const P = await import(join(dir, 'probe.mjs'));
  const F = await import(join(dir, 'fleet.mjs'));

  const opt = (rule, senders, matched, extra = {}) => ({ rule, senders, perSlot: 1, churn: 1, matched, changing: false, flags: [], ...extra });
  const mk = (input, options, used, recommended) => ({ worker_group: 'g', input, events: 100, slots: 4, current: 'auto', used, options, recommended, why: 'w' });
  const a = mk('syslog:a', [opt('host', 10, 1), opt('ip', 40, 1, { flags: ['ip'] }), opt('json:x', 0, 0)], 'ip', 'host');
  const b = mk('syslog:b', [opt('ip', 20, 1, { changing: true })], 'ip', undefined);

  ok(K.chosenKeys([a, b], {}).hasOwnProperty('g/syslog:a') && K.chosenKeys([a, b], {})['g/syslog:a'] === 'host', 'the recommended key is preselected');
  ok(!('g/syslog:b' in K.chosenKeys([a, b], {})), 'a source with no recommendation has nothing selected');
  ok(K.chosenKeys([a, b], { 'g/syslog:b': 'ip', 'g/syslog:a': 'ip' })['g/syslog:a'] === 'ip' && K.chosenKeys([a, b], { 'g/syslog:b': 'ip' })['g/syslog:b'] === 'ip', 'a pick wins over the recommendation');
  const s1 = P.sendersAfter([a, b], K.chosenKeys([a, b], {}));
  const s2 = P.sendersAfter([a, b], K.chosenKeys([a, b], { 'g/syslog:a': 'ip' }));
  ok(s1.before === 60 && s1.after === 30 && s2.after === 60, 'sendersAfter follows the selection');
  ok(K.keysSummary(7133, 2233) === "Senders after your choice: about 2,233 (today's keys: 7,133)", 'summary wording');
  ok(K.LISTEN_LONGER === 'Listen longer for a steadier verdict' && K.STEADY_SLOTS === 10 && K.NOT_SEEN === 'not in the events Pulse sees', 'wording and the 10-slot threshold');

  const ui = src('src/components/SetupKeys.tsx');
  ok(/matched === 0/.test(ui) && /<Collapse title=\{`\$\{folded\.length\} \$\{NOT_SEEN\}`\}/.test(ui), 'matched=0 rules are folded under NOT_SEEN');
  ok(/s\.slots < STEADY_SLOTS/.test(ui) && /title=\{LISTEN_LONGER\}/.test(ui), 'Listen longer shows while slots < 10');
  ok(/\/sender-names\?source=/.test(ui) && /Key Advisor/.test(ui), 'no recommendation: the why links to the Key Advisor on that source');
  ok(/>Details<\/Button>/.test(ui) && />Refresh<\/Button>/.test(ui) && /listenQuery\(settings\.dataset/.test(ui), 'Details button per row and the same Refresh as Listen');
  ok(!/method:\s*'(POST|PUT|PATCH|DELETE)'/.test(ui) && !/kvPut|setPackVar/.test(ui), 'the step makes no non-GET call');

  const set = src('src/pages/Setup.tsx');
  ok(/census=\{afterCensus\}/.test(set) && (set.match(/census=\{afterCensus\}/g) ?? []).length === 2, 'both load pickers take the after count');
  ok(/finalTarget\(guided, keysState\?\.sources, chosenNow, group\)/.test(set) && /\.\.\.\(final \? \{ final \} : \{\}\)/.test(set),
    'the Setup targets carry the chosen keys to the final plan, in the guide only');
  ok(!/keysState\?\.current|keysState\.current/.test(set), 'Setup never stands the step\'s read of keys/<group> in for the saved keys');
  ok(/await loadKeys\(g\)/.test(ui) && !/kvGet/.test(ui), 'the step reads keys/<group> with loadKeys: a failed read is an error, not {}');

  // R1: after Measure keys on an existing install (not guided) a Deploy carries no final keys; in the guide only this group's.
  const c = mk('syslog:c', [opt('host', 5, 1)], 'ip', 'host');
  const other = { ...c, worker_group: 'h', input: 'syslog:d' };
  const chosen = K.chosenKeys([a, b, other], {});
  ok(K.finalTarget(false, [a, b, other], chosen, 'g') === undefined, 'outside the guide there is no final plan, even with the keys table read');
  ok(K.finalTarget(true, null, chosen, 'g') === undefined, 'in the guide before the table is read there is no final plan');
  ok(JSON.stringify(K.finalTarget(true, [a, b, other], chosen, 'g')) === JSON.stringify({ keys: { 'syslog:a': 'host' } }), 'in the guide: only this group\'s chosen keys');
  ok(JSON.stringify(K.finalTarget(true, [a, b, other], chosen, 'x')) === JSON.stringify({ keys: {} }), 'a group with no measured source gets no keys of its own (the plan keeps its saved ones)');

  // R4: the same input id on two worker groups is two sources. Picks, recommendations, today's rules and the final keys
  // stay per group: one group's choice never lands in the other group's PULSE_KEYS.
  const g1 = { ...mk('syslog:in_syslog', [opt('host', 10, 1), opt('ip', 40, 1, { flags: ['ip'] })], 'ip', 'host'), worker_group: 'g1' };
  const g2 = { ...mk('syslog:in_syslog', [opt('json:hostname', 7, 1), opt('ip', 25, 1, { flags: ['ip'] })], 'ip', 'json:hostname'), worker_group: 'g2' };
  ok(K.sourceId(g1) === 'g1/syslog:in_syslog' && K.sourceId(g1) !== K.sourceId(g2), 'sourceId is per group and input');
  const both = K.chosenKeys([g1, g2], {});
  ok(both['g1/syslog:in_syslog'] === 'host' && both['g2/syslog:in_syslog'] === 'json:hostname', 'each group keeps its own recommendation for a shared input id');
  ok(JSON.stringify(K.finalTarget(true, [g1, g2], both, 'g1')) === JSON.stringify({ keys: { 'syslog:in_syslog': 'host' } })
    && JSON.stringify(K.finalTarget(true, [g1, g2], both, 'g2')) === JSON.stringify({ keys: { 'syslog:in_syslog': 'json:hostname' } }),
    'finalTarget writes each group\'s own rule into its PULSE_KEYS');
  const picked = K.chosenKeys([g1, g2], { 'g1/syslog:in_syslog': 'ip' });
  ok(picked['g1/syslog:in_syslog'] === 'ip' && picked['g2/syslog:in_syslog'] === 'json:hostname', 'a pick on one group leaves the other group\'s choice alone');
  ok(JSON.stringify(K.finalTarget(true, [g1, g2], picked, 'g2')) === JSON.stringify({ keys: { 'syslog:in_syslog': 'json:hostname' } }), 'the other group\'s final keys ignore that pick');
  const sa = P.sendersAfter([g1, g2], both);
  ok(sa.before === 65 && sa.after === 17, 'sendersAfter totals each group\'s own choice (10 + 7, from 40 + 25)');
  ok(P.sendersAfter([g1, g2], picked).after === 47, 'sendersAfter after a pick on one group only (40 + 7)');
  const cur = K.currentBySource({ g1: { 'syslog:in_syslog': 'host' }, g2: { 'syslog:in_syslog': 'json:hostname' } });
  ok(cur['g1/syslog:in_syslog'] === 'host' && cur['g2/syslog:in_syslog'] === 'json:hostname', 'today\'s rules are kept per group');
  const prow = (wg, rule, senders) => ({ worker_group: wg, input: 'syslog:in_syslog', rule, senders, sender_slots: senders * 4, events: 100, ip_values: 0, port_values: 0 });
  const ptot = (wg) => ({ worker_group: wg, input: 'syslog:in_syslog', asset_src: 'ip', events: 100, slots: 4 });
  const sk = P.sourceKeys([prow('g1', 'ip', 3), prow('g2', 'ip', 5)], [ptot('g1'), ptot('g2')], cur);
  ok(sk.find((s) => s.worker_group === 'g1')?.current === 'host' && sk.find((s) => s.worker_group === 'g2')?.current === 'json:hostname',
    'sourceKeys shows each group\'s own current rule for a shared input id');
  ok(/currentBySource\(current\)/.test(ui) && !/Object\.assign\(merged/.test(ui) && /onPick\(id, /.test(ui) && !/onPick\(s\.input/.test(ui) && /picks\[id\]/.test(ui),
    'the step keys today\'s rules, picks and the selection by sourceId, not by input');

  const settings = { dataset: 'ds', destination: 'dest', searchLoad: 'fast', rollup: {}, learning: {} };
  const plan = F.fleetPlan([{ group: 'g', mode: 'all', inputs: [], final: { keys: { 'syslog:a': 'host' } } }], settings, { alerts: false, enabled: true });
  ok(plan.steps.some((s) => s.id === 'g/keys-final'), 'the group lane has the keys-final step (PULSE_KEYS, probe off)');
  const plain = F.fleetPlan([{ group: 'g', mode: 'all', inputs: [] }], settings, { alerts: false, enabled: true });
  ok(!plain.steps.some((s) => s.id.endsWith('keys-final')), 'without chosen keys the plan has no keys-final step');
} finally { rmSync(dir, { recursive: true, force: true }); }
process.exit(fail ? 1 : 0);
