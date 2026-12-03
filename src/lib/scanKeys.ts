/** Saved-key load for Check all sources. A map that is not ready yet is not "every source is auto". */

export type KeyLoad<T> =
  | { status: 'loading'; stamp: string }
  | { status: 'error'; stamp: string }
  | { status: 'ready'; stamp: string; keys: T };

/**
 * One key map per group. A thrown load, or a value that is not a key map, is an error for the whole
 * check — it is not stored as `{}`, which `keyFor` would read as `auto`.
 */
export async function settleKeyLoad(
  groups: string[],
  load: (group: string) => Promise<Record<string, string>>,
): Promise<{ status: 'ready'; keys: Record<string, Record<string, string>> } | { status: 'error' }> {
  try {
    const entries = await Promise.all(groups.map(async (group) => {
      const saved = await load(group);
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
        throw new Error(`Saved sender keys for ${group} did not load`);
      }
      return [group, saved] as const;
    }));
    return { status: 'ready', keys: Object.fromEntries(entries) };
  } catch {
    return { status: 'error' };
  }
}

/**
 * Specs for a check. Undefined until this stamp's load is ready and every source's group is in the map.
 * A missing group is not scored as `auto` (that is what an empty initial `{}` used to do).
 */
export function specsIfReady<T extends { group: string; input: string }>(
  sources: T[],
  load: KeyLoad<Record<string, Record<string, string>>>,
  stamp: string,
  specFor: (keys: Record<string, string>, input: string) => string,
): (T & { spec: string })[] | undefined {
  if (load.status !== 'ready' || load.stamp !== stamp) return undefined;
  const out: (T & { spec: string })[] = [];
  for (const s of sources) {
    const groupKeys = load.keys[s.group];
    if (!groupKeys) return undefined;
    out.push({ ...s, spec: specFor(groupKeys, s.input) });
  }
  return out;
}
