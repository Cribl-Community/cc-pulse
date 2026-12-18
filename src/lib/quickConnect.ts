// Spec 086: pure QuickConnect helpers. A source on QuickConnect (sendToRoutes === false) bypasses Routes.
import type { Input } from './api';

export const WAS_WATCHED = 'was watched, now QuickConnect';

export function isQuickConnect(i: { sendToRoutes?: unknown } | null | undefined): boolean {
  return !!i && i.sendToRoutes === false;
}

export function quickConnectOutputs(i: Input): string[] {
  const out: string[] = [];
  for (const c of i.connections ?? []) {
    const o = c?.output;
    if (typeof o === 'string' && o !== '' && !out.includes(o)) out.push(o);
  }
  return out;
}

export function quickConnectLabel(i: { type: string; id: string }): string {
  return `${i.type}:${i.id} · QuickConnect`;
}

export function quickConnectText(outputs: string[]): string {
  const to = outputs.length ? outputs.join(', ') : 'its Destinations';
  return `Sends straight to ${to} and bypasses Routes, so Pulse can't see it. To watch it, first add a Route in Stream that sends it to the same Destinations, then switch the source to Routes (Connected Destinations → Send to Routes), then commit and deploy.`;
}

export function everyExceptText(n: number): string | undefined {
  return n > 0 ? `Watches every source except ${n} on QuickConnect` : undefined;
}

export function markQuickConnect<T extends { id: string; type: string; picked: boolean; locked?: boolean }>(
  sources: T[],
  inputs: Input[],
): (T & { quickConnect?: string[] })[] {
  const qc = new Map<string, Input>();
  for (const i of inputs) if (isQuickConnect(i)) qc.set(`${i.type}:${i.id}`, i);
  return sources.map((s) => {
    const i = qc.get(`${s.type}:${s.id}`);
    return i ? { ...s, locked: true, picked: false, quickConnect: quickConnectOutputs(i) } : s;
  });
}

export function nowQuickConnect(prev: readonly string[] | undefined, inputs: Input[]): string[] {
  if (!prev) return [];
  const qc = new Set(inputs.filter((i) => !i.disabled && isQuickConnect(i)).map((i) => `${i.type}:${i.id}`));
  return prev.filter((k) => qc.has(k));
}
