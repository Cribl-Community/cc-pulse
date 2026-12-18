/* Spec 085 D6: what the Remove Pulse confirmation shows. Pure: no request, no state. */

import { LOOKUP_IDS } from './backup';
import { ROUTE_ID } from './deploy';
import { installedSearches, setupFleet } from './demo';
import { PULSE_PACK, type RemovalScan } from './remove';
import { isPulseNotification, isPulseSaved } from './removeIds';

export type RemoveParts = { search: boolean; stream: boolean };
/** The text the user types to enable Remove. */
export const CONFIRM_TEXT = 'remove pulse';
export const SEARCH_WHERE = 'default_search';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Remove is enabled only on the exact text, outside demo mode, with something to remove. */
export function canRemove(text: string, demo: boolean, rows = 1): boolean {
  return !demo && rows > 0 && text === CONFIRM_TEXT;
}

/** The 041 table: one row per object type with a count, Where = default_search or the group name. */
export function removeRows(scan: RemovalScan, parts: RemoveParts): { where: string; text: string }[] {
  const rows: { where: string; text: string }[] = [];
  if (parts.search) {
    const s = scan.search;
    if (s.notifications.length) rows.push({ where: SEARCH_WHERE, text: plural(s.notifications.length, 'notification') });
    if (s.saved.length) rows.push({ where: SEARCH_WHERE, text: plural(s.saved.length, 'saved search', 'saved searches') });
    if (s.lookups.length) rows.push({ where: SEARCH_WHERE, text: plural(s.lookups.length, 'lookup') });
    rows.push({ where: SEARCH_WHERE, text: 'Clear the app record deployments/search' });
  }
  if (parts.stream) {
    for (const g of scan.groups) {
      if (g.route) rows.push({ where: g.group, text: `1 route (${ROUTE_ID}), then commit and deploy` });
      if (g.pack) rows.push({ where: g.group, text: `1 pack (${PULSE_PACK})` });
      if (g.dest) rows.push({ where: g.group, text: `1 destination (${g.destination ?? 'Pulse Lake destination'})` });
      for (const k of g.kept) rows.push({ where: g.group, text: `Kept: ${k.id}, because ${k.why}` });
      rows.push({ where: g.group, text: 'Clear the app records of this group' });
    }
  }
  return rows;
}

/** Review every object: each id that would be removed, by place. */
export function reviewObjects(scan: RemovalScan, parts: RemoveParts): { where: string; ids: string[] }[] {
  const out: { where: string; ids: string[] }[] = [];
  if (parts.search) {
    const s = scan.search;
    out.push({ where: SEARCH_WHERE, ids: [...s.notifications, ...s.saved, ...s.lookups] });
  }
  if (parts.stream) {
    for (const g of scan.groups) {
      const ids = [g.route ? `route ${ROUTE_ID}` : '', g.pack ? `pack ${PULSE_PACK}` : '', g.dest ? `destination ${g.destination ?? ''}` : ''].filter(Boolean);
      out.push({ where: g.group, ids });
    }
  }
  return out;
}

/** Left in place (D6, D8): never deleted, listed with their ids so an admin can remove them by hand. */
export function leftInPlace(scan: RemovalScan): string[] {
  const ids = (xs: string[]) => (xs.length ? xs.join(', ') : 'none found');
  return [
    `Lake datasets: ${ids(scan.datasets)}`,
    `Notification targets: ${ids(scan.targets)}`,
    `pulse_* objects that are not Pulse's: ${ids(scan.search.leftInPlace)}`,
    'The Pulse app itself, with its settings and backups',
  ];
}

/** Demo mode: the same Modal on the demo fleet. Nothing is read. */
export function demoScan(): RemovalScan {
  const fleet = setupFleet();
  const saved = installedSearches('standard').map((s) => s.id).filter(isPulseSaved).sort();
  const notifications = saved.filter((id) => id === 'pulse_state').map((id) => `${id}_notification__system_notifications`).filter(isPulseNotification);
  const groups: RemovalScan['groups'] = fleet.groups.filter((g) => g.workers > 0).map((g) => ({
    group: g.id, route: true, pack: !!g.pulse, dest: g.id === 'prod-eu', ...(g.id === 'prod-eu' ? { destination: 'pulse_lake' } : {}),
    table: { id: 'default', routes: [{ id: ROUTE_ID }, { id: 'default' }] }, kept: [],
  }));
  return {
    search: { saved, notifications, lookups: LOOKUP_IDS.slice(0, fleet.search?.lookups ?? 3), leftInPlace: ['pulse_my_report'] },
    groups, datasets: ['pulse_metrics', 'pulse_metrics_5m'], targets: fleet.search?.targets ?? [],
  };
}
