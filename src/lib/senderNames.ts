import type { Inventory } from './inventory';

const KEY_SENTENCE = "To watch them as one sender, change the source's key.";
const MAX_NAME = 80;

type Seen = { asset: string; input: string };

const trimName = (name: string) => name.trim();
const norm = (s: string) => s.toLowerCase();

const inputsFor = (seen: readonly Seen[], asset: string) =>
  [...new Set(seen.filter((s) => s.asset === asset).map((s) => s.input))];

const addPair = (out: Seen[], seenKey: Set<string>, asset: unknown, input: unknown) => {
  if (asset === undefined || asset === null || input === undefined || input === null) return;
  const a = String(asset).trim();
  const i = String(input).trim();
  if (!a || !i) return;
  const k = `${a}\0${i}`;
  if (seenKey.has(k)) return;
  seenKey.add(k);
  out.push({ asset: a, input: i });
};

/** Every known (asset, input) pair: live entities, gone-quiet rows, and an inventory row's last input. */
export function knownSeen(
  entities: readonly { asset?: unknown; input?: unknown }[],
  quiet: readonly { asset?: unknown; input?: unknown }[] = [],
  inv: Inventory = {},
): Seen[] {
  const out: Seen[] = [];
  const seenKey = new Set<string>();
  for (const e of entities) addPair(out, seenKey, e.asset, e.input);
  for (const r of quiet) addPair(out, seenKey, r.asset, r.input);
  for (const [asset, info] of Object.entries(inv)) addPair(out, seenKey, asset, info?.input);
  return out;
}

/** Remember the one source a sender was seen on, so a later edit still knows which input the name shares. */
export function stampLastInput<T extends { input?: string }>(info: T, asset: string, seen: readonly Seen[]): T {
  const inputs = inputsFor(seen, asset);
  if (inputs.length !== 1 || info.input === inputs[0]) return info;
  return { ...info, input: inputs[0] };
}

/** Display label for a received name (spec 070 D4). */
export function senderLabel(asset: string, inv: Inventory): { label: string; received?: string } {
  const raw = inv[asset]?.name;
  const dn = raw === undefined ? undefined : trimName(raw);
  if (dn) {
    if (norm(dn) !== norm(asset)) return { label: dn, received: asset };
    return { label: dn };
  }
  return { label: asset };
}

/** Plain sentence form: display name, or `display (received)` when they differ. */
export function senderPlain(asset: string, inv: Inventory): string {
  const { label, received } = senderLabel(asset, inv);
  return received ? `${label} (${received})` : label;
}

/** Case-insensitive substring match on the received name or the display name. */
export function matchesSender(q: string, asset: string, inv: Inventory): boolean {
  const needle = norm(q);
  if (!needle) return true;
  const { label, received } = senderLabel(asset, inv);
  if (norm(label).includes(needle)) return true;
  if (received !== undefined && norm(received).includes(needle)) return true;
  return norm(asset).includes(needle);
}

type AskRow = { asset: string; input: string };
type SenderMatch = (q: string, asset: string, inv: Inventory) => boolean;

const uniqueAssets = (assets: string[]) => [...new Set(assets)];

/** `display (received)` is how Ask context names a sender. The part in parentheses is the key. */
const calledAs = (query: string): { text: string; hinted?: string } => {
  const q = trimName(query);
  const m = q.match(/^(.*)\(([^)]+)\)\s*$/);
  if (!m) return { text: q };
  return { text: trimName(m[1]), hinted: trimName(m[2]) };
};

/** One received name from this pool, or undefined when the query matches nobody or more than one sender.
 *  Exact received name, then exact display name, then a unique matchesSender hit. */
function pickSender(text: string, pool: string[], inv: Inventory, fuzzy: boolean, match: SenderMatch): string | undefined {
  if (!text || !pool.length) return undefined;
  if (pool.includes(text)) return text;
  const folded = pool.filter((a) => norm(a) === norm(text));
  if (folded.length === 1) return folded[0];
  const byLabel = pool.filter((a) => {
    const { label, received } = senderLabel(a, inv);
    return received !== undefined && norm(label) === norm(text);
  });
  if (byLabel.length === 1) return byLabel[0];
  if (!fuzzy) return undefined;
  const hits = pool.filter((a) => match(text, a, inv));
  return hits.length === 1 ? hits[0] : undefined;
}

/** Received name an Ask action named. Display name or received name. Undefined when the name is empty or matches
 *  more than one sender — the override key must be the received name, never a display name that is not the sender.
 *  A string that matches no known sender is returned unchanged: it is already a received name. */
export function resolveAskAsset(
  query: string,
  fleet: readonly AskRow[],
  inv: Inventory,
  input?: string,
  match: SenderMatch = matchesSender,
): string | undefined {
  const q = trimName(query);
  if (!q) return undefined;
  const { text, hinted } = calledAs(q);
  const scoped = uniqueAssets(fleet.filter((e) => !input || e.input === input).map((e) => e.asset));
  const wide = uniqueAssets([...fleet.map((e) => e.asset), ...Object.keys(inv)]);
  const pools = input && scoped.length ? [scoped, wide] : [wide];

  if (hinted) {
    for (const pool of pools) {
      if (pool.includes(hinted)) return hinted;
      const folded = pool.filter((a) => norm(a) === norm(hinted));
      if (folded.length === 1) return folded[0];
    }
  }

  const probe = text || q;
  const scopedPool = pools.length > 1 ? pools[0] : undefined;
  if (scopedPool) {
    const onInput = pickSender(probe, scopedPool, inv, true, match);
    if (onInput) return onInput;
    // A substring that hits several senders on this input must not fall through to a different sender.
    if (scopedPool.some((a) => match(probe, a, inv))) return undefined;
  }
  const hit = pickSender(probe, pools[pools.length - 1], inv, pools.length === 1, match);
  if (hit) return hit;

  const known = wide.some((a) => match(probe, a, inv) || (hinted !== undefined && norm(a) === norm(hinted)));
  if (!known && hinted === undefined) return q;
  return undefined;
}

export type ClusterMemberReject = { token: string; reason: 'none' | 'many' };

/** Received names for an HA cluster's Members field. Same order as `resolveAskAsset`
 *  (exact received, then exact display, then a unique `matchesSender` hit), scoped to this fleet.
 *  A token that matches no sender or more than one is rejected and must not become an inventory key.
 *  An unknown string is not kept: cluster keys are received names of senders in the fleet. */
export function resolveClusterMembers(
  text: string,
  fleet: readonly { asset: string }[],
  inv: Inventory,
): { members: string[]; rejected: ClusterMemberReject[] } {
  const pool = uniqueAssets(fleet.map((e) => e.asset));
  const members: string[] = [];
  const rejected: ClusterMemberReject[] = [];
  for (const token of text.split(/[\s,]+/).filter(Boolean)) {
    const hit = pickSender(token, pool, inv, true, matchesSender);
    if (hit) {
      if (!members.includes(hit)) members.push(hit);
      continue;
    }
    if (rejected.some((r) => r.token === token)) continue;
    const many = pool.filter((a) => matchesSender(token, a, inv)).length > 1;
    rejected.push({ token, reason: many ? 'many' : 'none' });
  }
  return { members, rejected };
}

/** Names every Members token that matches no fleet sender or more than one. */
export function clusterMemberError(rejected: readonly ClusterMemberReject[]): string {
  return `${rejected.map((r) => (
    r.reason === 'many' ? `${r.token} matches more than one sender` : `${r.token} matches no sender`
  )).join('. ')}.`;
}

const conflictMessage = (want: string, otherAsset: string, input: string | null) =>
  input
    ? `${want} already names ${otherAsset} on ${input}. ${KEY_SENTENCE}`
    : `${want} already names ${otherAsset}. ${KEY_SENTENCE}`;

/** D3 refusal when another received name on a shared input already has this display name.
 *  A sender with no known input could be on any source, so a name already used anywhere is refused. */
export function nameConflict(inv: Inventory, seen: Seen[], asset: string, name: string): string | null {
  const want = trimName(name);
  if (!want) return null;
  const current = inv[asset]?.name;
  if (current !== undefined && norm(trimName(current)) === norm(want)) return null;
  const myInputs = inputsFor(seen, asset);
  const known = myInputs.length > 0;
  const wantL = norm(want);
  const seenAssets = new Set<string>();
  for (const other of seen) {
    seenAssets.add(other.asset);
    if (other.asset === asset) continue;
    if (known && !myInputs.includes(other.input)) continue;
    const otherName = inv[other.asset]?.name;
    if (otherName === undefined) continue;
    if (norm(trimName(otherName)) !== wantL) continue;
    return conflictMessage(want, other.asset, other.input);
  }
  if (!known) {
    for (const [otherAsset, info] of Object.entries(inv)) {
      if (otherAsset === asset || seenAssets.has(otherAsset)) continue;
      const dn = info.name === undefined ? '' : trimName(info.name);
      if (!dn || norm(dn) !== wantL) continue;
      const stored = info.input?.trim();
      return conflictMessage(want, otherAsset, stored || null);
    }
  }
  return null;
}

const seenAssets = (seen: Seen[]) => new Set(seen.map((s) => s.asset));

const sharedInput = (seen: Seen[], a1: string, a2: string) => {
  const i1 = new Set(inputsFor(seen, a1));
  for (const inp of inputsFor(seen, a2)) if (i1.has(inp)) return inp;
  return null;
};

const duplicateReason = (inv: Inventory, seen: Seen[], asset: string, name: string, prior: { asset: string; name: string }[]): string | null => {
  const wantL = norm(name);
  const mine = inputsFor(seen, asset);
  const known = mine.length > 0;
  const matches = (other: string, raw: string | undefined) => {
    if (other === asset || raw === undefined) return false;
    const dn = trimName(raw);
    return !!dn && norm(dn) === wantL;
  };
  const where = (other: string) => {
    if (known) return sharedInput(seen, asset, other);
    return inputsFor(seen, other)[0] ?? inv[other]?.input?.trim() ?? null;
  };
  const reason = (other: string) => {
    const inp = where(other);
    return inp ? `duplicate on ${inp}` : 'duplicate';
  };
  for (const [other, info] of Object.entries(inv)) {
    if (!matches(other, info.name)) continue;
    if (known && !sharedInput(seen, asset, other)) continue;
    return reason(other);
  }
  for (const row of prior) {
    if (!matches(row.asset, row.name)) continue;
    if (known && !sharedInput(seen, asset, row.asset)) continue;
    return reason(row.asset);
  }
  return null;
};

/** Parse received,name lines for bulk import (spec 070). */
export function parseNamesCsv(
  text: string,
  inv: Inventory,
  seen: Seen[],
): { rows: { asset: string; name: string; notSeen: boolean }[]; errors: { line: number; reason: string }[] } {
  const rows: { asset: string; name: string; notSeen: boolean }[] = [];
  const errors: { line: number; reason: string }[] = [];
  const prior: { asset: string; name: string }[] = [];
  const priorReceived = new Set<string>();
  const inSeen = seenAssets(seen);
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = lines[i];
    const t = raw.trim();
    if (!t) continue;
    if (norm(t) === 'received,name') continue;
    const comma = raw.indexOf(',');
    if (comma < 0) {
      errors.push({ line: lineNo, reason: 'bad line' });
      continue;
    }
    const asset = trimName(raw.slice(0, comma));
    const namePart = raw.slice(comma + 1);
    const name = trimName(namePart);
    if (!asset || !name) {
      errors.push({ line: lineNo, reason: 'empty' });
      continue;
    }
    if (priorReceived.has(asset)) {
      errors.push({ line: lineNo, reason: 'duplicate received' });
      continue;
    }
    // A comma in the display name is a second sender once the alert lists flatten on commas.
    if (name.includes(',')) {
      errors.push({ line: lineNo, reason: 'comma' });
      continue;
    }
    if (name.length > MAX_NAME) {
      errors.push({ line: lineNo, reason: 'too long' });
      continue;
    }
    const dup = duplicateReason(inv, seen, asset, name, prior);
    if (dup) {
      errors.push({ line: lineNo, reason: dup });
      continue;
    }
    const row = { asset, name, notSeen: !inSeen.has(asset) };
    rows.push(row);
    prior.push({ asset, name });
    priorReceived.add(asset);
  }
  return { rows, errors };
}