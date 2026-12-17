/* Spec 082 D9: the one novelty pass for the whole app. It runs in the shell, whatever the route, so the Overview
 * (Section and "New N" Tag) and the Sender names nav count read the same items: one detection, no extra KV reads. */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useNovelty } from './hooks/useNovelty';
import type { NewItem } from './lib/novelty';
import { usePulse } from './state';

export type Novelty = ReturnType<typeof useNovelty>;

const NONE: Novelty = { items: [], acknowledge: async () => {}, undo: async () => {}, canUndo: false };
/** Exported for tests, which hand the shell a fixed set of items. */
export const NoveltyCtx = createContext<Novelty>(NONE);

/** Counts for the title Tag (every new item) and the nav (new sources only). */
export function newCount(items: readonly NewItem[]): { all: number; sources: number } {
  return { all: items.length, sources: items.filter((i) => i.kind === 'source').length };
}

export function NoveltyProvider({ children }: { children: ReactNode }) {
  const { fleet, demo } = usePulse();
  // The demo has no KV store behind it, so it watches no groups; the hook gets its in-memory known sets from demo.ts instead.
  const groups = useMemo(() => (demo ? [] : [...new Set(fleet.map((e) => e.group))].sort()), [demo, fleet]);
  const novelty = useNovelty(fleet, groups, demo);
  return <NoveltyCtx.Provider value={novelty}>{children}</NoveltyCtx.Provider>;
}

export const useNoveltyCtx = () => useContext(NoveltyCtx);
