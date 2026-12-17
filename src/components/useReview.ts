// Spec 043 §4: the Review changes Drawer's state on Setup. Opened by Review changes (REVIEW_EVENT), by the upgrade
// banner of another page (router state REVIEW_STATE) and by the confirmation's Review every change. On open it reads
// the pack edits of the groups that have the pack (GET only, not in demo). Keep mine lives in this page state only.
import { useEffect, useMemo, useState } from 'react';
import { APP_VERSION } from '../lib/appVersion';
import { normalizeLoad } from '../lib/cadence';
import { runSearch } from '../lib/api';
import { groupCommit, groupPackEdits, PACK_VERSION, type GroupPackEdit } from '../lib/deploy';
import { LOAD_LABEL, REVIEW_EVENT } from '../lib/deployStatus';
import { demoReviewInput, OPEN_INCIDENTS_QUERY, openCount, reviewModel, type ReviewInput, type ReviewModel } from '../lib/review';
import type { AppSettings } from '../lib/settings';
import type { DeployStatus } from './useDeployStatus';

/** React Router keeps navigate()'s state in history.state.usr: the Overview / General banner sends { openReview: true }. */
const routedOpen = (): boolean => {
  if (typeof window === 'undefined') return false;
  const st = window.history?.state as { usr?: { openReview?: unknown } } | null | undefined;
  return st?.usr?.openReview === true;
};

/** The ReviewInput the live page has: the hook's reads, the groups' pack versions and the pack edits read on open. */
export function liveReviewInput(status: DeployStatus | null, settings: AppSettings, groups: { id: string; pack?: string | null }[] | null,
  edits: GroupPackEdit[]): ReviewInput {
  return {
    pending: status?.review.pending ?? null, drift: status?.review.drift ?? null, from: status?.review.from ?? null, to: APP_VERSION,
    loadLabel: LOAD_LABEL[normalizeLoad(settings.searchLoad)], packTo: PACK_VERSION,
    packs: (groups ?? []).map((g) => ({ group: g.id, pack: g.pack ?? null })), edits,
  };
}

/**
 * What the confirmation reads when it opens (§4/§6, read-only): each group's commit before this deploy, and on a switch
 * to Once a day the open incidents of the latest ledger runs. A failed read leaves the commit unknown / the count 0.
 */
export async function readConfirm(groups: string[], wantOpen: boolean): Promise<{ commits: { group: string; commit: string | null }[]; open: number }> {
  const [commits, open] = await Promise.all([
    Promise.all(groups.map(async (group) => ({ group, commit: (await groupCommit(group)) ?? null }))),
    wantOpen ? runSearch(OPEN_INCIDENTS_QUERY, '-24h', 'now', 60_000, 1).then(openCount, () => 0) : Promise.resolve(0),
  ]);
  return { commits, open };
}

type ConfirmRead = { commits: { group: string; commit: string | null }[]; open: number };
/** readConfirm each time the confirmation opens (`open` turns true); null until it answers or while closed. */
export function useConfirmReads(open: boolean, groups: string[], wantOpen: boolean): ConfirmRead | null {
  const [read, setRead] = useState<ConfirmRead | null>(null);
  const key = groups.join('|');
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void readConfirm(key ? key.split('|') : [], wantOpen).then((r) => { if (alive) setRead(r); }, () => undefined);
    return () => { alive = false; };
  }, [open, key, wantOpen]);
  return open ? read : null;
}

export function useReview({ demo, status, settings, groups }: {
  demo: boolean; status: DeployStatus | null; settings: AppSettings; groups: { id: string; pack?: string | null }[] | null;
}): { open: boolean; show: () => void; hide: () => void; keep: ReadonlySet<string>; setKeep: (id: string, on: boolean) => void; model: ReviewModel } {
  const [open, setOpen] = useState(routedOpen);
  const [keep, setKeepSet] = useState<ReadonlySet<string>>(() => new Set());
  const [edits, setEdits] = useState<GroupPackEdit[] | null>(null);

  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(REVIEW_EVENT, on);
    return () => window.removeEventListener(REVIEW_EVENT, on);
  }, []);

  // The groups' pack edits, read once when the groups are known (GET only): the Setup rows say "edited on the group"
  // and the Drawer lists them. Demo reads nothing.
  const withPack = (groups ?? []).filter((g) => !!g.pack).map((g) => g.id).join('|');
  useEffect(() => {
    if (demo || edits !== null || groups === null) return;
    let alive = true;
    const ids = withPack ? withPack.split('|') : [];
    // A group whose exports can't be read lists no edits here; its deploy keeps the pack (groupPackEdits throws).
    void Promise.all(ids.map((id) => groupPackEdits(id).catch(() => [] as GroupPackEdit[]))).then((r) => { if (alive) setEdits(r.flat()); }, () => { if (alive) setEdits([]); });
    return () => { alive = false; };
  }, [demo, edits, groups, withPack]);

  const model = useMemo(() => reviewModel(demo ? demoReviewInput(APP_VERSION, PACK_VERSION) : liveReviewInput(status, settings, groups, edits ?? [])),
    [demo, status, settings, groups, edits]);

  const setKeep = (id: string, on: boolean) => setKeepSet((cur) => {
    const next = new Set(cur);
    if (on) next.add(id); else next.delete(id);
    return next;
  });
  return { open, show: () => setOpen(true), hide: () => setOpen(false), keep, setKeep, model };
}
