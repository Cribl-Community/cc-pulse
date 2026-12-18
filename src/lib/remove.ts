/* Spec 085: Remove Pulse. D10: removeObject is the one guarded delete site for Cribl objects. Every DELETE on a saved
 * search, a notification, a lookup, the pack or the destination goes through it, and it refuses (throws, without a
 * request) any id that fails its kind's family test (removeIds.ts, D3), any pack other than cribl-pulse, a pack or
 * destination without a group, and any other kind. The app's own KV keys go through api.ts kvDelete. */

import { api, ApiError, kvDelete, kvKeys, type Row } from './api';
import { backupStep, LOOKUP_IDS } from './backup';
import { commitSteps, ROUTE_ID, type Step } from './deploy';
import { isPulseDataset, isPulseLookup, isPulseNotification, isPulseSaved } from './removeIds';

export type RemoveKind = 'saved' | 'notification' | 'lookup' | 'pack' | 'output';

/** The only pack Pulse installs. */
export const PULSE_PACK = 'cribl-pulse';
const SEARCH = '/m/default_search';
/** A Stream id (group or destination): letters, digits, `_` and `-` (settings.ts DESTINATION_RE). */
const STREAM_ID = /^[A-Za-z0-9_-]+$/;

const refuse = (why: string): never => { throw new Error(`Remove Pulse refused: ${why}`); };
const needGroup = (kind: RemoveKind, group: string | undefined): string =>
  typeof group === 'string' && STREAM_ID.test(group) ? group : refuse(`${kind} needs a worker group (got ${JSON.stringify(group)})`);

/* ---------- scanRemoval: a fresh, read-only look at what Pulse would remove (D3, D4, D8) ---------- */
export type RemoveReads = { get(path: string): Promise<unknown>; deployed(): Promise<string[]> };
export type RemovalScan = {
  search: { saved: string[]; notifications: string[]; lookups: string[]; leftInPlace: string[] };
  groups: { group: string; route: boolean; pack: boolean; dest: boolean; destination?: string; table?: Row & { id: string; routes: Row[] }; kept: { id: string; why: string }[] }[];
  datasets: string[]; targets: string[];
};

const PACK_REF = `pack:${PULSE_PACK}`;
const DEST_DESCRIPTION = 'Pulse heartbeat metrics';
const itemsOf = (body: unknown): Row[] => {
  const b = body as { items?: unknown } | unknown[] | null | undefined;
  const list = Array.isArray(b) ? b : Array.isArray(b?.items) ? b.items : [];
  return list.filter((x): x is Row => !!x && typeof x === 'object');
};
const idsOf = (rows: Row[]): string[] => rows.map((r) => r.id).filter((id): id is string => typeof id === 'string');

/** Reads only (GET through r.get). Nothing is written or deleted. */
export async function scanRemoval(r: RemoveReads, s: { destination: string; dataset: string }): Promise<RemovalScan> {
  const groupRows = itemsOf(await r.get('/master/groups')).filter((g) => {
    const id = String(g.id ?? '');
    return !g.isFleet && g.type !== 'lake_search' && !/search|outpost/.test(id);
  });
  const deployed = new Set(await r.deployed());
  const groups: RemovalScan['groups'] = [];
  for (const g of groupRows) {
    const group = String(g.id);
    if (!STREAM_ID.test(group)) continue;
    const tables = itemsOf(await r.get(`/m/${group}/routes/default`));
    const packs = idsOf(itemsOf(await r.get(`/m/${group}/packs`)));
    const outputs = itemsOf(await r.get(`/m/${group}/system/outputs`));
    const table = tables.find((t) => Array.isArray(t.routes) && (t.routes as Row[]).some((x) => x?.id === ROUTE_ID));
    const route = !!table;
    const packInstalled = packs.includes(PULSE_PACK);
    if (!route && !packInstalled && !deployed.has(group)) continue;

    const others = tables.flatMap((t) => (Array.isArray(t.routes) ? (t.routes as Row[]) : [])).filter((x) => x?.id !== ROUTE_ID);
    const kept: { id: string; why: string }[] = [];
    let pack = false;
    if (packInstalled) {
      const users = others.filter((x) => x.pipeline === PACK_REF).map((x) => String(x.id ?? x.name ?? '?'));
      if (users.length) kept.push({ id: PULSE_PACK, why: `route ${users.join(', ')} still uses ${PACK_REF}` });
      else pack = true;
    }
    let dest = false;
    const out = outputs.find((o) => o.id === s.destination);
    if (out) {
      const routeUsers = others.filter((x) => x.output === s.destination).map((x) => String(x.id ?? x.name ?? '?'));
      const outUsers = outputs.filter((o) => o.id !== s.destination && (o.defaultId === s.destination || o.output === s.destination
        || (Array.isArray(o.rules) && (o.rules as Row[]).some((x) => x?.output === s.destination)))).map((o) => String(o.id));
      if (out.type !== 'cribl_lake') kept.push({ id: s.destination, why: `it is type ${String(out.type)}, not cribl_lake` });
      else if (!String(out.description ?? '').startsWith(DEST_DESCRIPTION)) kept.push({ id: s.destination, why: `its description does not start with "${DEST_DESCRIPTION}", so Pulse did not create it` });
      else if (routeUsers.length || outUsers.length) kept.push({ id: s.destination, why: `still used by ${[...routeUsers.map((x) => `route ${x}`), ...outUsers.map((x) => `output ${x}`)].join(', ')}` });
      else dest = true;
    }
    const entry: RemovalScan['groups'][number] = { group, route, pack, dest, kept };
    if (dest) entry.destination = s.destination;
    if (table) entry.table = { ...table, id: String(table.id ?? 'default'), routes: table.routes as Row[] };
    groups.push(entry);
  }

  const savedAll = idsOf(itemsOf(await r.get('/m/default_search/search/saved')));
  const notesAll = itemsOf(await r.get('/m/default_search/notifications'));
  const lookupAll = idsOf(itemsOf(await r.get('/m/default_search/system/lookups')));
  const noteIds = idsOf(notesAll);
  const saved = savedAll.filter(isPulseSaved).sort();
  const notifications = noteIds.filter(isPulseNotification).sort();
  const lookups = LOOKUP_IDS.filter((id) => lookupAll.includes(id));
  const left = new Set<string>();
  for (const id of savedAll) if (id.startsWith('pulse_') && !isPulseSaved(id)) left.add(id);
  for (const id of noteIds) if (id.startsWith('pulse_') && !isPulseNotification(id)) left.add(id);
  for (const id of lookupAll) if (id.startsWith('pulse_') && !isPulseLookup(id)) left.add(id);

  const datasets = idsOf(itemsOf(await r.get('/products/lake/lakes/default/datasets').catch(() => []))).filter((id) => isPulseDataset(id, s.dataset)).sort();
  const known = new Set(notifications);
  const used = new Set<string>();
  for (const n of notesAll) if (known.has(String(n.id)) && Array.isArray(n.targets)) for (const t of n.targets) if (typeof t === 'string') used.add(t);
  const targetIds = new Set(idsOf(itemsOf(await r.get('/notification-targets').catch(() => []))));
  const targets = [...used].filter((t) => targetIds.has(t)).sort();

  return { search: { saved, notifications, lookups, leftInPlace: [...left].sort() }, groups, datasets, targets };
}

/* ---------- removePlan: ordered Search and per-group Stream steps (D5, D6) ---------- */
/** Each lane's steps need the step before, so a failed step stops its lane only (Retry / Skip as in 016). */
function chain(lane: string, steps: Step[]): Step[] {
  return steps.map((s, i) => ({ ...s, id: `${lane}/${s.id}`, ...(i > 0 ? { needs: [`${lane}/${steps[i - 1].id}`] } : {}) }));
}

export function removePlan(scan: RemovalScan, parts: { search: boolean; stream: boolean }): Step[] {
  const plan: Step[] = [];
  if (parts.search) {
    const s = scan.search;
    const each = (kind: RemoveKind, ids: string[]) => async () => {
      for (const id of ids) await removeObject(kind, id);
      return `removed ${ids.length}`;
    };
    const search: Step[] = [
      backupStep(undefined, 'before Remove Pulse'),
      { id: 'notifications', title: 'Remove notifications', detail: `delete ${s.notifications.length} Pulse notifications`, volatile: true, run: each('notification', s.notifications) },
      { id: 'saved', title: 'Remove saved searches', detail: `delete ${s.saved.length} Pulse saved searches`, volatile: true, run: each('saved', s.saved) },
      { id: 'lookups', title: 'Remove lookups', detail: `delete ${s.lookups.length} Pulse lookups`, volatile: true, run: each('lookup', s.lookups) },
      { id: 'kv', title: 'Clear Search record', detail: 'clear the app record deployments/search', run: async () => { await kvDelete('deployments/search'); return 'cleared'; } },
    ];
    plan.push(...chain('search', search));
  }
  if (parts.stream) {
    for (const g of scan.groups) {
      const group = g.group;
      const steps: Step[] = [];
      if (g.route && g.table) {
        const tableId = g.table.id;
        steps.push({ id: 'route', title: 'Remove the route', detail: `group ${group}: take ${ROUTE_ID} out of the routes table`, volatile: true,
          run: async () => {
            // Re-read the table when the step runs (as deploy.ts upsertRoute does), never the scan-time copy: a Retry
            // can come much later, and a full-table PATCH of an old copy would revert routes changed in between (D4.1).
            const tables = itemsOf(await api(`/m/${group}/routes/default`)).filter((t) => Array.isArray(t.routes));
            const has = (t: Row) => (t.routes as Row[]).some((r) => r?.id === ROUTE_ID);
            const table = tables.find((t) => has(t) && String(t.id ?? 'default') === tableId) ?? tables.find(has);
            if (!table) return `route ${ROUTE_ID} already gone`;
            const routes = (table.routes as Row[]).filter((r) => r?.id !== ROUTE_ID);
            await api(`/m/${group}/routes/default`, { method: 'PATCH', json: { ...table, routes } });
            return `removed route ${ROUTE_ID}`;
          } });
        steps.push(...commitSteps(group, 'Pulse: remove the route'));
      }
      if (g.pack) steps.push({ id: 'pack', title: 'Remove the pack', detail: `group ${group}: delete pack ${PULSE_PACK}`, volatile: true, run: async () => { await removeObject('pack', PULSE_PACK, group); return `removed ${PULSE_PACK}`; } });
      if (g.dest && g.destination) {
        const dest = g.destination;
        steps.push({ id: 'dest', title: 'Remove the destination', detail: `group ${group}: delete the Lake destination ${dest}`, volatile: true,
          run: async () => { await removeObject('output', dest, group); return `removed ${dest}`; } });
      }
      const c2 = commitSteps(group, 'Pulse: remove the pack and destination');
      steps.push({ ...c2[0], id: 'commit2' }, { ...c2[1], id: 'deploy2' });
      steps.push({ id: 'kv', title: 'Clear the group record', detail: `clear the app records of group ${group}`,
        run: async () => {
          const keys = [`deployments/${group}`, `keys/${group}`, `keychanges/${group}`, `keycounts/${group}`, `known/sources/${group}`,
            ...(await kvKeys(`known/senders/${group}/`))];
          for (const k of keys) await kvDelete(k);
          return `cleared ${keys.length} keys`;
        } });
      // commit/deploy keep their own ids inside the lane; commit2/deploy2 carry the second commit.
      plan.push(...chain(group, steps));
    }
  }
  return plan;
}

/** The DELETE path for one object, or a throw when the object is not one Pulse may remove. Makes no request. */
function removePath(kind: RemoveKind, id: string, group?: string): string {
  if (typeof id !== 'string' || !id) refuse(`no ${String(kind)} id`);
  switch (kind) {
    case 'saved':
      return isPulseSaved(id) ? `${SEARCH}/search/saved/${id}` : refuse(`saved search ${id} is not one Pulse writes`);
    case 'notification':
      return isPulseNotification(id) ? `${SEARCH}/notifications/${id}` : refuse(`notification ${id} is not one Pulse writes`);
    case 'lookup':
      return isPulseLookup(id) ? `${SEARCH}/system/lookups/${id}` : refuse(`lookup ${id} is not one Pulse writes`);
    case 'pack':
      if (id !== PULSE_PACK) refuse(`pack ${id} is not ${PULSE_PACK}`);
      return `/m/${needGroup(kind, group)}/packs/${PULSE_PACK}`;
    case 'output':
      if (!STREAM_ID.test(id)) refuse(`destination id ${id} is not a Stream id`);
      return `/m/${needGroup(kind, group)}/system/outputs/${id}`;
    default:
      return refuse(`unknown kind ${JSON.stringify(kind)}`);
  }
}

/** Deletes one Pulse object. Throws before any request when the object is not Pulse's (see above). A 404 counts as
 *  done (T0-1: the object is already gone, e.g. a notification deleted with its search). */
export async function removeObject(kind: RemoveKind, id: string, group?: string): Promise<void> {
  const path = removePath(kind, id, group);
  try {
    await api(path, { method: 'DELETE' });
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return;
    throw e;
  }
}
