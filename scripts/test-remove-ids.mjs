// Spec 085 AC1: the Pulse id families (src/lib/removeIds.ts) against every id Pulse writes. Run: node scripts/test-remove-ids.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-ids-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const load = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
};
globalThis.window = { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '', location: { href: 'http://x/', origin: 'http://x' }, addEventListener() {}, removeEventListener() {} };

const S = await load('src/lib/settings.ts', 'settings');
const K = await load('src/lib/kql.ts', 'kql');
const O = await load('src/lib/outdated.ts', 'outdated');
const RT = await load('src/lib/routes.ts', 'routes');
const B = await load('src/lib/backup.ts', 'backup');
const frozen = JSON.parse(readFileSync(join(root, 'scripts/fixtures/085/settings-combos.json'), 'utf8'));

const saved = new Set(['pulse_notify_test']);
for (const combo of Object.values(frozen.combos)) for (const d of K.savedSearches(S.normalizeSettings(combo))) saved.add(d.id);
const notes = new Set(['pulse_notify_test_notification']);
const kinds = ['missing', 'source_down', 'digest', 'long_silence'];
const routeSets = [
  [],
  [1, 2, 3, 4, 5].map((n) => ({ id: `r${n}`, name: `R${n}`, when: n === 1 ? { maxCriticality: 1 } : n === 2 ? { kinds: [kinds[1]] } : n === 3 ? { team: 'net' } : n === 4 ? { input: 'syslog:fw', events: ['fired'] } : { kinds: [kinds[3]] },
    targets: n === 1 ? ['pd_ops'] : n === 5 ? ['slack_net', 'system_email', 'pd_ops'] : ['slack_net'], ...(n === 1 ? { severity: 'critical' } : {}), final: n === 1 })),
  [1, 2, 3, 4, 5].map((n) => ({ id: `r${n}`, name: `R${n}`, when: n === 1 ? { kinds: [kinds[0]] } : n === 2 ? { kinds: [kinds[2]] } : n === 3 ? { maxCriticality: 2 } : n === 4 ? { team: 'app', kinds: [kinds[3]] } : {},
    targets: n === 2 ? ['hook'] : ['pd_ops', 'slack_net'], final: n % 2 === 0 })),
];
const types = { pd_ops: 'pager_duty', slack_net: 'slack', system_email: 'smtp', hook: 'webhook' };
const cls = (alert, waitS, quietM, remindH) => ({ alert, waitS, quietM, remindH });
const LONG = { 1: cls(true, 0, 30, 0), 2: cls(false, 0, 0, 0), 3: cls(true, 432000, 0, 6), 4: cls(true, 0, 0, 0) };
for (const combo of Object.values(frozen.combos)) for (const routes of routeSets) for (const targets of [['slack_net'], ['pd_ops', 'hook'], []]) for (const long of [false, true]) {
  const base = S.normalizeSettings(combo);
  const s = S.normalizeSettings({ ...combo, notify: { ...(base.notify ?? {}), targets, email: targets.length ? 'ops@example.com' : '', routes, ...(long ? { classes: LONG } : {}) } });
  for (const d of [...K.savedSearches(s), ...O.desiredSaved(s, null), ...O.desiredDerived(s, null, types)]) saved.add(d.id);
  for (const d of O.desiredNotifications(s, null, types)) notes.add(d.id);
}
const I = await load('src/lib/removeIds.ts', 'ids');

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

t('exports PULSE_FAMILIES, isPulseSaved, isPulseNotification, isPulseLookup, isPulseDataset',
  Array.isArray(I.PULSE_FAMILIES) && ['isPulseSaved', 'isPulseNotification', 'isPulseLookup', 'isPulseDataset'].every((k) => typeof I[k] === 'function'));
t('every PULSE_FAMILIES RegExp is anchored ^…$', I.PULSE_FAMILIES.length > 0 && I.PULSE_FAMILIES.every((r) => r instanceof RegExp && r.source.startsWith('^') && r.source.endsWith('$')));
const src = readFileSync(join(root, 'src/lib/removeIds.ts'), 'utf8');
t('removeIds.ts imports nothing', !/^\s*import\s/m.test(src) && !/\brequire\(/.test(src));

/* The universe: the real builders, every load combo, both route sets, 3 target sets, long silence on and off. */
t(`universe is wide (${saved.size} saved, ${notes.size} notifications)`, saved.size > 100 && notes.size > 150);
t('universe has _firing copies, slots, both route shapes, all 4 kinds', [...saved].some((id) => /_firing/.test(id)) && [...saved].some((id) => /_s4$/.test(id))
  && [...saved].some((id) => id.startsWith('pulse_route_default_')) && [...saved].some((id) => /^pulse_route_r5_/.test(id))
  && ['missing', 'source_down', 'digest', 'long_silence'].every((k) => [...saved].some((id) => id.startsWith('pulse_route_') && id.includes(k))));
const badS = [...saved].filter((id) => I.isPulseSaved(id) !== true);
t(`isPulseSaved accepts every saved id Pulse writes${badS.length ? ` (rejects ${badS.slice(0, 8).join(', ')})` : ''}`, badS.length === 0);
const badN = [...notes].filter((id) => I.isPulseNotification(id) !== true);
t(`isPulseNotification accepts every notification id Pulse writes${badN.length ? ` (rejects ${badN.slice(0, 8).join(', ')})` : ''}`, badN.length === 0);
t('roll call notifications come from rollCallNotificationIds', RT.rollCallNotificationIds(['slack_net', 'pd_ops', 'pulse_ops_s1']).every((id) => I.isPulseNotification(id)));
t('a target id ending in _s1 (pulse_ops_s1) and its slot copies', ['pulse_alert_missing_notification__pulse_ops_s1', 'pulse_alert_missing_notification__pulse_ops_s1_s3',
  'pulse_alert_missing_route_r2__pulse_ops_s1_s4'].every((id) => I.isPulseNotification(id)));

/* Spec 029's ids: only ever disabled, never deleted, so they are still on old orgs. */
const FORMATS = ['text', 'slack', 'json', 'pager_duty'];
const parents = ['pulse_alert_missing', 'pulse_alert_source_down', 'pulse_alert_long_silence', 'pulse_source_digest'];
let flagged = 0; const bad029 = [];
for (const p of parents) {
  const cands = [];
  for (const sl of ['', '_s1', '_s2', '_s3', '_s4']) {
    for (const f of FORMATS) cands.push(`${p}_notification_${f}${sl}`);
    for (const n of [1, 2, 3, 12]) { cands.push(`${p}_route_r${n}${sl}`); for (const f of FORMATS) cands.push(`${p}_route_r${n}_${f}${sl}`); }
  }
  const stale = new Set([...RT.staleNotifications(p, [], cands), ...RT.staleDefaults(p, [], cands)]);
  flagged += stale.size;
  for (const id of stale) if (I.isPulseNotification(id) !== true) bad029.push(id);
}
t(`isPulseNotification accepts every 029 id staleNotifications / staleDefaults flag (${flagged})${bad029.length ? ` (rejects ${bad029.slice(0, 8).join(', ')})` : ''}`, flagged > 300 && bad029.length === 0);
const legacy = ['pulse_alert_missing_notification_slack', 'pulse_state_notification_pager_duty_s2', 'pulse_alert_source_down_route_r1', 'pulse_alert_missing_route_r2_slack',
  'pulse_alert_missing_route_r2_pager_duty_s1', 'pulse_source_digest_notification_text', 'pulse_alert_missing_notification_json_s4'];
t('legacy 029 examples accepted', legacy.every((id) => I.isPulseNotification(id)));

/* Rejections: user-owned pulse_* ids are left in place. */
const rejS = ['pulse_my_report', 'pulse_route_x', 'pulse_state_backup', 'my_pulse_state', 'pulse_route_r1', 'pulse_route_r1_missing_s9', 'pulse_state2', 'firewall_daily',
  'pulse_route_default_other', 'pulse_route_r1_missing_s1_copy', 'xpulse_state', 'pulse_state_notification', ''];
const accS = rejS.filter((id) => I.isPulseSaved(id) !== false);
t(`isPulseSaved rejects ${rejS.join(', ')}${accS.length ? ` (accepts ${accS.join(', ')})` : ''}`, accS.length === 0);
const rejN = ['pulse_my_report', 'pulse_route_x', 'pulse_state_backup', 'my_pulse_state', 'pulse_my_report_notification', 'my_pulse_state_notification',
  'pulse_state_backup_notification', 'firewall_daily_notification', 'pulse_state', 'pulse_route_x_notification', 'pulse_my_report_route_r1__slack',
  'pulse_my_report_notification_slack', 'pulse_alert_missing_notification_s9', 'pulse_alert_missing_notification_email', 'pulse_alert_missing_route_x', ''];
const accN = rejN.filter((id) => I.isPulseNotification(id) !== false);
t(`isPulseNotification rejects ${rejN.join(', ')}${accN.length ? ` (accepts ${accN.join(', ')})` : ''}`, accN.length === 0);

/* Lookups: exactly LOOKUP_IDS. */
t('isPulseLookup accepts each LOOKUP_IDS entry', B.LOOKUP_IDS.length === 4 && B.LOOKUP_IDS.every((id) => I.isPulseLookup(id) === true));
const otherLk = ['pulse_other.csv', 'pulse_state.csv', 'pulse_seen.csv', 'geo_ip.csv', 'pulse_overrides', 'pulse_assets.csv.bak', 'PULSE_NAMES.CSV', ''];
t('isPulseLookup rejects every other id, other pulse_*.csv included', otherLk.every((id) => I.isPulseLookup(id) === false));

/* Datasets. */
const ds = ['pulse_metrics', 'pulse_metrics_5m', 'pulse_metrics_15m', 'pulse_metrics_1h', 'pulse_metrics_seen', 'pulse_metrics_pq', 'pulse_metrics_pq_5m', 'pulse_metrics_pq_seen',
  'pulse_metrics_old_copy', 'cribl_logs', 'pulse_metrics_30m', 'xpulse_metrics', 'pulse_metricsx'].map((id) => I.isPulseDataset(id, 'pulse_metrics'));
t('isPulseDataset: the dataset, its rollups, _seen and the _pq copies only',
  JSON.stringify(ds) === JSON.stringify([true, true, true, true, true, true, true, true, false, false, false, false, false]));
t('isPulseDataset escapes the dataset name', I.isPulseDataset('a.b_5m', 'a.b') && !I.isPulseDataset('axb_5m', 'a.b'));

/* The org-scan fixture: the families split its pulse_* ids into Pulse's and Left in place. */
const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/085/org-scan.json'), 'utf8'));
const ids = (p) => (fx.reads[p]?.items ?? []).map((x) => x.id);
const fxSaved = ids('/m/default_search/search/saved').filter((id) => I.isPulseSaved(id)).sort();
const fxNotes = ids('/m/default_search/notifications').filter((id) => I.isPulseNotification(id)).sort();
t('org-scan fixture: saved searches matched = expect.saved', JSON.stringify(fxSaved) === JSON.stringify(fx.expect.saved));
t('org-scan fixture: notifications matched = expect.notifications', JSON.stringify(fxNotes) === JSON.stringify(fx.expect.notifications));
const left = [...ids('/m/default_search/search/saved').filter((id) => !I.isPulseSaved(id)), ...ids('/m/default_search/notifications').filter((id) => !I.isPulseNotification(id))]
  .filter((id) => id.startsWith('pulse_'));
t('org-scan fixture: the unmatched pulse_* ids are the Left in place ones', left.every((id) => fx.expect.leftInPlace.includes(id)) && left.length === 4);

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all ok');
