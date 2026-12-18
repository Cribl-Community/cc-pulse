// Spec 087: retire a sender for good. Pure helpers.
import type { Override } from './deploy';
import { ROLL_CALL_FORGET_D } from './kql';

export const RETIRE_BODY = 'Pulse stops expecting them now: no alert, not counted. If one sends again, it comes back as new.';

export const retireTitle = (n: number): string => (n === 1 ? 'Retire 1 sender?' : `Retire ${n} senders?`);

export function retireOverrides(list: { input: string; asset: string; last_seen: number }[], note: string): Override[] {
  return list.map((s) => ({ input: s.input, asset: s.asset, action: 'retire' as const, max_gap_s: 0, ack_seen: s.last_seen, note }));
}

export function pruneOverrides(
  list: Override[],
  nowS: number,
  rows?: { input: string; asset: string; last_seen: unknown }[],
): Override[] {
  return list.filter((o) => {
    if (o.action !== 'retire') return true;
    const seen = Number(o.ack_seen ?? 0);
    if (nowS - seen > ROLL_CALL_FORGET_D * 86400) return false;
    if (rows?.some((r) => r.input === o.input && r.asset === o.asset && Number(r.last_seen) > seen + 1)) return false;
    return true;
  });
}

export const retiredNote = (o: Override | undefined): string | undefined => (o && o.action === 'retire' ? o.note : undefined);

/** Spec 087 D18: the retire override behind an incident. Only an `expired` incident has one: the retire override that
 *  matches its lead sender's input and asset. Anything else (or no matching retire override) gives undefined.
 *  The Incidents page shows `retiredNote(expiredOverride(i, overrides))`. */
export function expiredOverride(i: { event?: string; entities: { input: string; asset: string }[] }, overrides: Override[]): Override | undefined {
  if (i.event !== 'expired') return undefined;
  const lead = i.entities[0];
  if (!lead) return undefined;
  return overrides.find((o) => o.action === 'retire' && o.input === lead.input && o.asset === lead.asset);
}
