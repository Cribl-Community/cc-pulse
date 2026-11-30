import { useEffect } from 'react';

/** Spec 065: while a deploy runs from this page, the browser asks before the tab is closed or reloaded (the steps run
 *  here: leaving stops the run where it is). A sandboxed iframe may not show the prompt; the run view says it anyway. */
export function LeaveGuard({ active }: { active: boolean }) {
  useEffect(() => {
    if (!active) return undefined;
    const onLeave = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [active]);
  return null;
}
