// Spec 061 D4: the privacy pass of the diagnostics bundle. Pure: no fetch, no React.
//   - secret-looking keys are dropped from every object before it is written (defence in depth: the readers already
//     keep only safe fields where secrets live);
//   - Hide email addresses: every local@domain becomes l…@domain;
//   - Hide sender and host names: every known name becomes h:<8 hex>, one stable hash per bundle (salted), the same in
//     every file so rows still join.

/** Object keys whose string values are never written (tokens, passwords, URLs of targets, auth headers…). */
export const SECRET_KEY_RE = /token|secret|passw|api[-_]?key|authorization|credential|private[-_]?key|routing[-_]?key|^url$|webhook|^headers?$|cookie|signature/i;
export const REDACTED = '[redacted]';

/** A deep copy with every string (or object) value under a secret-looking key replaced by "[redacted]". Booleans and
 *  numbers stay (e.g. settings.ai.apiKeySet says whether a key is set, never the key). */
export function redactSecrets<T>(v: T, depth = 0): T {
  if (depth > 40 || v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => redactSecrets(x, depth + 1)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    out[k] = SECRET_KEY_RE.test(k) && (typeof x === 'string' || (x !== null && typeof x === 'object')) ? REDACTED : redactSecrets(x, depth + 1);
  }
  return out as T;
}

const EMAIL_RE = /([A-Za-z0-9_%+-])[A-Za-z0-9._%+-]*@((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})/g;

/** `ops.lead@corp.example` → `o…@corp.example` everywhere in `text`. Idempotent. */
export const maskEmails = (text: string): string => text.replace(EMAIL_RE, (_m, first: string, domain: string) => `${first}…@${domain}`);

/** FNV-1a, 32 bits. Enough to keep a few thousand names apart; the per-bundle salt keeps it from being looked up. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** A random salt for one bundle. */
export function newSalt(): string {
  try {
    const b = new Uint8Array(8);
    globalThis.crypto.getRandomValues(b);
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  } catch { return Math.random().toString(16).slice(2); }
}

/** `h:<8 lowercase hex>` of a name, stable for one salt. */
export const nameHash = (name: string, salt: string): string => `h:${fnv1a(`${salt}\u0000${name}`).toString(16).padStart(8, '0')}`;

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A replacer that swaps every name in `names` for its hash, wherever it stands as a whole token (not inside a longer
 * word, so `web-1` does not touch `web-10`). Longest names first. `keep` holds config names (groups, inputs, datasets)
 * that are never hashed, even when a sender carries the same name. Empty and 1-character names are ignored.
 */
export function nameHasher(names: Iterable<string>, salt: string, keep: Iterable<string> = []): { hide: (text: string) => string; map: Map<string, string> } {
  const kept = new Set(keep);
  const list = [...new Set([...names].map((n) => String(n ?? '').trim()))].filter((n) => n.length > 1 && !kept.has(n) && !/^h:[0-9a-f]{8}$/.test(n))
    .sort((a, b) => b.length - a.length);
  const map = new Map(list.map((n) => [n, nameHash(n, salt)]));
  if (!list.length) return { hide: (t) => t, map };
  // Inside JSON a name can appear escaped; match both spellings.
  const forms = new Map<string, string>();
  for (const n of list) { forms.set(n, map.get(n)!); const j = JSON.stringify(n).slice(1, -1); if (j !== n) forms.set(j, map.get(n)!); }
  // A name right after a JSON escape (`\n`, `\t`, `\r`) counts as a token start too: CSV text inside a JSON string.
  const re = new RegExp(`(?:(?<=\\\\[nrt])|(?<![A-Za-z0-9_.-]))(?:${[...forms.keys()].map(escRe).join('|')})(?![A-Za-z0-9_-]|\\.[A-Za-z0-9])`, 'g');
  return { hide: (text) => text.replace(re, (m) => forms.get(m) ?? m), map };
}
