/* Novelty: new sources and senders (spec 082). Pure: no React, no api, no fetch. */
export const KNOWN_MAX = 5000;
export const NEW_SENDERS_MAX = 25;
export const KEY_CHANGE_GRACE_S = 86400;
export const CONFIG_TTL_S = 600;
export const KV_PART_BYTES = 40000;

/** deployedAtS: set only by the setup final Deploy (D7 first install). The source is inside the key-change grace from
 *  then on, whatever key it keeps (`auto` too): its senders are seeded from the first state rows, the rest absorbed. */
export type KnownSource = { group: string; input: string; knownAtS: number; ackedAtS?: number; ackedBy?: string; deployedAtS?: number };
export type KnownSources = { v: 1; seededAtS: number; items: KnownSource[] };
export type KnownSenders = { v: 1; names: string[]; seededAtS: number; keySpec: string; off?: true };
export type ConfiguredSource = { group: string; input: string; watched: boolean; pack?: string; reason?: 'quickconnect' };
export type NewItem =
  | { kind: 'source'; group: string; input: string; lastSeenS: number; watched: boolean; senders: number; keySrc?: string; reason?: 'quickconnect' }
  | { kind: 'sender'; group: string; input: string; asset: string; lastSeenS: number; keySrc: string }
  | { kind: 'burst'; group: string; input: string; count: number; examples: string[] }
  | { kind: 'over-cap'; group: string; input: string };
export type KnownSendersPart = (KnownSenders & { parts: number }) | { names: string[] };

/** 'syslog:in_syslog:udp' -> 'syslog:in_syslog'; pack ids ('syslog:pck-a.src-b') are kept. */
export function sourceKeyOf(inputId: string): string {
  const m = /^([^:]+:[^:]+):[^:]+$/.exec(inputId);
  return m ? m[1] : inputId;
}

const hex = (s: string): string =>
  Array.from(new TextEncoder().encode(s), (b) => b.toString(16).padStart(2, '0')).join('');

export function knownSendersKey(group: string, input: string): string {
  return `known/senders/${group}/${hex(input)}`;
}

export function knownSourcesKey(group: string): string {
  return `known/sources/${group}`;
}

export function sourcesByGroup(s: KnownSources): Record<string, KnownSources> {
  const out: Record<string, KnownSources> = {};
  for (const it of s.items) {
    const k = knownSourcesKey(it.group);
    (out[k] ??= { v: 1, seededAtS: s.seededAtS, items: [] }).items.push(it);
  }
  return out;
}

const bytes = (v: unknown): number => new TextEncoder().encode(JSON.stringify(v)).length;

export function packKnownSenders(rec: KnownSenders, maxBytes: number = KV_PART_BYTES): KnownSendersPart[] {
  const names = [...rec.names].sort();
  // Part 0 is measured with a wide placeholder count so the final count always fits.
  const head = (n: string[], parts: number): KnownSendersPart => ({ ...rec, names: n, parts });
  const chunks: string[][] = [[]];
  let size = bytes(head([], 99999));
  for (const name of names) {
    const add = bytes(name) + 1; // comma
    if (size + add > maxBytes && chunks[chunks.length - 1].length > 0) {
      chunks.push([]);
      size = bytes({ names: [] });
    }
    chunks[chunks.length - 1].push(name);
    size += add;
  }
  return chunks.map((c, i) => (i === 0 ? head(c, chunks.length) : { names: c }));
}

export function unpackKnownSenders(parts: unknown[]): KnownSenders | undefined {
  const p0 = parts[0] as (Partial<KnownSenders> & { parts?: number }) | undefined;
  if (!p0 || typeof p0 !== 'object' || !Array.isArray(p0.names)) return undefined;
  const count = typeof p0.parts === 'number' && p0.parts >= 1 ? Math.floor(p0.parts) : 1;
  let names: string[] = [...p0.names];
  for (let i = 1; i < count; i++) {
    const p = parts[i] as { names?: string[] } | undefined;
    if (!p || typeof p !== 'object' || !Array.isArray(p.names)) return undefined;
    names = names.concat(p.names);
  }
  const rest = { ...p0 } as Record<string, unknown>;
  delete rest.parts;
  delete rest.names;
  return { ...rest, names: names.sort() } as unknown as KnownSenders;
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

type EntLike = { group: string; input: string; asset: string; last_seen: number; key_src: string };

/** New sources, new senders, bursts and over-cap rows (D4, D8, R1-R7). Never mutates its arguments. */
export function findNew(
  entities: EntLike[], configured: ConfiguredSource[], sources: KnownSources | undefined,
  senders: Record<string, KnownSenders>, keyChangedAtS: Record<string, number>, nowS: number,
): NewItem[] {
  if (!sources) return [];
  const sk = (g: string, i: string) => `${g}\u0000${sourceKeyOf(i)}`;
  const known = new Set(sources.items.map((i) => sk(i.group, i.input)));
  // group -> source -> asset -> {last, keySrc}
  const bySrc = new Map<string, { group: string; input: string; assets: Map<string, { last: number; keySrc: string }> }>();
  for (const e of entities) {
    const k = sk(e.group, e.input);
    let s = bySrc.get(k);
    if (!s) bySrc.set(k, (s = { group: e.group, input: sourceKeyOf(e.input), assets: new Map() }));
    const cur = s.assets.get(e.asset);
    if (!cur || e.last_seen > cur.last) s.assets.set(e.asset, { last: e.last_seen, keySrc: e.key_src });
  }
  const sourceRows: Extract<NewItem, { kind: 'source' }>[] = [];
  const seen = new Set<string>();
  const addSource = (group: string, input: string, cfgWatched: boolean, reason?: 'quickconnect') => {
    const key = sk(group, input);
    if (seen.has(key) || known.has(key)) return;
    seen.add(key);
    const hb = bySrc.get(key);
    const assets = hb ? [...hb.assets.values()] : [];
    const row: Extract<NewItem, { kind: 'source' }> = {
      kind: 'source', group, input: sourceKeyOf(input),
      lastSeenS: assets.reduce((m, a) => Math.max(m, a.last), 0),
      watched: assets.length > 0 || cfgWatched, senders: assets.length,
    };
    if (reason && !row.watched) row.reason = reason;
    if (assets.length) {
      const counts = new Map<string, number>();
      for (const a of assets) counts.set(a.keySrc, (counts.get(a.keySrc) ?? 0) + 1);
      row.keySrc = [...counts.entries()].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]))[0][0];
    }
    sourceRows.push(row);
  };
  for (const c of configured) addSource(c.group, c.input, c.watched, c.reason);
  for (const s of bySrc.values()) addSource(s.group, s.input, true);
  sourceRows.sort((a, b) => Number(b.watched) - Number(a.watched) || b.senders - a.senders || cmp(a.group, b.group) || cmp(a.input, b.input));

  const over: NewItem[] = [], bursts: NewItem[] = [], rows: Extract<NewItem, { kind: 'sender' }>[] = [];
  for (const s of bySrc.values()) {
    if (!known.has(sk(s.group, s.input))) continue;
    const dk = knownSendersKey(s.group, s.input);
    const rec = senders[dk];
    if (!rec) continue;
    const ch = keyChangedAtS[dk];
    if (ch !== undefined && nowS - ch < KEY_CHANGE_GRACE_S) continue;
    const names = new Set(rec.names);
    const fresh = [...s.assets.keys()].filter((n) => !names.has(n)).sort(cmp);
    if (names.size + fresh.length > KNOWN_MAX) {
      if (!rec.off) over.push({ kind: 'over-cap', group: s.group, input: s.input });
      continue;
    }
    if (fresh.length > NEW_SENDERS_MAX) {
      bursts.push({ kind: 'burst', group: s.group, input: s.input, count: fresh.length, examples: fresh.slice(0, 5) });
      continue;
    }
    for (const asset of fresh) {
      const a = s.assets.get(asset)!;
      rows.push({ kind: 'sender', group: s.group, input: s.input, asset, lastSeenS: a.last, keySrc: a.keySrc });
    }
  }
  const byGsi = (a: { group: string; input: string }, b: { group: string; input: string }) => cmp(a.group, b.group) || cmp(a.input, b.input);
  over.sort(byGsi as never);
  bursts.sort(byGsi as never);
  rows.sort((a, b) => byGsi(a, b) || cmp(a.asset, b.asset));
  return [...sourceRows, ...over, ...bursts, ...rows];
}

type SeedEnt = { group: string; input: string; asset: string };
type Pair = { sources: KnownSources; senders: Record<string, KnownSenders> };

const uniqSorted = (a: Iterable<string>): string[] => Array.from(new Set(a)).sort(cmp);

function namesOf(entities: SeedEnt[], group: string, input: string): string[] {
  return entities.filter((e) => e.group === group && sourceKeyOf(e.input) === input).map((e) => e.asset);
}

/** Adds names without passing KNOWN_MAX. */
function withNames(rec: KnownSenders, add: string[]): KnownSenders {
  const names = new Set(rec.names);
  for (const n of uniqSorted(add)) {
    if (names.size >= KNOWN_MAX) break;
    names.add(n);
  }
  return { ...rec, names: uniqSorted(names) };
}

/** D7: every current source and sender becomes known. Never mutates its arguments. */
export function seed(entities: SeedEnt[], configured: ConfiguredSource[], nowS: number): Pair {
  const srcs = new Map<string, { group: string; input: string }>();
  const add = (group: string, input: string) => {
    const input2 = sourceKeyOf(input);
    srcs.set(`${group}\u0000${input2}`, { group, input: input2 });
  };
  for (const c of configured) add(c.group, c.input);
  for (const e of entities) add(e.group, e.input);
  const list = [...srcs.values()].sort((a, b) => cmp(a.group, b.group) || cmp(a.input, b.input));
  const senders: Record<string, KnownSenders> = {};
  for (const s of list) {
    senders[knownSendersKey(s.group, s.input)] = withNames(
      { v: 1, names: [], seededAtS: nowS, keySpec: '' }, namesOf(entities, s.group, s.input));
  }
  return {
    sources: { v: 1, seededAtS: nowS, items: list.map((s) => ({ group: s.group, input: s.input, knownAtS: nowS })) },
    senders,
  };
}

/** D10, R5, R6, R8: add-only merge. Never mutates its arguments. */
export function acknowledge(
  items: NewItem[], sources: KnownSources, senders: Record<string, KnownSenders>, entities: SeedEnt[],
  user: string, nowS: number,
): Pair {
  const outSrc: KnownSources = { ...sources, items: sources.items.map((i) => ({ ...i })) };
  const outSnd: Record<string, KnownSenders> = {};
  for (const [k, v] of Object.entries(senders)) outSnd[k] = { ...v, names: [...v.names] };
  const rec = (g: string, i: string): KnownSenders => {
    const k = knownSendersKey(g, i);
    return (outSnd[k] ??= { v: 1, names: [], seededAtS: nowS, keySpec: '' });
  };
  const put = (g: string, i: string, names: string[]) => {
    const k = knownSendersKey(g, i);
    outSnd[k] = withNames(rec(g, i), names);
  };
  for (const it of items) {
    const input = sourceKeyOf(it.input);
    if (it.kind === 'source') {
      const ex = outSrc.items.find((s) => s.group === it.group && sourceKeyOf(s.input) === input);
      if (ex) {
        ex.ackedAtS ??= nowS;
        ex.ackedBy ??= user;
      } else outSrc.items.push({ group: it.group, input, knownAtS: nowS, ackedAtS: nowS, ackedBy: user });
      put(it.group, input, namesOf(entities, it.group, input));
    } else if (it.kind === 'sender') put(it.group, input, [it.asset]);
    else if (it.kind === 'burst') put(it.group, input, namesOf(entities, it.group, input));
    else {
      const k = knownSendersKey(it.group, input);
      outSnd[k] = { ...rec(it.group, input), off: true };
    }
  }
  return { sources: outSrc, senders: outSnd };
}

/** R9: within the key-change grace, absorb renamed senders; after it, the record unchanged. */
export function absorbRenames(record: KnownSenders, entities: { asset: string }[], changedAtS: number, nowS: number): KnownSenders {
  if (nowS - changedAtS >= KEY_CHANGE_GRACE_S) return { ...record, names: [...record.names] };
  return { ...record, names: uniqSorted([...record.names, ...entities.map((e) => e.asset)]) };
}

export function probeInputsFor(current: { untilS: number; inputs: string[] }, add: string[] | 'all', nowS: number): string[] {
  if (add === 'all') return [];
  if (current.untilS <= nowS) return [...add];
  if (current.inputs.length === 0 || add.length === 0) return [];
  return Array.from(new Set([...current.inputs, ...add]));
}
