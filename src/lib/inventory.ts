import { kvGet, kvPut, publishLookup } from './api';
import { lookupCsv } from './lookupCsv';
import { UNCLASSIFIED_CRIT } from './classRules';

/* Asset inventory — slow-changing facts a person enters once (owner, criticality, runbook, HA cluster…).
   Keyed by asset name, not by source: a host sending to syslog AND windows events is one asset with one owner.
   KV `inventory` is the master copy; lookup pulse_assets.csv is what the searches join on.
   Classification rules (spec 008) fill the gaps for assets nobody described: explicit values always win. */
export type Criticality = 1 | 2 | 3 | 4;
export type AssetInfo = {
  criticality?: Criticality; team?: string; contact?: string; environment?: string;
  location?: string; description?: string; runbook?: string;   tags?: string; cluster?: string; updatedAt?: string;
  name?: string;
  /** Last Cribl source (`input`) this sender was seen on, when one source is known. Scopes display-name
   *  conflicts after the sender leaves the live fleet. Not a column of pulse_assets.csv. */
  input?: string;
};
export type Inventory = Record<string, AssetInfo>;
export type Cluster = { min_pct: number; description?: string };
export type Clusters = Record<string, Cluster>;
export type ClassRule = { id: string; match: string; input?: string; set: Pick<AssetInfo, 'criticality' | 'team' | 'environment' | 'tags' | 'cluster'> };

export const CRIT: Record<Criticality, { label: string; long: string; color: 'danger' | 'warning' | 'info' | 'default' }> = {
  1: { label: 'P1', long: 'P1 · Critical', color: 'danger' },
  2: { label: 'P2', long: 'P2 · High', color: 'warning' },
  3: { label: 'P3', long: 'P3 · Medium', color: 'info' },
  4: { label: 'P4', long: 'P4 · Low', color: 'default' },
};
/** A valid criticality 1–4, or undefined when the asset is unclassified (unset, "", or out of range). */
export const validCrit = (c: unknown): Criticality | undefined => {
  const n = typeof c === 'number' ? c : typeof c === 'string' && c.trim() ? Number(c) : NaN;
  return n === 1 || n === 2 || n === 3 || n === 4 ? n : undefined;
};
/** Spec 079 D3: an unclassified asset is P4 (UNCLASSIFIED_CRIT), as the searches read it (kql.ts CRIT_KQL).
 *  Takes an asset's info, or a bare criticality value ('', '2', 9…). */
export const critOf = (i?: AssetInfo | string | number | null): Criticality =>
  validCrit(i !== null && typeof i === 'object' ? i.criticality : i) ?? (UNCLASSIFIED_CRIT as Criticality);

const MAX_DISPLAY_NAME = 80;
/** Trimmed display name kept for pulse_names.csv, or undefined when blank or too long. */
const keptDisplayName = (name?: string) => {
  if (name === undefined) return undefined;
  const t = name.trim();
  if (!t || t.length > MAX_DISPLAY_NAME) return undefined;
  return t;
};

export const loadInventory = () => kvGet<Inventory>('inventory', {});
export const loadClusters = () => kvGet<Clusters>('clusters', {});
export const saveClusters = (c: Clusters) => kvPut('clusters', c);
export const loadRules = () => kvGet<ClassRule[]>('policies/classify', []);
export const saveRules = (r: ClassRule[]) => kvPut('policies/classify', r);

const safeRe = (p: string) => { try { return new RegExp(p, 'i'); } catch { return null; } };
export const ruleMatches = (r: ClassRule, asset: string, input?: string) =>
  !!safeRe(r.match)?.test(asset) && (!r.input || (input !== undefined && !!safeRe(r.input)?.test(input)));

/** Explicit inventory over the first matching rule, field by field. `fromRule` names the rule that filled a gap. */
export function effectiveInfo(inv: Inventory, rules: ClassRule[], asset: string, input?: string): AssetInfo & { fromRule?: string } {
  const own = inv[asset];
  const rule = rules.find((r) => ruleMatches(r, asset, input));
  if (!rule) return own ?? {};
  const mine = Object.fromEntries(Object.entries(own ?? {}).filter(([, v]) => v !== undefined && v !== '')) as AssetInfo;
  const filled = (Object.keys(rule.set) as (keyof AssetInfo)[]).filter((k) => rule.set[k as keyof ClassRule['set']] !== undefined && mine[k] === undefined);
  return { ...rule.set, ...mine, ...(filled.length ? { fromRule: rule.id } : {}) };
}

/** Resolves the whole fleet once, so pages read one map. */
export function resolveInventory(inv: Inventory, rules: ClassRule[], seen: { asset: string; input: string }[]): Inventory {
  if (!rules.length) return inv;
  const out: Inventory = { ...inv };
  for (const a of seen) if (!out[a.asset] || !('fromRule' in out[a.asset])) out[a.asset] = effectiveInfo(inv, rules, a.asset, a.input);
  return out;
}

/** The header and rows of pulse_assets.csv. Pure (spec 043 §3 compares it with the lookup in Cribl). */
export function inventoryTable(inv: Inventory, clusters: Clusters = {}, rules: ClassRule[] = [], seen: { asset: string; input: string }[] = []): { header: string[]; rows: unknown[][] } {
  const all = resolveInventory(inv, rules, seen);
  const rows = Object.entries(all).filter(([, i]) => i.criticality || i.team || i.contact || i.environment || i.cluster || keptDisplayName(i.name))
    .map(([a, i]) => [a, i.criticality ?? '', i.team, i.contact, i.environment, i.cluster, i.cluster ? (clusters[i.cluster]?.min_pct ?? 50) : '', keptDisplayName(i.name) ?? '']);
  const header = ['asset', 'criticality', 'team', 'contact', 'environment', 'cluster', 'cluster_min', 'display_name'];
  return { header, rows: [['__example__', 4, 'template', '', '', '', '', 'template'], ...rows] };
}

/** The header and rows of pulse_names.csv — display names only (spec 070 D2). */
export function namesTable(inv: Inventory): { header: ['asset', 'display_name']; rows: string[][] } {
  const header = ['asset', 'display_name'] as const;
  const data = Object.entries(inv)
    .flatMap(([asset, info]) => { const dn = keptDisplayName(info.name); return dn ? [[asset, dn]] : []; })
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return { header: [...header], rows: [['__example__', 'template'], ...data] };
}

export async function publishInventory(inv: Inventory, clusters: Clusters = {}, rules: ClassRule[] = [], seen: { asset: string; input: string }[] = []) {
  const { header, rows: body } = inventoryTable(inv, clusters, rules, seen);
  await publishLookup('pulse_assets.csv', header, body, 'Pulse sender inventory (managed by the Pulse app)');
  return lookupCsv(header, body); // the CSV text that was uploaded (spec 043 manifest)
}

export async function publishNames(inv: Inventory) {
  const { header, rows: body } = namesTable(inv);
  await publishLookup('pulse_names.csv', header, body, 'Pulse sender display names (managed by the Pulse app)');
  return lookupCsv(header, body);
}

export type InvCtx = { clusters: Clusters; rules: ClassRule[]; seen: { asset: string; input: string }[] };

/** Writes inventory to KV once, then republishes pulse_assets.csv and pulse_names.csv. */
export async function saveInventory(next: Inventory, ctx?: InvCtx): Promise<{ inv: Inventory; lookupError?: string }> {
  await kvPut('inventory', next);
  try {
    await publishInventory(next, ctx?.clusters, ctx?.rules, ctx?.seen);
    await publishNames(next);
    return { inv: next };
  } catch (e) { return { inv: next, lookupError: e instanceof Error ? e.message : String(e) }; }
}

/** Why a trimmed display name cannot be stored. Blank is not a refusal — callers clear the name. */
export function refusedDisplayName(name: string): string | null {
  const t = name.trim();
  if (!t) return null;
  if (t.includes(',')) return 'Display names cannot contain a comma.';
  if (t.length > MAX_DISPLAY_NAME) return 'Display names are limited to 80 characters.';
  return null;
}

/** Saves one asset's info to KV, then republishes the lookup. The KV write is what the app reads,
 *  so a lookup failure is reported but does not lose the edit.
 *  A display name is trimmed. Blank clears it. A comma, or more than 80 characters, refuses the
 *  whole save — a comma would be a second sender in the alert lists — and nothing is written. */
export async function saveAssetInfo(inv: Inventory, asset: string, info: AssetInfo, ctx?: InvCtx): Promise<{ inv: Inventory; lookupError?: string }> {
  const cleaned = { ...info };
  if (cleaned.name !== undefined) {
    const n = cleaned.name.trim();
    const refusal = refusedDisplayName(n);
    if (refusal) throw new Error(refusal);
    if (!n) delete cleaned.name;
    else cleaned.name = n;
  }
  const next = { ...inv, [asset]: { ...cleaned, updatedAt: new Date().toISOString() } };
  return saveInventory(next, ctx);
}
