// Spec 070 review: an 80-character display name is shown as 40 characters + an ellipsis + the full
// received name (its 32-character budget, not cut to make room). lead_s is 120 and others_s is 160,
// so the Cribl source still appears in the opened / resolved / reminder headline.
// Run: node scripts/test-alert-asset-s.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-asset-s-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', '--main-fields=module,main', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
build('src/lib/kql.ts', 'k.mjs');
build('src/lib/routes.ts', 'r.mjs');
const K = await import(join(tmp, 'k.mjs'));
const R = await import(join(tmp, 'r.mjs'));

let fails = 0;
const t = (name, ok) => { if (ok) console.log('✔ ' + name); else { fails++; console.log('✘ ' + name); } };

const learning = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
const query = (extra) => K.savedSearches({ dataset: 'pulse_metrics', learning, rollup: 'off', ...extra }).find((x) => x.id === 'pulse_alert_missing').query;
const q = query({});

const DISPLAY = 40;
const RECV = 32;
const ELLIPSIS = '…';
const labelCap = DISPLAY + ELLIPSIS.length + ' ('.length + RECV + ')'.length;
const caps = R.ALERT_CAPS.missing;
t('label cap is 40 + ellipsis + " (" + 32 + ")"', labelCap === 76 && caps.asset_s === labelCap);
t('lead_s and others_s are back to 120 and 160', caps.lead_s === 120 && caps.others_s === 160 && caps.msg_s === 240);
t('no widened display / received / asset constants', R.MISSING_DISPLAY_CAP === undefined && R.MISSING_RECV_CAP === undefined && R.MISSING_ASSET_S_CAP === undefined);

const label = `iff(isempty(display_name),substring(asset,0,${RECV}),strcat(substring(display_name,0,${DISPLAY}),iff(strlen(display_name)>${DISPLAY},"${ELLIPSIS}","")," (",substring(asset,0,${RECV}),")"))`;
const iUrl = q.indexOf('url_encode(asset)');
const iLabel = q.indexOf(label);
const iAssetS = q.indexOf(`asset_s = substring(replace_regex(tostring(asset),_re," "),0,${labelCap})`);
t('link uses the received name, then the label caps display and received apart', iUrl > 0 && iLabel > iUrl && iAssetS > iLabel);
t('ellipsis only when the display name is longer than 40', q.includes(`iff(strlen(display_name)>${DISPLAY},"${ELLIPSIS}","")`));
t('received name is cut only to 32, not a shorter budget', q.includes(`substring(asset,0,${RECV})`) && !q.includes('substring(asset,0,46)') && !q.includes('substring(display_name,0,80)'));
t('asset_s sanitizes the whole label, and the pattern column is not a result', iAssetS > 0 && /project-away display_name,_re/.test(q) && !q.includes('extend _recv'));
t('no extra result column', /project-away display_name\b/.test(q) && R.ALERT_COLUMNS.missing.strings.includes('asset_s') && !R.ALERT_COLUMNS.missing.strings.includes('_re'));

const life = R.lifecycleColumns('missing', 24);
const emitted = [...life.matchAll(/\), 0, (\d+)\)/g)].map((m) => Number(m[1]));
t(`lifecycleColumns emits lead_s ${emitted[0]} and msg_s ${emitted[1]}`, emitted[0] === caps.lead_s && emitted[1] === caps.msg_s && q.includes(`), 0, ${caps.lead_s})`) && q.includes(`), 0, ${caps.msg_s})`));

// 80-character display → 40 + ellipsis + the full received name. The source still fits in the headline.
const display = 'D'.repeat(80);
const received = 'k'.repeat(RECV);
const assetS = `${display.slice(0, DISPLAY)}${ELLIPSIS} (${received})`;
t(`80-character display renders as 40 + ellipsis + the received name (${assetS.length})`, assetS.length === labelCap && assetS.startsWith(display.slice(0, DISPLAY) + ELLIPSIS) && assetS.endsWith(`(${received})`) && !assetS.includes(display));
const exact = 'E'.repeat(DISPLAY);
t('a 40-character display has no ellipsis', `${exact} (${received})`.length === labelCap - ELLIPSIS.length && !`${exact} (${received})`.includes(ELLIPSIS));

const input = 'in_' + 'i'.repeat(caps.input_s - 3);
const wg = 'w'.repeat(caps.worker_group_s);
const team = 't'.repeat(caps.team_s);
const dur = '100000 min';
const fullLead = {
  opened: `${assetS} stopped sending to ${input} (${wg})`,
  reminder: `Reminder: ${assetS} still silent after ${dur}`,
  resolved: `Resolved: ${assetS} is sending to ${input} again after ${dur}`,
  expired: `Closed: ${assetS} forgotten after 30 days; Pulse stopped tracking it`,
};
const lead = Object.fromEntries(Object.entries(fullLead).map(([ev, s]) => [ev, s.slice(0, caps.lead_s)]));
const marker = `(${received})`;
for (const ev of ['opened', 'reminder', 'resolved', 'expired']) {
  t(`${ev} headline keeps 40 characters, the ellipsis and the received name`, lead[ev].includes(display.slice(0, DISPLAY) + ELLIPSIS) && lead[ev].includes(marker));
}
t('opened headline still names the source', lead.opened.includes(`stopped sending to ${input.slice(0, 8)}`));
t('resolved headline still names the source', lead.resolved.includes(`is sending to ${input.slice(0, 8)}`));
t('reminder headline still says the sender is silent', lead.reminder.includes('still silent after'));

for (const load of ['standard', 'fast', 'hourly', 'daily']) {
  const len = query({ searchLoad: load }).length;
  t(`${load}: pulse_alert_missing under 4200 (${len})`, len < 4200);
}

const row = {};
for (const c of R.ALERT_COLUMNS.missing.strings) row[c] = (c === 'severity' || c === 'state' || c === 'event') ? 'critical' : 'x'.repeat(R.ALERT_CAPS.missing[c]);
row.state = 'resolved';
row.event = 'expired';
for (const c of R.ALERT_COLUMNS.missing.numbers) row[c] = '9999';
const longUrl = 'https://main-abcdefgh-ijklmnop.cribl.cloud/search/jobs/1763460000000.12345?group=default_search&tab=results';
const origin = 'https://org.cribl.cloud';
const base = '/app-ui/cc-pulse';
const render = (tpl) => tpl.replace(/\{\{([^}]+)\}\}/g, (_, expr) => {
  if (expr === 'searchResultsUrl') return longUrl;
  if (expr === 'timestamp') return '2026-11-18T10:00:00Z';
  const m = /^resultSet\[0\]\.(\w+)$/.exec(expr);
  if (!m || !(m[1] in row)) throw new Error(`unknown placeholder {{${expr}}}`);
  return row[m[1]];
});
const ev = render(R.alertEvent(0, 'missing'));
const slack = render(R.slackMessage('missing', { origin, base }));
const text = render(R.textMessage('missing', { origin, base }));
t(`alertEvent ≤ 1000 (${ev.length})`, ev.length <= 1000 && JSON.parse(ev).others.length === 160);
t(`slack ≤ 1000 (${slack.length})`, slack.length <= 1000);
t(`text ≤ 1000 (${text.length})`, text.length <= 1000);

if (fails) process.exit(1);
