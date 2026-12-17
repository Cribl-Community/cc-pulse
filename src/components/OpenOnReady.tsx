import { useEffect, useRef } from 'react';

/** Calls `open(id)` once when `id` is set and `ready` is true. Renders nothing. */
export function OpenOnReady({ id, ready, open }: { id: string | null; ready: boolean; open: (id: string) => void }) {
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!id || !ready || done.current === id) return;
    done.current = id;
    open(id);
  });
  return null;
}
