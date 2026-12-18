/** Spec 080 D10: what the source Drawer says about a pack that changes events before Pulse sees them. */
import { captureEvents, type CaptureOpts } from './capture';
import { capturePointOf } from './packSources';
import { samplesFromCapture, type Sample } from './identity';

export function beforePackText(pack: string, rule: string, routeId?: string): string {
  return `Pack ${pack} changes these events before Pulse sees them: ${rule} is in the source's events but not in what the pack sends on (route ${routeId ?? 'unknown'}). The keys below are measured after the pack.`;
}

/**
 * The captures the Drawer takes. A global source gets one (today's body). A pack source gets the preview capture
 * after the pack, and a second one before it, for the explanation only.
 */
export function drawerCaptureOpts(input: string): { preview: CaptureOpts; before?: CaptureOpts } {
  const point = capturePointOf(input);
  if (!point.pack) return { preview: {} };
  return { preview: { point }, before: { point, before: true } };
}

/** `before` is only ever read by captureMismatch: it is never ranked, recommended or applied. */
export async function drawerCaptures(group: string, input: string, grab = captureEvents): Promise<{ preview: Sample[]; before?: Sample[] }> {
  const o = drawerCaptureOpts(input);
  const preview = samplesFromCapture(await grab(group, input, o.preview));
  if (!o.before) return { preview };
  let before: Sample[] | undefined;
  try { before = samplesFromCapture(await grab(group, input, o.before)); } catch { before = undefined; }
  return { preview, before };
}

type Grab = (group: string, input: string, o?: CaptureOpts) => Promise<Record<string, unknown>[]>;

/** One source's events: `preview` is the capture at Pulse's position (080 D13), or for a pack source with an empty
 *  capture the probe samples (080 D14, `origin: 'probe'`). `before` is the drawer's before-pack capture. */
export type SourceCapture = { preview: Sample[]; before?: Sample[]; origin: 'capture' | 'probe' };

/**
 * Spec 088 D2: the drawer's captures, with the probe samples as the fallback of a pack source whose after-pack capture
 * is empty. `probe` reads `probeSamplesQuery`; it is never called for a global source.
 */
export async function sourceCaptures(group: string, input: string, grab?: Grab, probe?: () => Promise<Sample[]>): Promise<SourceCapture> {
  const caps = await drawerCaptures(group, input, grab);
  if (caps.preview.length || !capturePointOf(input).pack || !probe) return { ...caps, origin: 'capture' };
  let rows: Sample[] = [];
  try { rows = await probe(); } catch { rows = []; }
  return rows.length ? { ...caps, preview: rows, origin: 'probe' } : { ...caps, origin: 'capture' };
}

/** Spec 088 D2: a capture younger than this is shared, so the Sample events panel and a drawer opened right after it
 *  take one capture, not two. Older, and the next caller captures again (the drawer captured on every open before). */
export const CAPTURE_FRESH_MS = 60_000;

/** One capture per source, shared by the Sender keys step's Sample events panel and the Details drawer. */
const captures = new Map<string, { p: Promise<SourceCapture>; at: number }>();

/**
 * The shared capture of the source `key` (its sourceId). A caller gets the capture another caller took less than
 * CAPTURE_FRESH_MS ago; otherwise, or with `again` (Capture again), `load` runs and replaces it. A failed capture and an
 * empty one (no events) are not kept, so a quiet source is captured again on the next open.
 */
export function sharedCapture(key: string, load: () => Promise<SourceCapture>, again = false, now: () => number = Date.now): Promise<SourceCapture> {
  const had = again ? undefined : captures.get(key);
  if (had && now() - had.at < CAPTURE_FRESH_MS) return had.p;
  const p = load();
  const entry = { p, at: now() };
  captures.set(key, entry);
  const forget = () => { if (captures.get(key) === entry) captures.delete(key); };
  p.then((c) => { if (!c.preview.length) forget(); }, forget);
  return p;
}

/** Tests only: forget every shared capture. */
export function clearSharedCaptures(): void { captures.clear(); }

/**
 * The shared capture of one source, as the step and the drawer take it: demo mode reads the canned captures, live mode
 * asks the worker group, and a pack source with an empty capture falls back to the last 24 h of probe samples.
 */
export function captureOfSource(s: { worker_group: string; input: string }, ctx: { demo: boolean; dataset: string }, again = false): Promise<SourceCapture> {
  return sharedCapture(`${s.worker_group}/${s.input}`, async () => {
    const grab: Grab | undefined = ctx.demo ? async (_g, input, o) => (await import('./demo')).demoCapture(input, o) : undefined;
    const probe = ctx.demo ? undefined : async (): Promise<Sample[]> => {
      const [{ runSearch }, { probeSamplesQuery, sampleFromProbeRow }] = await Promise.all([import('./api'), import('./keyProbe')]);
      const endS = Math.floor(Date.now() / 1000);
      const rows = await runSearch(probeSamplesQuery(ctx.dataset, s.input, endS - 86400, endS), '-24h', 'now', 120_000, 25);
      return rows.map(sampleFromProbeRow);
    };
    return sourceCaptures(s.worker_group, s.input, grab, probe);
  }, again);
}
