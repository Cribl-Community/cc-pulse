// Spec 043 D3 / §7: the backup step, 5 rotating slots in app KV (never deleted), and restorePlan.
import { api, items, kvGet, kvPut } from './api';
import { normalizeLoad } from './cadence';
import { APP_VERSION } from './appVersion';
import { apiBase } from './host';
import { commitSteps, PACK_ID, PACK_VERSION, upgradePackOnGroup, writeNotification, type Step } from './deploy';
import type { NotificationBody } from './routes';

const SEARCH = '/m/default_search';
const LOOKUPS = `${SEARCH}/system/lookups`;
export const SLOTS = 5;
export const LOOKUP_IDS = ['pulse_overrides.csv', 'pulse_assets.csv', 'pulse_names.csv', 'pulse_maintenance.csv'];

export type BackupCounts = { saved: number; notifications: number; lookups: number };
export type BackupIndexEntry = { slot: number; at: string; n?: number; app: string; load: string; counts: BackupCounts;
  pack?: { group: string; version: string } };
export type BackupLookup = { id: string; csv: string };
/** `pack.crbl` is the base64 of the group's `merge` export (spec 043 §9). */
export type BackupPack = { group: string; version: string; crbl: string };
export type BackupSlot = { at: string; app: string; load: string; reason: string; saved: Record<string, unknown>[];
  notifications: Record<string, unknown>[]; lookups: BackupLookup[]; pack?: BackupPack };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** "7 saved searches · 12 notifications · 3 lookups" (+ the pack a slot holds). */
export function holdsText(e: Pick<BackupIndexEntry, 'counts' | 'pack'>): string {
  const c = e.counts;
  const parts = [plural(c.saved, 'saved search', 'saved searches'), plural(c.notifications, 'notification', 'notifications'), plural(c.lookups, 'lookup', 'lookups')];
  if (e.pack) parts.push(`pack ${e.pack.version} of ${e.pack.group}`);
  return (e.pack && !c.saved && !c.notifications && !c.lookups ? parts.slice(3) : parts).join(' · ');
}
/** "Nov 24, 10:42" */
export const whenText = (at: string): string => {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? at : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
};
/** The sentence the Restore confirmation shows: every kind of object it writes back, and the date. */
export function restoreQuestion(e: BackupIndexEntry): string {
  const c = e.counts;
  const bits = [plural(c.saved, 'saved search', 'saved searches'), plural(c.notifications, 'notification', 'notifications'), plural(c.lookups, 'lookup', 'lookups')];
  const list = bits.length > 1 ? `${bits.slice(0, -1).join(', ')} and ${bits[bits.length - 1]}` : bits[0];
  if (e.pack && !c.saved && !c.notifications && !c.lookups)
    return `Restore pack ${PACK_ID} ${e.pack.version} on ${e.pack.group} from ${whenText(e.at)}? This re-imports the pack, overwriting the pack on that group now.`;
  return `Restore ${list}${e.pack ? ` and pack ${e.pack.version} on ${e.pack.group}` : ''} from ${whenText(e.at)}? This overwrites what is in Cribl Search now${e.pack ? ' and the pack on that group' : ''}.`;
}

const isPulse = (x: { id?: unknown }) => typeof x.id === 'string' && x.id.startsWith('pulse_');
const slotKey = (i: number) => `backups/slot-${i}`;

export const loadBackupIndex = async (): Promise<BackupIndexEntry[]> => {
  const v = await kvGet<BackupIndexEntry[]>('backups/index', []);
  return Array.isArray(v) ? v.filter((e) => e && Number.isInteger(e.slot) && e.slot >= 0 && e.slot < SLOTS) : [];
};

/** The first free slot, otherwise the one with the oldest `at`. `keep` (the slot being restored) is never chosen. */
export function chooseSlot(index: { slot: number; at: string; n?: number }[], keep?: number): number {
  for (let i = 0; i < SLOTS; i++) if (i !== keep && !index.some((e) => e.slot === i)) return i;
  // `at` is rounded to the minute, so `n` (a running count) orders backups made within the same minute.
  return [...index].filter((e) => e.slot !== keep)
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : (a.n ?? 0) - (b.n ?? 0) || a.slot - b.slot))[0].slot;
}

/** `keep`: a slot the backup must not overwrite; `before`: runs first (restorePlan reads its slot there). */
export type BackupOptions = { keep?: number; before?: () => Promise<unknown> };

/** What exists now of what a plan writes: Pulse's saved searches, notifications and lookups. */
export function backupStep(load?: unknown, reason = 'before a Search deploy', o: BackupOptions = {}): Step {
  const ld = normalizeLoad(load);
  return {
    id: 'backup', title: 'Back up Search', gate: true, // spec 062: holds the Search record too (no backup, no write)
    detail: `saves the Pulse saved searches, notifications and lookups that exist now to app KV backups/ (5 rotating slots, the oldest is overwritten${o.keep !== undefined ? `, never slot-${o.keep}` : ''}; nothing is deleted)`,
    run: async () => {
      await o.before?.();
      const saved = items<Record<string, unknown>>(await api(`${SEARCH}/search/saved`)).filter(isPulse);
      const notifications = items<Record<string, unknown>>(await api(`${SEARCH}/notifications`)).filter(isPulse);
      const have = new Set(items<{ id: string }>(await api(LOOKUPS)).map((l) => l.id));
      const lookups: BackupLookup[] = [];
      for (const id of LOOKUP_IDS.filter((x) => have.has(x))) {
        const csv = await api<unknown>(`${LOOKUPS}/${id}/content?raw=1`);
        lookups.push({ id, csv: typeof csv === 'string' ? csv : JSON.stringify(csv) });
      }
      const { slot, counts } = await saveSlot({ saved, notifications, lookups }, ld, reason, o.keep);
      return `saved ${counts.saved} saved searches, ${counts.notifications} notifications and ${counts.lookups} lookups in slot-${slot}`;
    },
  };
}

/** Writes the oldest (or first free) slot, then the index. A PUT over the old slot: nothing is deleted. */
async function saveSlot(data: Pick<BackupSlot, 'saved' | 'notifications' | 'lookups'> & { pack?: BackupPack }, load: string, reason: string, keep?: number) {
  const index = await loadBackupIndex();
  const slot = chooseSlot(index, keep);
  // Minute precision, like the deployments/search record: the same plan twice sends the same calls.
  const at = new Date().toISOString().slice(0, 16) + ':00Z';
  const n = Math.max(0, ...index.map((e) => e.n ?? 0)) + 1;
  const counts = { saved: data.saved.length, notifications: data.notifications.length, lookups: data.lookups.length };
  const body: BackupSlot = { at, app: APP_VERSION, load, reason, ...data };
  await kvPut(slotKey(slot), body);
  const entry: BackupIndexEntry = { slot, at, n, app: APP_VERSION, load, counts, ...(data.pack ? { pack: { group: data.pack.group, version: data.pack.version } } : {}) };
  await kvPut('backups/index', [...index.filter((e) => e.slot !== slot), entry].sort((a, b) => a.slot - b.slot));
  return { slot, counts };
}

const toBase64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const fromBase64 = (t: string) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

/** Spec 043 §9: save the group's `merge` export (its edits included) in a slot, then replace the pack by the shipped one. */
export function replacePackPlan(group: string, s?: { searchLoad?: unknown }): Step[] {
  return [
    { id: 'backup_pack', title: `Back up the edited pack on ${group}`, volatile: true,
      detail: `saves the merge export of ${PACK_ID} (base64) in a backups/ slot; Restore re-imports it`,
      run: async () => {
        const installed = items<{ id: string; version?: string }>(await api(`/m/${group}/packs`)).find((p) => p.id === PACK_ID);
        const res = await fetch(`${apiBase()}/m/${group}/packs/${PACK_ID}/export?mode=merge`);
        if (!res.ok) throw new Error(`export mode=merge: HTTP ${res.status}`);
        const crbl = toBase64(new Uint8Array(await res.arrayBuffer()));
        const pack = { group, version: installed?.version ?? 'unknown', crbl };
        const { slot } = await saveSlot({ saved: [], notifications: [], lookups: [], pack }, normalizeLoad(s?.searchLoad), `before replacing the edits on ${group}`);
        return `saved pack ${pack.version} of ${group} in slot-${slot}`;
      } },
    { id: 'pack', title: `Replace the edits and upgrade ${PACK_ID} on ${group}`, volatile: true, needs: ['backup_pack'],
      detail: 'the edits on the group are lost; the shipped pack goes in and Pulse sets its variables again',
      run: () => upgradePackOnGroup(group) },
    // The PATCH only changes the group's config: commit and deploy it, as the group lane does, so the shipped pack
    // reaches the workers (and the next unrelated commit on the group does not carry it unannounced).
    ...commitSteps(group, `Pulse: replace the edits of ${PACK_ID} on ${group}, upgrade to ${PACK_VERSION}`, { needs: ['pack'] }),
  ];
}

/** Re-imports the pack a slot holds. */
async function importPack(p: BackupPack): Promise<string> {
  const { group } = p;
  const installed = items<{ id: string }>(await api(`/m/${group}/packs`)).some((x) => x.id === PACK_ID);
  const up = await api<{ source: string }>(`/m/${group}/packs?filename=cribl-pulse.crbl`, {
    method: 'PUT', body: new Blob([fromBase64(p.crbl) as BlobPart]), headers: { 'Content-Type': 'application/octet-stream' } });
  if (installed) await api(`/m/${group}/packs/${PACK_ID}`, { method: 'PATCH', json: { source: up.source } });
  else await api(`/m/${group}/packs`, { method: 'POST', json: { source: up.source, id: PACK_ID } });
  return `re-imported pack ${p.version} on ${group}`;
}

/** `backup` first when the plan has a volatile step; every other step needs it (no backup, no write). */
export function withBackup(steps: Step[], load?: unknown, reason?: string, o?: BackupOptions): Step[] {
  if (!steps.some((s) => s.volatile)) return steps;
  return [backupStep(load, reason, o), ...steps.map((s) => ({ ...s, needs: [...new Set([...(s.needs ?? []), 'backup'])] }))];
}

const writeSaved = async (body: Record<string, unknown>, known: Set<string>) => {
  const id = String(body.id);
  const exists = known.has(id);
  await api(`${SEARCH}/search/saved${exists ? `/${id}` : ''}`, { method: exists ? 'PATCH' : 'POST', json: body });
  known.add(id);
};

/** A plan that puts a slot back: a backup of the current state first, then every saved object (Search only, never Stream). */
export function restorePlan(slot: number, s?: { searchLoad?: unknown; pack?: boolean | { group: string } }): Step[] {
  let data: BackupSlot | undefined;
  const read = async () => {
    data ??= await kvGet<BackupSlot | null>(slotKey(slot), null) ?? undefined;
    if (!data) throw new Error(`backup slot-${slot} is empty`);
    return data;
  };
  const steps: Step[] = [
    { id: 'restore_lookups', title: `Restore lookups from slot-${slot}`, detail: 'the raw CSV of each lookup goes back to Cribl Search', volatile: true,
      run: async () => {
        const d = await read();
        const known = new Set(items<{ id: string }>(await api(LOOKUPS)).map((l) => l.id));
        for (const l of d.lookups) {
          const up = await api<{ filename: string }>(`${LOOKUPS}?filename=${l.id}`, { method: 'PUT', body: l.csv, headers: { 'Content-Type': 'text/csv' } });
          const has = known.has(l.id);
          await api(`${LOOKUPS}${has ? `/${l.id}` : ''}`, { method: has ? 'PATCH' : 'POST', json: { id: l.id, fileInfo: { filename: up.filename }, mode: 'memory' } });
        }
        return `restored ${d.lookups.length} lookup(s)`;
      } },
    { id: 'restore_saved', title: `Restore saved searches from slot-${slot}`, detail: 'each saved search goes back as it was (PATCH, or POST when it is gone)', volatile: true,
      needs: ['restore_lookups'],
      run: async () => {
        const d = await read();
        const known = new Set(items<{ id: string }>(await api(`${SEARCH}/search/saved`)).map((x) => x.id));
        for (const b of d.saved) await writeSaved(b, known);
        return `restored ${d.saved.length} saved search(es)`;
      } },
    { id: 'restore_notifications', title: `Restore notifications from slot-${slot}`, detail: 'each notification goes back as it was', volatile: true,
      needs: ['restore_saved'],
      run: async () => {
        const d = await read();
        const known = new Set(items<{ id: string }>(await api(`${SEARCH}/notifications`)).map((x) => x.id));
        for (const n of d.notifications) { const { status: _s, ...rest } = n; void _s; await writeNotification(rest as unknown as NotificationBody, known); }
        return `restored ${d.notifications.length} notification(s)`;
      } },
  ];
  // A slot that holds a pack (saved before "Replace edits and upgrade") puts it back too.
  // The re-import is then committed and deployed on that group, as the group lane does, so it reaches the workers.
  if (s?.pack) steps.push({ id: 'restore_pack', title: `Restore the pack from slot-${slot}`, detail: 'the saved merge export is imported again on its group', volatile: true,
    needs: ['restore_notifications'],
    run: async () => { const d = await read(); if (!d.pack) return 'no pack in this slot'; return importPack(d.pack); } },
  ...commitSteps(async () => (await read()).pack?.group, `Pulse: restore pack ${PACK_ID} from backup slot-${slot}`,
    { needs: ['restore_pack'], label: typeof s.pack === 'object' ? s.pack.group : 'of the restored pack' }));
  // The slot is read before the backup saves anything, and the backup never goes into this slot: with all 5 slots full,
  // the slot being restored may be the oldest one, and overwriting it would destroy the backup the user asked for.
  return withBackup(steps, s?.searchLoad, `before restoring slot-${slot}`, { keep: slot, before: read });
}
