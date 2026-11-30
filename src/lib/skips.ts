/* Spec 043 §6: Skip on a skippable step (Step.skippable, the rollup backfill), pending or running. `request(id)` before
   the step starts skips it when the run gets there; while it runs, plan.ts stops waiting for it and carries on with the
   next step. No imports: the runners use it without loading the plan engine. */
export type Skips = { request: (id: string) => void; requested: (id: string) => boolean; wait: (id: string) => Promise<void> };

export function makeSkips(): Skips {
  const asked = new Set<string>();
  const waiters = new Map<string, () => void>();
  const ps = new Map<string, Promise<void>>();
  return {
    request: (id) => { asked.add(id); waiters.get(id)?.(); },
    requested: (id) => asked.has(id),
    wait: (id) => {
      let p = ps.get(id);
      if (!p) { p = new Promise<void>((res) => { waiters.set(id, res); if (asked.has(id)) res(); }); ps.set(id, p); }
      return p;
    },
  };
}
