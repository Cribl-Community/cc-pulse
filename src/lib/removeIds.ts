/* Spec 085 D3: the Pulse id families. Remove Pulse deletes an object only when its id is one Pulse writes; a user's own
 * `pulse_*` object (for example `pulse_my_report`) matches no family and is left in place. Pure: no imports, so the
 * delete guard never pulls in a module with side effects. The patterns follow what kql.ts savedSearches,
 * outdated.ts desiredSaved / desiredDerived, routes.ts (derived searches, notificationsFor, the roll call) and the
 * spec 029 ids (staleNotifications / staleDefaults) write. */

/** The alert kinds a derived route search carries (routes.ts RouteKind). */
const KIND = '(?:missing|source_down|digest|long_silence)';
/** A result slot copy (spec 036): `_s1` … `_s4`. */
const SLOT = '(?:_s[1-4])?';

/** The saved-search families, each anchored. */
export const PULSE_FAMILIES: readonly RegExp[] = [
  // The core searches (kql.ts savedSearches), across every load.
  /^pulse_(?:state|seen|rollup|ledger_asset|ledger_source|alert_missing|alert_source_down|alert_long_silence|source_digest)$/,
  // Spec 077 roll call and the search its notifications sit on.
  /^pulse_roll_call(?:_notify)?$/,
  // The Notifications page's test search.
  /^pulse_notify_test$/,
  // Derived route / default searches with their _firing<N> and _s<N> copies (routes.ts condStem / slotSearchId).
  new RegExp(`^pulse_route_(?:r\\d+|default)_${KIND}(?:_firing\\d*)?${SLOT}$`),
];

const SAVED_BODY = PULSE_FAMILIES.map((r) => r.source.replace(/^\^/, '').replace(/\$$/, '')).join('|');
/** A notification target id (the part after `__`). */
const TARGET = '[A-Za-z0-9_.-]+';
/** Spec 029's format suffixes (routes.ts SUFFIXES). */
const FORMAT = '(?:text|slack|json|pager_duty)';
/** `<pulse saved id>` followed by a 035 or 029 notification suffix, then an optional slot copy. */
const NOTIFICATION = new RegExp(
  `^(?:${SAVED_BODY})(?:_notification(?:__${TARGET})?|_notification_${FORMAT}|_route_r\\d+(?:__${TARGET})?|_route_r\\d+_${FORMAT})${SLOT}$`,
);

/** The 4 lookups Pulse writes (backup.ts LOOKUP_IDS; kept inline so this module imports nothing). */
const LOOKUPS: readonly string[] = ['pulse_overrides.csv', 'pulse_assets.csv', 'pulse_names.csv', 'pulse_maintenance.csv'];

/** Every saved-search id desiredSaved / desiredDerived write, and pulse_notify_test. */
export function isPulseSaved(id: string): boolean {
  return typeof id === 'string' && PULSE_FAMILIES.some((r) => r.test(id));
}

/** `<pulse saved id>_notification(__<t>)?(_sN)?`, `_route_r<N>__<t>(_sN)?`, 029's `_notification_<format>`,
 *  `_route_r<N>` and `_route_r<N>_<format>` (each with `_sN`), the roll call's, pulse_notify_test_notification. */
export function isPulseNotification(id: string): boolean {
  return typeof id === 'string' && NOTIFICATION.test(id);
}

/** Exactly LOOKUP_IDS. */
export function isPulseLookup(id: string): boolean {
  return LOOKUPS.includes(id);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `<ds>`, `<ds>_5m|_15m|_1h|_seen`, and the same on the `<ds>_pq` copy. */
export function isPulseDataset(id: string, dataset: string): boolean {
  if (typeof id !== 'string' || typeof dataset !== 'string' || !dataset) return false;
  return new RegExp(`^${escape(dataset)}(?:_pq)?(?:_5m|_15m|_1h|_seen)?$`).test(id);
}
