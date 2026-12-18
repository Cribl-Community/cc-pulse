/** Live capture: POST a level-1 filter to `/m/<group>/system/capture` and read NDJSON from the response body. */

export type CapturePoint = { pack?: string; level?: 0 | 1 | 2 | 3 };

export type CaptureOpts = {
  durationS?: number;
  maxEvents?: number;
  signal?: AbortSignal;
  point?: CapturePoint;
  before?: boolean;
};

export function captureBody(input: string, opts?: CaptureOpts) {
  const duration = opts?.durationS ?? 10;
  const maxEvents = opts?.maxEvents ?? 100;
  const pack = opts?.point?.pack;
  if (pack && !opts?.before) {
    const level = (opts?.point?.level ?? 1) as 0 | 1 | 2 | 3;
    /* From level 2 on, the capture also sees what the Pulse pack itself sends (its probe rows keep `__inputId`). */
    const notPulse = level >= 2 ? " && !String(_metric).startsWith('pulse.')" : '';
    return {
      filter: `__inputId === ${JSON.stringify(input)} && __srcPack === ${JSON.stringify(pack)}${notPulse}`,
      level,
      duration,
      maxEvents,
    };
  }
  return {
    filter: `__inputId === ${JSON.stringify(input)}`,
    level: 1 as 0 | 1 | 2 | 3,
    duration,
    maxEvents,
  };
}

export type CaptureErrorKind = 'node-refused' | 'forbidden' | 'error';

export function captureErrorKind(status: number, text: string): CaptureErrorKind {
  if (status === 403) {
    return text.includes('prevent remote data capture') ? 'node-refused' : 'forbidden';
  }
  return 'error';
}

export class CaptureError extends Error {
  status: number;
  kind: CaptureErrorKind;

  constructor(status: number, kind: CaptureErrorKind, message?: string) {
    super(message ?? `Capture failed (${status})`);
    this.name = 'CaptureError';
    this.status = status;
    this.kind = kind;
  }
}

export async function captureEvents(
  group: string,
  input: string,
  opts?: CaptureOpts,
  onEvent?: (count: number) => void,
): Promise<Record<string, unknown>[]> {
  const body = captureBody(input, opts);
  const url = `${window.CRIBL_API_URL}/m/${encodeURIComponent(group)}/system/capture`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: opts?.signal,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new CaptureError(res.status, captureErrorKind(res.status, text), text || res.statusText);
  }

  const reader = res.body?.getReader();
  if (!reader) return [];

  const decoder = new TextDecoder('utf-8');
  const events: Record<string, unknown>[] = [];
  let lineBuf = '';

  try {
    while (events.length < body.maxEvents) {
      if (opts?.signal?.aborted) {
        await reader.cancel();
        throw opts.signal.reason ?? new DOMException('Aborted', 'AbortError');
      }
      const { done, value } = await reader.read();
      if (done) break;
      lineBuf += decoder.decode(value, { stream: true });

      let nl: number;
      while ((nl = lineBuf.indexOf('\n')) !== -1) {
        const line = lineBuf.slice(0, nl);
        lineBuf = lineBuf.slice(nl + 1);
        const trimmed = line.trim();
        if (!trimmed) continue;
        let ev: Record<string, unknown>;
        try {
          ev = JSON.parse(trimmed) as Record<string, unknown>;
        } catch {
          continue;
        }
        events.push(ev);
        onEvent?.(events.length);
        if (events.length >= body.maxEvents) {
          await reader.cancel();
          return events;
        }
      }
    }
  } finally {
    decoder.decode();
  }

  return events;
}