/** Spec 044 D3: dismissed nudges live in app KV `ui/guidance` = { [nudgeId]: { at, key } }. No browser storage. */
import { kvGet, kvPut } from './api';

export const GUIDANCE_KEY = 'ui/guidance';
export type Dismissals = Record<string, { at: string; key: string }>;

export async function loadGuidance(): Promise<Dismissals> {
  const v = await kvGet<unknown>(GUIDANCE_KEY, {});
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Dismissals) : {};
}

/** Writes the dismissal on top of the current KV value; rejects when the write fails. */
export async function dismissNudge(id: string, key: string, now: Date = new Date()): Promise<Dismissals> {
  const next: Dismissals = { ...(await loadGuidance()), [id]: { at: now.toISOString(), key } };
  await kvPut(GUIDANCE_KEY, next);
  return next;
}
