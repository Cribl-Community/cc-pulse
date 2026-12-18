/* Spec 082 D4/D5: the configured sources of the groups Pulse watches, marked Watched or Not watched.
 * The mapping (listings -> ConfiguredSource[]) is pure. The loader reads only GETs Pulse already holds
 * grants for: GET /m/<g>/system/inputs, /m/<g>/packs, /m/<g>/p/<pack>/system/inputs and /m/<g>/p/<pack>/routes,
 * plus the app KV record deployments/<g> (the chosen sources, 039). Results are cached in memory per group for
 * CONFIG_TTL_S. No browser storage. api.ts reads window at import time, so it is imported lazily. */

import { CONFIG_TTL_S, sourceKeyOf, type ConfiguredSource } from './novelty';
import { isQuickConnect } from './quickConnect';
import { packInputKey, packReach, streamPackForward, type PackRoute } from './packSources';

/** Pulse's own pack (deploy.ts PACK_ID): its inputs are not customer sources. */
const PULSE_PACK = 'cribl-pulse';
/** The internal input types listInputs drops too. */
const INTERNAL = ['cribl', 'criblmetrics', 'system_metrics', 'system_state'];

export type ListedInput = { id: string; type: string; disabled?: boolean; sendToRoutes?: boolean };
export type PackListing = { pack: string; inputs: ListedInput[]; routes: PackRoute[] };
export type GroupListing = {
  group: string;
  inputs: ListedInput[];
  packs: PackListing[];
  /** deployments/<g>.inputs: the sources the group route covers. Undefined or [] = every source. */
  chosen?: string[];
  /** The Stream version (032: before 4.17 a pack can't send to the group routes). Undefined = unknown, not old. */
  version?: string;
};

/** Whether the group route (039 routeFilterFor: exact, or a `:` suffix) covers this source. */
export function chosenCovers(chosen: readonly string[] | undefined, rawKey: string): boolean {
  if (!chosen || chosen.length === 0) return true;
  const key = sourceKeyOf(rawKey);
  return chosen.some((c) => c === rawKey || rawKey.startsWith(`${c}:`) || sourceKeyOf(c) === key);
}

/** Pure: one group's listings as ConfiguredSource items (inputs normalised with sourceKeyOf, de-duplicated). */
export function configuredFor(listing: GroupListing): ConfiguredSource[] {
  const out: ConfiguredSource[] = [];
  const seen = new Set<string>();
  const { group, chosen } = listing;
  const push = (item: ConfiguredSource) => {
    if (seen.has(item.input)) return;
    seen.add(item.input);
    out.push(item);
  };
  for (const i of listing.inputs) {
    if (i.disabled || INTERNAL.includes(i.type)) continue;
    const raw = `${i.type}:${i.id}`;
    if (isQuickConnect(i)) push({ group, input: sourceKeyOf(raw), watched: false, reason: 'quickconnect' });
    else push({ group, input: sourceKeyOf(raw), watched: chosenCovers(chosen, raw) });
  }
  const forward = streamPackForward(listing.version);
  for (const p of listing.packs) {
    if (p.pack === PULSE_PACK) continue;
    for (const i of p.inputs) {
      if (i.disabled) continue;
      const raw = packInputKey(i.type, p.pack, i.id);
      const reach = forward ? packReach(p.routes, raw) : 'no';
      push({ group, input: sourceKeyOf(raw), watched: reach !== 'no' && chosenCovers(chosen, raw), pack: p.pack });
    }
  }
  return out;
}

/** Pure: every group's listings, in order. */
export function configuredSources(listings: readonly GroupListing[]): ConfiguredSource[] {
  return listings.flatMap(configuredFor);
}

/** The reads the loader makes. Every one is a GET; tests pass stubs. */
export type ConfigDeps = {
  inputs: (group: string) => Promise<ListedInput[]>;
  packs: (group: string) => Promise<{ id: string }[]>;
  packInputs: (group: string, pack: string) => Promise<ListedInput[]>;
  packRoutes: (group: string, pack: string) => Promise<PackRoute[]>;
  /** deployments/<g>.inputs (app KV GET); undefined when there is no record. */
  chosen: (group: string) => Promise<string[] | undefined>;
  /** Optional Stream version; not read by default (unknown is not treated as old). */
  version?: () => Promise<string | undefined>;
  /** Seconds since the epoch (tests move the clock). */
  nowS?: () => number;
};

async function defaultDeps(): Promise<ConfigDeps> {
  const api = await import('./api');
  return {
    inputs: (g) => api.listInputs(g),
    packs: (g) => api.listPacks(g),
    packInputs: (g, p) => api.listPackInputs(g, p),
    packRoutes: async (g, p) => (await api.listPackRoutes(g, p)) as PackRoute[],
    chosen: async (g) => {
      const rec = await api.kvGet<{ inputs?: unknown } | null>(`deployments/${g}`, null);
      return Array.isArray(rec?.inputs) ? rec.inputs.filter((k): k is string => typeof k === 'string') : undefined;
    },
  };
}

type Entry = { atS: number; items: Promise<ConfiguredSource[]> };
const cache = new Map<string, Entry>();

/** Forget the cached listings (tests; or after a deploy changed a group's route). */
export function clearConfigCache(group?: string): void {
  if (group === undefined) cache.clear();
  else cache.delete(group);
}

async function readGroup(group: string, d: ConfigDeps): Promise<{ listing: GroupListing; complete: boolean }> {
  const [inputs, packs, chosen, version] = await Promise.all([
    d.inputs(group),
    d.packs(group).catch(() => null),
    d.chosen(group).catch(() => undefined),
    d.version ? d.version().catch(() => undefined) : Promise.resolve(undefined),
  ]);
  let complete = packs !== null;
  const packIds = (packs ?? []).map((p) => p.id).filter((id) => id !== PULSE_PACK);
  const listed = await Promise.all(packIds.map(async (pack): Promise<PackListing | null> => {
    try {
      const [pi, routes] = await Promise.all([d.packInputs(group, pack), d.packRoutes(group, pack)]);
      return { pack, inputs: pi, routes };
    } catch { complete = false; return null; }
  }));
  return { listing: { group, inputs, packs: listed.filter((p): p is PackListing => p !== null), chosen, version }, complete };
}

/**
 * ConfiguredSource[] for the groups Pulse watches. A group read within CONFIG_TTL_S is served from memory.
 * A group whose inputs can't be read is left out and not cached; a partial read (a pack failed) is returned
 * but not cached, so the next call reads it again.
 */
export async function loadConfigured(groups: readonly string[], deps?: Partial<ConfigDeps>): Promise<ConfiguredSource[]> {
  const d: ConfigDeps = { ...(await (deps && deps.inputs && deps.packs && deps.packInputs && deps.packRoutes && deps.chosen
    ? Promise.resolve({} as ConfigDeps) : defaultDeps())), ...deps } as ConfigDeps;
  const now = d.nowS ?? (() => Math.floor(Date.now() / 1000));
  const lists = await Promise.all(groups.map(async (group) => {
    const t = now();
    const hit = cache.get(group);
    if (hit && t - hit.atS < CONFIG_TTL_S) {
      try { return await hit.items; } catch { /* a failed in-flight read: read again below */ }
    }
    const entry: Entry = {
      atS: t,
      items: readGroup(group, d).then(({ listing, complete }) => {
        if (!complete && cache.get(group) === entry) cache.delete(group);
        return configuredFor(listing);
      }),
    };
    cache.set(group, entry);
    try { return await entry.items; } catch {
      if (cache.get(group) === entry) cache.delete(group);
      return [];
    }
  }));
  return lists.flat();
}
