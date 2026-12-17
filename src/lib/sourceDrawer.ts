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
