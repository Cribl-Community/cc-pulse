/* Demo data for `npm run dev` outside Cribl only (state.tsx imports it behind import.meta.env.DEV).
   Shapes match the rows of entityQuery / sourceQuery / activityQuery / fleetQuery / gapsQuery / samplesQuery. */
import type { Row } from './api';
import type { SeenRow } from './seen';
import type { ClassRule, Clusters, Inventory } from './inventory';
import type { Window } from './maintenance';
import type { Win } from './timescope';
import { DEFAULT_SETTINGS, type AppSettings } from './settings';
import type { NameRow } from './keyProbe';
import { cadenceOf, type SearchLoad } from './cadence';
import type { GuidanceInput, NudgeId } from './guidance';
import type { HealthInput } from './health';
import { knownSendersKey, seed as seedKnown, type KnownSenders, type KnownSources } from './novelty';

/** The demo install's settings: stored on the experimental `standard` load (every 5 minutes), so its Alert and Switch show in demo mode. */
export const demoSettings = (): AppSettings => ({ ...DEFAULT_SETTINGS, searchLoad: 'standard', accuracy: { 'prod-eu': 3600 } });

type R = [group: string, input: string, asset: string, state: string, gap: number, silent: number, lag: number, key: string, signal?: string];
const A: R[] = [
  ['prod-eu', 'syslog:in_syslog:tcp', 'fw-par-edge-01', 'missing', 60, 2820, 4, 'host'],
  ['prod-eu', 'syslog:in_syslog:tcp', 'fw-par-edge-02', 'ok', 60, 20, 3, 'host'],
  ['prod-eu', 'syslog:in_syslog:tcp', 'sw-lyon-core-03', 'late', 120, 250, 2, 'host'],
  ['prod-eu', 'syslog:in_syslog:tcp', 'lb-f5-ext-01', 'ok', 30, 5, 1, 'host'],
  ['prod-eu', 'syslog:in_syslog:tcp', 'vpn-gw-02', 'ok', 300, 40, 6, 'host', 'low_volume'],
  ['prod-eu', 'syslog:in_syslog:tcp', 'dns-int-01', 'ok', 60, 10, 1, 'host'],
  ['prod-eu', 'syslog:in_syslog:tcp', 'ntp-01', 'late', 600, 30, 0, 'ip'],
  ['prod-eu', 'http:in_splunk_hec:cribl', 'app-payments-7f9c', 'missing', 15, 1260, 2, 'host'],
  ['prod-eu', 'http:in_splunk_hec:cribl', 'app-payments-2b1d', 'missing', 15, 1250, 2, 'host'],
  ['prod-eu', 'http:in_splunk_hec:cribl', 'app-checkout-11', 'ok', 20, 4, 1, 'host'],
  ['prod-eu', 'http:in_splunk_hec:cribl', 'app-search-04', 'acked', 30, 900, 1, 'host'],
  ['prod-eu', 'tcp:in_pan_traffic', '007200001234', 'ok', 5, 2, 3, 'csv:2'],
  ['prod-eu', 'tcp:in_pan_traffic', '007200001377', 'delayed', 5, 3, 1840, 'csv:2', 'delayed'],
  ['prod-eu', 'tcp:in_fortigate', 'FGT-LYS-02', 'missing', 60, 1900, 2, 'kv:devname'],
  ['prod-eu', 'tcp:in_fortigate', 'FGT-LYS-01', 'ok', 60, 12, 2, 'kv:devname'],
  ['prod-eu', 'tcp:in_fortigate_nat', '10.9.9.9', 'ok', 60, 12, 2, 'host'],
  ['prod-eu', 'tcp:in_cef_syslog', '10.0.0.1', 'ok', 60, 12, 2, 'host'],
  ['prod-eu', 'tcp:in_cef_syslog', '10.0.0.2', 'ok', 60, 14, 2, 'host'],
  ['prod-eu', 'tcp:in_cef_syslog', '10.0.0.3', 'ok', 60, 11, 2, 'host'],
  ['prod-eu', 'tcp:in_cef_syslog', '10.0.0.4', 'ok', 60, 10, 2, 'host'],
  ['04-2025', 'http:in_http_hostmiss:cribl', 'lab-host-a', 'ok', 60, 30, 0, 'host'],
  ['04-2025', 'http:in_http_hostmiss:cribl', 'lab-host-b', 'late', 60, 450, 0, 'host'],
  ['04-2025', 'http:in_http_hostmiss:cribl', 'lab-host-c', 'ok', 60, 12, 0, 'host'],
  ['04-2025', 'http:in_http_hostmiss:cribl', 'lab-host-d', 'muted', 60, 9000, 0, 'host'],
  ['04-2025', 'datagen:pantraffic', 'localhost', 'ok', 1, 1, 70, 'host'],
  ['04-2025', 'collection:cribl-mist-rest-io_1-0-0.in_mist', 'simon duchene simon.duchene@gmail.com', 'delayed', 900, 470, 275000, 'host', 'delayed'],
  ['edge-paris', 'wef:in_windows_events', 'DC-PAR-01', 'ok', 45, 15, 2, 'field:Computer'],
  ['edge-paris', 'wef:in_windows_events', 'DC-PAR-02', 'ok', 45, 22, 2, 'field:Computer'],
  ['edge-paris', 'wef:in_windows_events', 'FS-PAR-07', 'maintenance', 180, 3600, 5, 'field:Computer'],
  ['edge-paris', 'wef:in_windows_events', 'PRT-PAR-12', 'learning', 900, 120, 0, 'field:Computer'],
  ['edge-paris', 'wef:in_windows_events', 'WKS-PAR-0441', 'ok', 600, 300, 480, 'field:Computer'],
  ['edge-paris', 'syslog:in_syslog_edge:udp', 'ap-par-wifi-01', 'ok', 120, 60, 1, 'ip'],
  ['edge-paris', 'http:in_iot:cribl', '(source)', 'ok', 30, 8, 1, 'none'],
];
// A realistic estate around the named senders: switches and k8s pods that are mostly fine.
let seed = 11; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
for (const [g, i, p, count, gap] of [['prod-eu', 'syslog:in_syslog:tcp', 'sw-par-acc-', 34, 120], ['prod-eu', 'http:in_splunk_hec:cribl', 'app-k8s-', 22, 30], ['edge-paris', 'wef:in_windows_events', 'WKS-PAR-0', 26, 600]] as const)
  for (let k = 0; k < count; k++) A.push([g, i, `${p}${100 + k}`, rnd() < 0.05 ? 'late' : 'ok', gap, rnd() * gap * 1.4, 1 + Math.round(rnd() * 8), i.startsWith('wef') ? 'field:Computer' : 'host']);

const tol = (gap: number) => Math.max(300, Math.min(3 * gap, 14400));
const now = () => Math.floor(Date.now() / 1000);
const TOL_OVERRIDE: Record<string, number> = { 'lab-host-b': 600 };

export const entities = (): Row[] => A.map(([g, i, a, st, gap, silent, lag, key, signal]) => ({
  worker_group: g, input: i, asset: a, state: st, raw_state: ['acked', 'maintenance'].includes(st) ? 'missing' : st === 'delayed' ? 'ok' : st,
  signal: signal ?? '', silent_min: Math.round(silent / 6) / 10, tolerance_s: TOL_OVERRIDE[a] ?? tol(gap),
  expected_gap_s: gap, active_min: st === 'learning' ? 4 : 1200, events: Math.round(86400 / gap * 12), events_1h: Math.round(3600 / gap * 12 * (signal === 'low_volume' ? 0.2 : 1)),
  vol_ratio: signal === 'low_volume' ? 0.2 : 1, max_lag_s: lag, lag_now_s: lag, min_lag_s: 0, key_src: key, maintenance: st === 'maintenance' ? 'Patch Tuesday' : '',
  last_seen: now() - silent - 60, last_seen_utc: new Date((now() - silent - 60) * 1000).toISOString().slice(0, 19) + 'Z',
}));

/** Spec 084: the demo's 30-day memory (_seen). Two known senders the snapshot no longer has, so the Overview and
 *  Senders show them as not_seen ("not seen since …"), and one past ROLL_CALL_FORGET_D, which never shows. */
export const seenRows = (): SeenRow[] => {
  const t = now(), d = 86400;
  return [
    { worker_group: 'prod-eu', input: 'syslog:in_syslog:tcp', asset: 'fw-par-old-01', first_seen: t - 25 * d, last_seen: t - 3 * d - 4 * 3600 },
    { worker_group: 'prod-eu', input: 'http:in_splunk_hec:cribl', asset: 'app-legacy-09', first_seen: t - 28 * d, last_seen: t - 9 * d },
    { worker_group: 'prod-eu', input: 'syslog:in_syslog:tcp', asset: 'sw-retired-07', first_seen: t - 60 * d, last_seen: t - 31 * d },
  ];
};
export const sources = (): Row[] => [...new Set(A.map((x) => `${x[0]}|${x[1]}`))].map((k) => {
  const [g, i] = k.split('|'); const l = A.filter((x) => x[0] === g && x[1] === i);
  const c = (s: string) => l.filter((x) => x[3] === s).length;
  return { worker_group: g, input: i, expected: c('ok') + c('late') + c('missing') + c('delayed'), current: c('ok') + c('late') + c('delayed'), missing: c('missing'), late: c('late'),
    learning: c('learning'), muted: c('muted'), missing_list: l.filter((x) => x[3] === 'missing').map((x) => x[2]), health: c('missing') ? 'degraded' : 'healthy' };
});

/** Deterministic day-shaped series that goes silent for the last `silent` seconds. */
export function series(asset: string, gap: number, silent: number, state: string, span: number, bins: number): number[] {
  let s = [...asset].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const silentBins = ['ok', 'learning', 'delayed'].includes(state) ? 0 : Math.ceil(silent / span);
  return Array.from({ length: bins }, (_, i) => {
    if (state === 'learning' && i < bins * 0.8) return 0;
    if (i >= bins - silentBins) return 0;
    if (asset === 'fw-par-edge-01' && Math.abs(i - Math.round(bins * 0.42)) <= Math.max(0, Math.round(480 / span) - 1)) return 0; // an earlier short blip
    if (asset === 'sw-lyon-core-03' && span <= 60 && (i % 211 === 0 || i % 347 === 0)) return 0;
    const day = 0.55 + 0.45 * Math.sin((i / bins) * Math.PI * 2 - 1.2);
    const v = (span / gap) * day * (0.75 + r() * 0.5);
    return span <= 60 && gap > 60 ? (r() < 60 / gap ? 1 : 0) : Math.max(0, Math.round(v));
  });
}
/** Per-sender activity over `win` in bins of `span` seconds (bins end at win.to). Senders silent now stay silent
 *  only for the part of their silence that falls inside the window. */
export function activity(win: Win, span: number): Record<string, number[]> {
  const bins = Math.max(1, Math.ceil((win.to - win.from) / span)), behind = Math.max(0, now() - win.to);
  return Object.fromEntries(A.map(([g, i, a, st, gap, silent]) => [`${g}|${i}|${a}`, series(a, gap, Math.max(0, silent - behind), st, span, bins)]));
}
export const entitySeries = (asset: string, span: number, bins: number) => {
  const x = A.find((r) => r[2] === asset); return x ? series(x[2], x[4], x[5], x[3], span, bins) : new Array(bins).fill(0);
};

/** Fleet heartbeat over `win` in bins of `span` seconds: a short dip about a fifth of the way in (a blip under
 *  tolerance) and the drop of the last half hour before now. */
export function fleet(win: Win, span: number): Row[] {
  const bins = Math.max(1, Math.ceil((win.to - win.from) / span)), end = Math.floor(win.to / span) * span, t = now();
  let s2 = 5; const r = () => ((s2 = (s2 * 9301 + 49297) % 233280) / 233280);
  const total = A.length, dip = Math.round(bins * 0.215), dipW = Math.max(1, Math.round(600 / span));
  return Array.from({ length: bins }, (_, i) => {
    const b = end - (bins - 1 - i) * span;
    const day = 0.55 + 0.45 * Math.sin(((b % (bins * span)) / (bins * span)) * Math.PI * 2 - 1.3);
    let events = 4200 * (span / 300) * day * (0.92 + r() * 0.16), assets = total - 3 - (r() < 0.08 ? 1 : 0);
    if (i >= dip && i < dip + dipW) { events *= 0.8; assets -= 2; }
    if (b + span > t - 1800) { events *= 0.72; assets -= 4; }
    return { b, events: Math.round(events), assets };
  });
}

/* Gap fixture: [sender name (`asset` field), where the silence ends as a fraction of the window back from its end, length in s, also in the previous period]. */
const GAPS: [string, number, number, boolean][] = [
  ['fw-par-edge-01', 0.583, 480, true], ['lab-host-c', 0.0625, 1080, false], ['sw-lyon-core-03', 0.25, 900, true], ['sw-lyon-core-03', 0.5, 840, true],
  ['sw-lyon-core-03', 0.75, 780, false], ['vpn-gw-02', 0.347, 2400, true], ['DC-PAR-02', 0.833, 600, false], ['app-k8s-104', 0.104, 400, true], ['app-k8s-111', 0.105, 420, true],
];
/** Gap ledger over `win`, its previous period, and the MAX_GAP padding before it: a few silences, some over
 *  tolerance (incidents) and some under (blips). Every gap ends at or before win.to. */
export function gaps(win: Win, maxGap: number): Row[] {
  const dur = win.to - win.from, prevTo = win.from, prevFrom = win.from - dur;
  const g = (asset: string, end: number, secs: number) => { const x = A.find((r) => r[2] === asset)!; return { worker_group: x[0], input: x[1], asset, gap_start: end - secs, gap_end: end, gap_s: secs }; };
  const cur = GAPS.map(([a, frac, secs]) => g(a, win.to - frac * dur, secs));
  const prev = GAPS.filter((x) => x[3]).map(([a, frac, secs]) => g(a, prevTo - frac * dur, secs));
  // One silence that began in the padding before the previous period and ran into it.
  const pad = Math.min(maxGap, Math.floor(maxGap / 2) + Math.min(600, Math.floor(dur / 4)));
  return [...cur, ...prev, g('DC-PAR-01', prevFrom - Math.floor(maxGap / 2) + pad, pad)];
}

/** Demo inputs with dedicated Key Advisor sample rows (relay / better-key sources for spec 072). */
export const DEMO_RELAY_INPUT = 'tcp:in_fortigate_nat';
export const DEMO_BETTER_INPUT = 'tcp:in_cef_syslog';

const RELAY_HOST = '10.9.9.9';

function relayDemoSamples(input: string, t: number): Row[] {
  const devs = ['FGT-PAR-01', 'FGT-PAR-02', 'FGT-PAR-03', 'FGT-PAR-04'];
  const rows: Row[] = [];
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < devs.length; i++) {
      rows.push({
        _time: t - (round * devs.length + i) * 60,
        input,
        worker_group: 'prod-eu',
        src_ip: RELAY_HOST,
        raw_sample: `date=2026-12-01 time=07:0${round}:${String(10 + i).padStart(2, '0')} devname="${devs[i]}" devid="FG100F100${i + 1}" type="traffic" srcip=192.168.${i + 1}.5 action="accept"`,
        fields_json: JSON.stringify({ host: RELAY_HOST }),
      });
    }
  }
  return rows;
}

function betterDemoSamples(input: string, t: number): Row[] {
  const rows: Row[] = [];
  for (let round = 0; round < 2; round++) {
    for (let i = 1; i <= 4; i++) {
      const ip = `10.0.0.${i}`;
      rows.push({
        _time: t - (round * 4 + i - 1) * 60,
        input,
        worker_group: 'prod-eu',
        src_ip: ip,
        raw_sample: `CEF:0|Vendor|FW|1.0|100|conn|3|src=172.16.${i}.9 dst=8.8.8.8 dvchost=fw-lyon-${String(i).padStart(2, '0')} act=allow`,
        fields_json: JSON.stringify({ host: ip }),
      });
    }
  }
  return rows;
}

/** PAN-OS traffic CSV. Column 3 (csv:2) is the serial; the source address is also the sample's src_ip. */
function panCsvLine(i: number, serial: string): string {
  const ss = String(i % 60).padStart(2, '0');
  return `1,2026/11/08 18:${ss}:01,${serial},TRAFFIC,end,2561,2026/11/08 18:${ss}:01,10.1.${i % 7}.5,8.8.8.8,0.0.0.0,0.0.0.0,allow-web,,,ssl,vsys1,trust,untrust,ethernet1/1,ethernet1/2,log-fwd,2026/11/08 18:00:01,${4000 + i},1,5${i}221,443,0,0,0x400000,tcp,allow,5432,1234,4198,24,2026/11/08 18:00:00,8,any,0,${7000000 + i * 13},0x0,10.0.0.0-10.255.255.255,United States,0,13,11,tcp-fin,0,0,0,0,,PA-3260-PAR-${i % 4 < 2 ? 'A' : 'B'},from-policy`;
}

function panDemoSamples(input: string, t: number, group: string, count: number, serialAt: (i: number) => string): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    _time: t - i * 300, input, worker_group: group, src_ip: `10.1.${i % 7}.5`,
    raw_sample: panCsvLine(i, serialAt(i)),
    fields_json: JSON.stringify({ host: 'localhost', sourcetype: 'pan:traffic', cribl_breaker: 'Break on newlines' }),
  }));
}

/** FortiGate traffic for tcp:in_fortigate: devname is the sender, one address per device (not the NAT relay). */
function fortigateDemoSamples(input: string, t: number): Row[] {
  const devs = ['FGT-LYS-01', 'FGT-LYS-02'];
  const rows: Row[] = [];
  for (let round = 0; round < 4; round++) {
    for (let i = 0; i < devs.length; i++) {
      rows.push({
        _time: t - (round * devs.length + i) * 60,
        input,
        worker_group: 'prod-eu',
        src_ip: `10.8.${i + 1}.5`,
        raw_sample: `date=2026-12-01 time=07:0${round}:${String(10 + i).padStart(2, '0')} devname="${devs[i]}" devid="FG100F200${i + 1}" type="traffic" srcip=10.8.${i + 1}.9 action="accept"`,
        fields_json: JSON.stringify({ host: devs[i] }),
      });
    }
  }
  return rows;
}

/** Switch syslog that belongs to syslog:in_syslog:tcp (sw-par-acc-*), not to every other input. */
function syslogSwitchSamples(input: string, t: number): Row[] {
  return Array.from({ length: 10 }, (_, i) => ({
    _time: t - i * 600, input, worker_group: 'prod-eu', src_ip: `10.0.0.${10 + (i % 3)}`,
    raw_sample: `<134>Nov  8 18:${String(i).padStart(2, '0')}:00 sw-par-acc-1${i % 3}0 %LINK-3-UPDOWN: Interface Gi1/0/${i}, changed state to up`,
    fields_json: JSON.stringify({ host: `sw-par-acc-1${i % 3}0` }),
  }));
}

/** The input ids that `samples()` serves with that source's own rows. Other inputs get none. */
export function sampleInputs(): string[] {
  return [
    'syslog:in_syslog:tcp',
    'tcp:in_pan_traffic',
    'tcp:in_fortigate',
    'datagen:pantraffic',
    'collection:cribl-mist-rest-io_1-0-0.in_mist',
    DEMO_RELAY_INPUT,
    DEMO_BETTER_INPUT,
  ];
}

/** Key Advisor and Check samples: only events that belong to this input. No demo events returns []. */
export function samples(input: string): Row[] {
  const t = now();
  if (input === DEMO_RELAY_INPUT) return relayDemoSamples(input, t);
  if (input === DEMO_BETTER_INPUT) return betterDemoSamples(input, t);
  if (input === 'tcp:in_pan_traffic') return panDemoSamples(input, t, 'prod-eu', 8, (i) => (i % 2 ? '007200001377' : '007200001234'));
  if (input === 'tcp:in_fortigate') return fortigateDemoSamples(input, t);
  if (input === 'syslog:in_syslog:tcp') return syslogSwitchSamples(input, t);
  if (input.startsWith('datagen:pantraffic')) return panDemoSamples(input, t, '04-2025', 24, (i) => `00720000${1234 + (i % 4)}`);
  if (input.startsWith('collection:')) return Array.from({ length: 12 }, (_, i) => ({ _time: t - i * 900, input, worker_group: '04-2025', src_ip: '',
    raw_sample: JSON.stringify({ device_id: `5c5b35${(i % 3)}f00a1`, device_name: ['AP-Lobby', 'AP-Floor2', 'AP-Lab'][i % 3], type: 'ap', org_id: 'f0d2', site_name: 'Paris HQ', admin_name: 'simon duchene simon.duchene@gmail.com', timestamp: t - i * 900 }),
    fields_json: JSON.stringify({ host: 'simon duchene simon.duchene@gmail.com', device_name: ['AP-Lobby', 'AP-Floor2', 'AP-Lab'][i % 3], site_name: 'Paris HQ', type: 'ap' }) }));
  return [];
}

export const inventory = (): Inventory => ({
  'ntp-01': { name: 'ntp-paris-01' },
  'fw-par-edge-01': { criticality: 1, team: 'Network Ops', contact: '#netops-oncall', environment: 'prod', location: 'Paris DC2', description: 'Perimeter firewall, edge pair A', runbook: 'https://wiki.example.com/netops/fw', tags: 'perimeter, pci', cluster: 'fw-par-edge' },
  'fw-par-edge-02': { criticality: 1, team: 'Network Ops', contact: '#netops-oncall', environment: 'prod', location: 'Paris DC2', cluster: 'fw-par-edge' },
  'FGT-LYS-01': { criticality: 2, team: 'Network Ops', cluster: 'fgt-lyon' }, 'FGT-LYS-02': { criticality: 2, team: 'Network Ops', cluster: 'fgt-lyon' },
  'sw-lyon-core-03': { criticality: 2, team: 'Network Ops', contact: '#netops-oncall', environment: 'prod', location: 'Lyon' },
  'app-payments-7f9c': { criticality: 1, team: 'Payments', contact: '#payments-oncall · payments@example.com', environment: 'prod', description: 'Checkout API pod, HEC forwarder', runbook: 'https://wiki.example.com/payments/logging', tags: 'pci, k8s' },
  'app-payments-2b1d': { criticality: 1, team: 'Payments', contact: '#payments-oncall', environment: 'prod', tags: 'pci, k8s' },
  'app-checkout-11': { criticality: 1, team: 'Payments', environment: 'prod' },
  'DC-PAR-01': { criticality: 1, team: 'Identity', environment: 'prod', cluster: 'dc-par' }, 'DC-PAR-02': { criticality: 1, team: 'Identity', environment: 'prod', cluster: 'dc-par' },
  'lab-host-b': { criticality: 4, team: 'SE Lab', environment: 'lab' },
});
export const clusters = (): Clusters => ({ 'fw-par-edge': { min_pct: 50, description: 'Paris edge firewall pair' }, 'fgt-lyon': { min_pct: 50 }, 'dc-par': { min_pct: 50, description: 'Paris domain controllers' } });
export const rules = (): ClassRule[] => [
  { id: 'switches', match: '^sw-', set: { team: 'Network Ops', criticality: 3, environment: 'prod' } },
  { id: 'k8s pods', match: '^app-k8s-', set: { team: 'Platform', criticality: 2, tags: 'k8s' } },
  { id: 'workstations', match: '^WKS-', set: { team: 'Workplace', criticality: 4 } },
];
export const windows = (): Window[] => { const t = now(); return [
  { id: 'w1', scope: 'g:edge-paris', start: t - 1800, end: t + 5400, reason: 'Patch Tuesday' },
  { id: 'w2', scope: 'i:prod-eu|tcp:in_pan_traffic', start: t + 86400, end: t + 90000, reason: 'PAN-OS upgrade' },
]; };
const DEMO_KEY_INPUT = 'http:in_http_hostmiss:cribl';
let demoKeyAtS = 0;
const keyAtS = () => (demoKeyAtS ||= now() - 240);

/** Demo: hostmiss was re-keyed from field:lab to host about four minutes ago. */
export const keyChanges = (): Record<string, Record<string, { input: string; spec: string; prev: string; atS: number }>> => ({
  '04-2025': { [DEMO_KEY_INPUT]: { input: DEMO_KEY_INPUT, spec: 'host', prev: 'field:lab', atS: keyAtS() } },
});

export const keyCount = (_input: string): { asset: string; key_src: string; last_seen: number }[] => {
  const at = keyAtS();
  return [
    ...['lab-host-a', 'lab-host-b', 'lab-host-c', 'lab-host-d'].map((asset) => ({ asset, key_src: 'host', last_seen: at + 200 })),
    { asset: 'hostmiss', key_src: 'field:lab', last_seen: at + 20 },
  ];
};

export const keys = (): Record<string, Record<string, string>> => ({ 'prod-eu': { 'tcp:in_pan_traffic': 'csv:2 | ip', 'tcp:in_fortigate': 'kv:devname | ip' }, 'edge-paris': { 'http:in_iot': 'none' }, '04-2025': { 'http:in_http_hostmiss': 'host' } });

/* ---------- Setup fleet (spec 039 §2) ---------- */
/** `reach` is packSources' PackReach for a pack source ('no' = stays in the pack); unset falls back to `staysInPack`. */
export type FleetSource = {
  id: string; type: string; evs: number; picked: boolean; isNew?: boolean; pack?: string; staysInPack?: boolean;
  reach?: 'yes' | 'maybe' | 'no'; locked?: boolean; versionBlock?: boolean; routeId?: string;
  /** Spec 086: a QuickConnect source (bypasses Routes); the Destinations it sends to. Always locked. */
  quickConnect?: string[];
  /** Spec 086 D5: chosen before, now QuickConnect. Stays ticked until the user unticks it. */
  wasWatched?: boolean;
};
export type FleetGroup = {
  id: string; workers: number; pulse?: string; mode: 'all' | 'selected'; selected: boolean;
  sources: FleetSource[]; packSources: FleetSource[];
};
export type FleetSearch = { dataset: string; targets: string[]; schedules: boolean; saved: number; lookups: number; outdated: number;
  /** Spec 043 §1: who wrote the Search side ("Pulse 0.2.13", "an earlier Pulse") and when (deployments/search `at`). */
  deployedBy?: string; deployedAt?: string };
export type FleetData = { groups: FleetGroup[]; search: FleetSearch };

const fsrc = (id: string, type: string, evs: number, picked: boolean, isNew?: boolean): FleetSource =>
  ({ id, type, evs, picked, ...(isNew ? { isNew: true } : {}) });

/**
 * Spec 086 D9: the demo's one QuickConnect source, on prod-us. It sends straight to s3_archive and bypasses Routes,
 * so the Setup lock, the every-except text, the health warn and the new-source text all show in demo mode.
 */
export const DEMO_QC_GROUP = 'prod-us';
export const DEMO_QC_INPUT = { id: 'qc_webhooks', type: 'http', sendToRoutes: false, connections: [{ output: 's3_archive' }] };
const qcFleetSource = (): FleetSource => ({
  id: DEMO_QC_INPUT.id, type: DEMO_QC_INPUT.type, evs: 800, picked: false, locked: true,
  quickConnect: DEMO_QC_INPUT.connections.map((c) => c.output),
});

export function setupFleet(): FleetData {
  return {
    groups: [
      { id: 'prod-eu', workers: 6, pulse: '1.2.0', mode: 'selected', selected: true,
        sources: [fsrc('in_syslog', 'syslog', 4200, true), fsrc('in_splunk_hec', 'splunk_hec', 1800, true), fsrc('in_kafka_app', 'kafka', 9000, true, true), fsrc('in_s3_cloudtrail', 's3', 300, false)],
        packSources: [{ id: 'in_pan_syslog', type: 'syslog', evs: 2500, picked: false, pack: 'cc-paloalto', staysInPack: true, locked: true }] },
      { id: 'prod-us', workers: 8, mode: 'all', selected: true,
        sources: [fsrc('in_syslog_us', 'syslog', 3100, true), fsrc('in_hec_us', 'splunk_hec', 2200, true), fsrc('in_kafka_us', 'kafka', 5400, true), fsrc('in_s3_us', 's3', 450, true), qcFleetSource()], packSources: [] },
      { id: 'edge-paris', workers: 2, mode: 'selected', selected: true,
        sources: [fsrc('in_iot', 'http', 600, true), fsrc('in_syslog_edge', 'syslog', 900, false), fsrc('in_windows_events', 'wef', 350, false)], packSources: [] },
      { id: '04-2025', workers: 2, pulse: '1.6.0', mode: 'all', selected: false,
        sources: [fsrc('in_syslog_0425', 'syslog', 700, true)], packSources: [] },
      { id: 'lab', workers: 0, mode: 'all', selected: false, sources: [], packSources: [] },
    ],
    search: { dataset: 'pulse_metrics', targets: ['system_notifications'], schedules: true, saved: 7, lookups: 3, outdated: 2 },
  };
}

/* ---------- Health check and Next steps (spec 044 T6) ---------- */
/** The pack version bundled in the demo app: prod-eu still runs 1.2.0, so its pack row warns. */
export const DEMO_BUNDLED_PACK = '1.6.0';

/**
 * The health check's input for the five demo groups, built locally (no request). It yields every status:
 * ok (edge-paris, the Lake, the saved searches), warn (prod-eu's old pack, 04-2025's route not first,
 * in-product alerts only, prod-us's QuickConnect source http:qc_webhooks), fail (prod-us has a deployment record but no pack, route or destination;
 * the iot and Mist sources have unreliable names) and unknown (lab is deployed, but its routes and destination
 * answer 403; an undeployed group would not be checked for routes or destinations at all).
 */
export function demoHealthInput(nowMs: number): HealthInput {
  const load = demoSettings().searchLoad;
  const cad = cadenceOf(load);
  const first = [{ id: 'pulse_observer', final: false }, { id: 'main', final: true }];
  const forbidden = (path: string) => ({ forbidden: path });
  const bySource = [...new Set(A.map((x) => `${x[0]} / ${x[1]}`))].map((name) => ({
    name, assets: A.filter((x) => `${x[0]} / ${x[1]}` === name).map((x) => ({ asset: x[2], key_src: x[7] })),
  }));
  return {
    nowMs,
    groups: [{ id: 'prod-eu', deployed: true }, { id: 'prod-us', deployed: true }, { id: 'edge-paris', deployed: true },
      { id: '04-2025', deployed: true }, { id: 'lab', deployed: true }],
    bundledPackVersion: DEMO_BUNDLED_PACK,
    packs: { data: { 'prod-eu': '1.2.0', 'prod-us': null, 'edge-paris': DEMO_BUNDLED_PACK, '04-2025': DEMO_BUNDLED_PACK, lab: DEMO_BUNDLED_PACK } },
    routes: {
      'prod-eu': { data: first }, 'prod-us': { data: [{ id: 'main', final: true }] }, 'edge-paris': { data: first },
      '04-2025': { data: [{ id: 'lab_drop', final: false }, ...first] }, lab: forbidden('/m/lab/routes/default'),
    },
    dests: {
      'prod-eu': { data: { dataset: 'pulse_metrics' } }, 'prod-us': { data: null }, 'edge-paris': { data: { dataset: 'pulse_metrics' } },
      '04-2025': { data: { dataset: 'pulse_metrics' } }, lab: forbidden('/m/lab/system/outputs/pulse_lake'),
    },
    inputs: {
      'prod-eu': { data: [] }, 'prod-us': { data: [DEMO_QC_INPUT] }, 'edge-paris': { data: [] }, '04-2025': { data: [] }, lab: forbidden('/m/lab/system/inputs'),
    },
    datasets: { data: ['pulse_metrics', 'pulse_metrics_5m'] },
    rollupMode: false,
    snapshot: { newestHeartbeatMs: nowMs - 3 * 60000, sources: bySource },
    load,
    saved: { data: Object.entries(cad.crons).filter(([, c]) => !!c).map(([id, cron]) => ({ id, enabled: true, cron: cron as string })) },
    jobs: { data: [{ correlationId: cad.snapshotJob, status: 'completed', timeCreated: nowMs - 2 * 60000 }] },
    targets: ['system_notifications'],
    routeTargets: [],
    existingTargets: { data: ['system_notifications'] },
  };
}

/** The nudges the demo picker shows (spec 063's rollup-ready needs a deployed rollup, which the demo has not). */
export type DemoNudgeId = Exclude<NudgeId, 'rollup-ready'>;
/** The four demo Next steps scenarios, one per nudge, each in the setup state that nudge belongs to. */
export const DEMO_NUDGE_SCENARIOS: { id: DemoNudgeId; label: string }[] = [
  { id: 'wait-heartbeats', label: 'Just deployed' },
  { id: 'wait-overdue', label: 'No heartbeats yet' },
  { id: 'add-channel', label: 'In-product alerts only' },
  { id: 'check-identity', label: 'Unreliable names' },
];

/** The input that nudges() turns into exactly that nudge. Never the 'demo' setup state (spec 019: no guessing). */
export function demoNudgeScenarios(nowMs: number): Record<DemoNudgeId, Omit<GuidanceInput, 'dismissed'>> {
  const ago = (min: number) => new Date(nowMs - min * 60000).toISOString();
  const slack = ['slack_netops'];
  const good = [{ group: 'prod-eu', input: 'syslog:in_syslog:tcp', health: 'strong' as const }];
  return {
    'wait-heartbeats': { setup: 'waiting', deployedAt: ago(6), nowMs, targets: slack, sources: [] },
    'wait-overdue': { setup: 'waiting', deployedAt: ago(42), nowMs, targets: slack, sources: [] },
    'add-channel': { setup: 'ready', deployedAt: ago(300), nowMs, targets: ['system_notifications'], sources: good },
    'check-identity': { setup: 'ready', deployedAt: ago(300), nowMs, targets: slack, sources: [...good,
      { group: 'edge-paris', input: 'http:in_iot:cribl', health: 'source' },
      { group: '04-2025', input: 'collection:cribl-mist-rest-io_1-0-0.in_mist', health: 'weak' }] },
  };
}

/* ── Spec 080 F10: the canned probe result (same numbers as the spec's probe-pack-sources fixture) ── */
const P = (name: string) => `syslog:pck-src-${name}`;
const SCALANCE = P('siemens-scalance.src-siemens-scalance-syslog');
/** The demo Setup guide's listen window, in the past so the step is ready. */
export const DEMO_PROBE_WIN = (): { startS: number; endS: number } => { const endS = Math.floor(Date.now() / 1000) - 60; return { startS: endS - 300, endS }; };

/** [input, rule, senders, events, sender_slots, port_values, ip_values] */
const PROBE: [string, string, number, number, number, number, number][] = [
  [SCALANCE, 'json:host', 212, 206000, 1060, 0, 0], [SCALANCE, 'ip', 3610, 206000, 3800, 3610, 3610], [SCALANCE, 'json:hostname', 212, 125660, 1060, 0, 0],
  [P('aruba-central.src-aruba-central-syslog'), 'json:host', 1, 91500, 5, 0, 0], [P('aruba-central.src-aruba-central-syslog'), 'ip', 1430, 91500, 1550, 1430, 1430],
  [P('forescout-nac.src-forescout-nac-syslog'), 'json:host', 6, 48000, 30, 0, 0], [P('forescout-nac.src-forescout-nac-syslog'), 'ip', 1365, 48000, 1450, 1365, 1365],
  [P('forescout-nac.src-forescout-nac-syslog'), 'kv:dvchost', 6, 42240, 30, 0, 0],
  [P('checkpoint-firewall.src-checkpoint-firewall-syslog-on-prem'), 'ip', 448, 110500, 2215, 0, 448], [P('checkpoint-firewall.src-checkpoint-firewall-syslog-on-prem'), 'json:host', 448, 110500, 2215, 0, 448],
  [P('thales-ciphertrust-kms.src-thales-ciphertrust-kms-syslog'), 'ip', 147, 1550, 700, 0, 147], [P('thales-ciphertrust-kms.src-thales-ciphertrust-kms-syslog'), 'json:host', 4, 1504, 20, 0, 0],
  [P('skyhigh-proxy.src-skyhigh-proxy-syslog'), 'ip', 133, 64000, 660, 0, 133], [P('skyhigh-proxy.src-skyhigh-proxy-syslog'), 'json:host', 133, 64000, 660, 0, 133],
];
const PROBE_TOTALS: [string, number][] = [
  [SCALANCE, 206000], [P('aruba-central.src-aruba-central-syslog'), 91500], [P('forescout-nac.src-forescout-nac-syslog'), 48000],
  [P('checkpoint-firewall.src-checkpoint-firewall-syslog-on-prem'), 110500], [P('thales-ciphertrust-kms.src-thales-ciphertrust-kms-syslog'), 1550], [P('skyhigh-proxy.src-skyhigh-proxy-syslog'), 64000],
];

/** A seventh source with no recommendation: the syslog header names 82 % of events, all as one name. */
const PANTRAFFIC = 'syslog:in_pantraffic';
const DEMO_NAMES: [string, string, string, number][] = [
  [SCALANCE, 'json:host', 'sw-scalance-1', 60000], [SCALANCE, 'json:host', 'sw-scalance-2', 52000], [SCALANCE, 'json:host', 'sw-scalance-3', 48000],
  [SCALANCE, 'json:host', 'sw-scalance-4', 30000], [SCALANCE, 'json:host', 'sw-scalance-5', 16000], [SCALANCE, 'json:host', 'sw-scalance-6', 0],
  [P('forescout-nac.src-forescout-nac-syslog'), 'json:host', 'nac-01', 20000], [P('forescout-nac.src-forescout-nac-syslog'), 'json:host', 'nac-02', 16000],
  [P('forescout-nac.src-forescout-nac-syslog'), 'json:host', 'nac-03', 12000],
  [PANTRAFFIC, 'syslog', 'pan-fw-01', 82000],
];

/** The probe rows, heartbeat totals and names of the demo sources on wg-prod (what listenQuery returns, once split). */
export function probeResult(): { rows: Record<string, unknown>[]; totals: Record<string, unknown>[]; keyTotals: { worker_group: string; input: string; events: number; slots: number }[]; names: NameRow[] } {
  return {
    keyTotals: [...PROBE_TOTALS.map(([input, events]) => ({ worker_group: 'wg-prod', input, events, slots: 5 })),
      { worker_group: 'wg-prod', input: PANTRAFFIC, events: 100000, slots: 5 }],
    rows: [...PROBE.map(([input, rule, senders, events, sender_slots, port_values, ip_values]) => ({ worker_group: 'wg-prod', input, rule, senders, events, sender_slots, port_values, ip_values })),
      { worker_group: 'wg-prod', input: PANTRAFFIC, rule: 'syslog', senders: 1, events: 82000, sender_slots: 5, port_values: 0, ip_values: 0 }],
    totals: [...PROBE_TOTALS.map(([input, events]) => ({ worker_group: 'wg-prod', input, events, slots: 5, asset_src: 'ip' })),
      { worker_group: 'wg-prod', input: PANTRAFFIC, events: 100000, slots: 5, asset_src: 'ip' }],
    names: DEMO_NAMES.filter((n) => n[3] > 0).map(([input, rule, key_value, events]) => ({ worker_group: 'wg-prod', input, rule, key_value, events })),
  };
}

/* ── Spec 081 F6: the demo census (Listen window) and the demo deploy of a refresh period ── */
/** Worker processes on wg-prod: each sender's heartbeat is counted by every one of them, so the fanout is 6 (the spec's discovery-listen fixture). */
export const DEMO_WORKERS = 6;
/** The Listen window's census minutes (5-minute window). */
const CENSUS_MINUTES = 5;

/** census rows (senderCensusQuery's shape) for the six demo sources on wg-prod: one `ip` row per source, its senders
 *  the senders and sender slots of the probe's `ip` rule, heartbeats = sender_minutes × DEMO_WORKERS. */
export function censusRows(): { worker_group: string; input: string; asset_src: string; senders: number; heartbeats: number; minutes: number; sender_minutes: number }[] {
  return PROBE_TOTALS.map(([input]) => {
    const ip = PROBE.find((p) => p[0] === input && p[1] === 'ip');
    const senders = ip?.[2] ?? 0;
    const sender_minutes = ip?.[4] ?? 0; // the ip rule's sender slots: one per sender per minute heard
    return { worker_group: 'wg-prod', input, asset_src: 'ip', senders, heartbeats: sender_minutes * DEMO_WORKERS, minutes: CENSUS_MINUTES, sender_minutes };
  });
}

/** The installed Pulse searches (listSaved's shape) a deploy of `load` leaves in Cribl: every scheduled search of the load, enabled on its cron. */
export function installedSearches(load: SearchLoad): { id: string; schedule: { enabled: boolean; cronSchedule: string } }[] {
  return Object.entries(cadenceOf(load).crons)
    .filter((e): e is [string, string] => typeof e[1] === 'string')
    .map(([id, cronSchedule]) => ({ id, schedule: { enabled: true, cronSchedule } }));
}

/** The refresh period the demo last deployed (page memory only; null = nothing deployed yet, as on first run). */
let demoDeployed: SearchLoad | null = null;
/** The demo Deploy: records the period, so the deploy status reads its searches back. Nothing is written anywhere. */
export function demoDeploy(load: SearchLoad): void { demoDeployed = load; }
export const demoDeployedLoad = (): SearchLoad | null => demoDeployed;
/** What the deploy status reads in demo mode: the searches of the last demo deploy, and nothing else. */
export function demoStatusRead(): { manifest: null; all: { id: string; [k: string]: unknown }[]; groupIds: string[]; extra: null } {
  return { manifest: null, all: demoDeployed ? installedSearches(demoDeployed) : [], groupIds: [], extra: null };
}

/** Probe samples (pulse.keysample rows) for Scalance; other sources have none. */
export function probeSamples(input: string): Row[] {
  if (input !== SCALANCE) return [];
  const t = now();
  return Array.from({ length: 8 }, (_, i) => ({ _time: t - i * 20, input, worker_group: 'wg-prod', src_ip: `10.20.${i % 4}.${10 + i}`,
    raw_sample: JSON.stringify({ hostname: `sw-scalance-${i % 4 + 1}`, msg: 'link up' }), fields_json: JSON.stringify({ hostname: `sw-scalance-${i % 4 + 1}` }) }));
}

/** Captured events for the Drawer. Scalance's pack renames host to hostname: the after capture has no host, the before one does. */
export function demoCapture(input: string, opts?: { before?: boolean; point?: { pack?: string } }): Record<string, unknown>[] {
  if (input === PANTRAFFIC) {
    return Array.from({ length: 8 }, (_, i) => {
      const _raw = i < 5 ? `<14>Dec 17 10:0${i}:00 pan-fw-01 1,2026/12/17 10:0${i}:00,TRAFFIC,end,allow`
        : `1,2026/12/17 10:0${i}:00,TRAFFIC,end,allow,10.1.${i}.4`;
      return { _raw, __srcIpPort: `10.30.0.${10 + i}:514` };
    });
  }
  if (input !== SCALANCE) return [];
  return Array.from({ length: 8 }, (_, i) => {
    const name = `sw-scalance-${i % 4 + 1}`;
    const ev = opts?.before ? { host: name, msg: 'link up' } : { hostname: name, msg: 'link up' };
    return { _raw: JSON.stringify(ev), __srcIpPort: `10.20.${i % 4}.${10 + i}:514`, ...ev };
  });
}

/** Spec 082: the demo's known sets. Everything is known except one source, 3 senders of a known source and a burst
 *  (so findNew over entities() yields 1 source, 3 sender and 1 burst row). Held in memory only; demo mode never touches the KV store. */
export function noveltyKnown(): { sources: KnownSources; senders: Record<string, KnownSenders> } {
  const t = now();
  const ents = A.map(([group, input, asset]) => ({ group, input, asset }));
  const s = seedKnown(ents, [], t - 86400);
  const NEW_SRC = ['prod-eu', 'tcp:in_fortigate_nat'];
  const drop = (g: string, i: string, n: (a: string) => boolean) => {
    const k = knownSendersKey(g, i);
    s.senders[k] = { ...s.senders[k], names: s.senders[k].names.filter((a) => !n(a)) };
  };
  s.sources.items = s.sources.items.filter((x) => !(x.group === NEW_SRC[0] && x.input === NEW_SRC[1]));
  delete s.senders[knownSendersKey(NEW_SRC[0], NEW_SRC[1])];
  const three = ['10.0.0.2', '10.0.0.3', '10.0.0.4'];
  drop('prod-eu', 'tcp:in_cef_syslog', (a) => three.includes(a));
  drop('prod-eu', 'syslog:in_syslog', (a) => a.startsWith('sw-par-acc-'));
  return s;
}
