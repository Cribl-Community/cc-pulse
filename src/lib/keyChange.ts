// Spec 074: what Pulse remembers about a sender-key change, and when the count catches up. Pure apart from KV.
import { kvPut } from './api';
import { apiBase } from './host';
import { cadenceOf, freshS, type SearchLoad } from './cadence';
import { formatClock, type Tz } from './timefmt';
import { chainOf, describeRule } from './identity';
import type { Override } from './deploy';

export type KeyChange = { input: string; spec: string; prev: string; atS: number };
export type RollCallAt = { hour: number; minute?: number; tz: string };

/** Deploying to every worker, then the first heartbeat minute. */
export const SETTLE_S = 180;
/** The snapshot run itself. */
export const RUN_S = 60;
const KEEP_S = 7 * 86400;

export const keyChangePath = (group: string): string => `keychanges/${group}`;

/** A missing key is {}. Any other failed read throws: saveKeyChange must not overwrite the other inputs' entries with
 *  a map it could not read (the same rule as loadKeys). */
export async function loadKeyChanges(group: string): Promise<Record<string, KeyChange>> {
  const res = await fetch(`${apiBase()}/kvstore/${keyChangePath(group)}`);
  if (res.status === 404) return {};
  if (!res.ok) throw new Error(`Key changes for ${group} did not load (${res.status})`);
  let v: unknown = await res.text();
  // The KV body: string-encoded JSON, possibly in an { items: [{ value }] } envelope (as parseStoredKeys in deploy.ts).
  for (let i = 0; i < 3 && typeof v === 'string'; i++) { try { v = JSON.parse(v); } catch { break; } }
  const env = v as { items?: { value?: unknown }[] } | null;
  if (env && Array.isArray(env.items)) v = env.items[0]?.value;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { /* raw */ } }
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, KeyChange>) : {};
}

export async function saveKeyChange(
  group: string, change: KeyChange, nowS: number = Math.floor(Date.now() / 1000),
): Promise<Record<string, KeyChange>> {
  const stored = await loadKeyChanges(group);
  const merged: Record<string, KeyChange> = {};
  for (const [k, c] of Object.entries(stored)) {
    if (k !== change.input && c && c.atS >= nowS - KEEP_S) merged[k] = c;
  }
  const old = stored[change.input];
  merged[change.input] = old && old.atS > change.atS ? old : change;
  if (merged[change.input].atS < nowS - KEEP_S) delete merged[change.input];
  await kvPut(keyChangePath(group), merged);
  return merged;
}

/** Offset (s) of tz from UTC at epoch ms t. */
function offsetS(t: number, tz: string): number {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(new Date(t));
  const g = (ty: string) => Number(p.find((x) => x.type === ty)?.value);
  return (Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - Math.floor(t / 1000) * 1000) / 1000;
}

/** Epoch s of the first snapshot run at or after afterS. */
export function nextSnapshotRunS(load: SearchLoad, afterS: number, rollCall?: RollCallAt): number {
  if (load === 'daily') {
    const tz = rollCall?.tz ?? 'UTC';
    const h = rollCall?.hour ?? 6;
    const mi = rollCall?.minute ?? 0;
    const local = new Date((afterS + offsetS(afterS * 1000, tz)) * 1000);
    for (let d = -1; d <= 2; d++) {
      const wall = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + d, h, mi);
      let t = wall / 1000 - offsetS(wall, tz);
      t = wall / 1000 - offsetS(t * 1000, tz);
      if (t >= afterS) return t;
    }
    return afterS;
  }
  const minuteField = (cadenceOf(load).crons.pulse_state ?? '5 * * * *').split(' ')[0];
  const step = minuteField.startsWith('*/') ? Number(minuteField.slice(2)) : 60;
  const start = minuteField.startsWith('*/') ? 0 : Number(minuteField);
  const period = step * 60;
  const base = start * 60;
  const k = Math.ceil((afterS - base) / period);
  return base + k * period;
}

export type KeyChangeStatus = { phase: 'waiting' | 'late' | 'counted'; etaS: number; text: string };

export function keyChangeStatus(a: {
  /** When the counts on screen were computed (the snapshot's computed_at, or a Compute now); undefined = not known. */
  change: KeyChange; stateAsOf?: number; load: SearchLoad; rollCall?: RollCallAt; nowS: number; tz: Tz;
}): KeyChangeStatus {
  const { change, stateAsOf, load, rollCall, nowS, tz } = a;
  const at = formatClock(change.atS, tz);
  const settled = change.atS + SETTLE_S;
  const etaS = nextSnapshotRunS(load, settled, rollCall) + RUN_S;
  if (stateAsOf !== undefined && stateAsOf >= settled) {
    return { phase: 'counted', etaS, text: `Sender key changed at ${at}. Counted again at ${formatClock(stateAsOf, tz)}.` };
  }
  if (nowS > etaS + freshS(load)) {
    return {
      phase: 'late', etaS,
      text: `Sender key changed at ${at}. The count expected at about ${formatClock(etaS, tz)} has not arrived. Use Count now to count from the heartbeats.`,
    };
  }
  return {
    phase: 'waiting', etaS,
    text: `Sender key changed at ${at}. Pulse counts senders again at about ${formatClock(etaS, tz)}. Until then, this page shows the count from before the change.`,
  };
}

/** A heartbeat row of one source: the asset, the rule that found it, when it was last seen (epoch s). */
export type KeyRow = { asset: string; key_src: string; last_seen: number };
export type OldName = KeyRow & { ticked: boolean };

/** D4: the Count now sentence. Only names seen after the settle window count (older ones stopped at the change). */
export function countSummary(rows: KeyRow[], shownN: number, change: KeyChange, tz: Tz): string {
  const settled = change.atS + SETTLE_S;
  const live = rows.filter((r) => Number(r.last_seen) > settled);
  const by: Record<string, number> = {};
  for (const r of live) { const k = r.key_src || 'unknown'; by[k] = (by[k] ?? 0) + 1; }
  const found = Object.entries(by)
    .sort((a, b) => b[1] - a[1] || describeRule(a[0]).localeCompare(describeRule(b[0])))
    .map(([k, n]) => `${describeRule(k)} (${n})`).join(', ');
  const n = live.length;
  return `${n} ${n === 1 ? 'sender' : 'senders'} since ${formatClock(change.atS, tz)}${found ? `, found by ${found}` : ''}. Pulse shows ${shownN} until its next count.`;
}

/** D5: the names that stopped at the change. `list` are snapshot rows of this source, `counted` the Count now rows. */
export function oldNames(list: KeyRow[], change: KeyChange, nowS: number, counted?: KeyRow[]): OldName[] {
  const settled = change.atS + SETTLE_S;
  if (nowS < settled) return [];
  const latest = new Map<string, KeyRow>();
  for (const r of [...list, ...(counted ?? [])]) {
    const had = latest.get(r.asset);
    if (!had || Number(r.last_seen) >= Number(had.last_seen)) latest.set(r.asset, r);
  }
  const chain = chainOf(change.spec);
  return [...latest.values()]
    .filter((r) => Number(r.last_seen) <= settled)
    .map((r) => ({ asset: r.asset, key_src: r.key_src, last_seen: r.last_seen, ticked: !chain.includes(r.key_src) }))
    .sort((a, b) => (a.asset < b.asset ? -1 : a.asset > b.asset ? 1 : 0));
}

/** D5: one mute per old name, until it leaves the lookback window (plus an hour). */
export function oldNameOverrides(names: KeyRow[], change: KeyChange, lookbackS: number): Override[] {
  const keyId = change.input.split(':').slice(0, 2).join(':'); // keyIdOf, inlined: deploy.ts is a type-only import here
  return names.map((n) => ({
    input: change.input, asset: n.asset, action: 'mute', max_gap_s: 0,
    until: new Date((Number(n.last_seen) + lookbackS + 3600) * 1000).toISOString(),
    note: `Old name: sender key for ${keyId} changed to ${change.spec}.`,
  }));
}

/** What the sources table shows for a changed source after Count now, until Pulse's own count catches up: the senders
 *  seen since the change settled (the same rows countSummary counts), how they were found, and their names. */
export function countedView(rows: readonly KeyRow[], change: KeyChange): { n: number; how: string; names: string[]; rows: KeyRow[] } {
  const live = rows.filter((r) => r.last_seen > change.atS + SETTLE_S).slice().sort((a, b) => a.asset.localeCompare(b.asset));
  const by: Record<string, number> = {};
  live.forEach((r) => { by[r.key_src] = (by[r.key_src] ?? 0) + 1; });
  const rules = Object.entries(by).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const how = rules.map(([k, n]) => `${describeRule(k)}${rules.length > 1 ? ` (${n})` : ''}`).join(', ');
  return { n: live.length, how, names: live.map((r) => r.asset), rows: live };
}
