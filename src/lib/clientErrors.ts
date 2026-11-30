// Spec 061 D3 (client/errors.json): the last client errors, kept in memory only — never in browser storage.
// Fed by the error boundary, window.onerror, unhandled rejections and failed api() calls. No imports, no React.

export type ClientErrorKind = 'boundary' | 'onerror' | 'unhandledrejection' | 'api';
export type ClientError = {
  at: string; kind: ClientErrorKind; message: string;
  /** Failed api() calls: the method, the path without its query string, and the HTTP status. */
  method?: string; path?: string; status?: number;
  /** The first lines of the stack (error boundary, onerror), or the component stack. */
  stack?: string;
};

export const CLIENT_ERRORS_MAX = 50;
const ring: ClientError[] = [];
const clip = (s: unknown, n: number) => String(s ?? '').slice(0, n);
const stackOf = (e: unknown) => (e instanceof Error && e.stack ? e.stack.split('\n').slice(0, 6).join('\n') : undefined);

/** Adds one error; the oldest drops out past CLIENT_ERRORS_MAX. Never throws. */
export function recordClientError(e: Omit<ClientError, 'at'> & { at?: string }): void {
  try {
    const row: ClientError = { at: e.at ?? new Date().toISOString(), kind: e.kind, message: clip(e.message, 500) };
    if (e.method) row.method = e.method;
    if (e.path) row.path = e.path.split('?')[0];
    if (typeof e.status === 'number') row.status = e.status;
    if (e.stack) row.stack = clip(e.stack, 1500);
    ring.push(row);
    if (ring.length > CLIENT_ERRORS_MAX) ring.splice(0, ring.length - CLIENT_ERRORS_MAX);
  } catch { /* never let error capture break the app */ }
}

/** A failed api() call (method, path, status, message). */
export const recordApiError = (method: string, path: string, status: number, message: string) =>
  recordClientError({ kind: 'api', method, path, status, message });

/** A caught error (error boundary, onerror, rejection). */
export const recordThrown = (kind: Exclude<ClientErrorKind, 'api'>, err: unknown, extraStack?: string) =>
  recordClientError({ kind, message: err instanceof Error ? `${err.name}: ${err.message}` : clip(err, 500), stack: extraStack ?? stackOf(err) });

/** A copy of the buffer, oldest first. */
export const clientErrors = (): ClientError[] => ring.map((r) => ({ ...r }));

/** Test hook: empties the buffer. */
export const clearClientErrors = () => { ring.length = 0; };

let installed = false;
/** Listens to window `error` and `unhandledrejection` once. Returns a teardown. */
export function installClientErrorCapture(w: Pick<Window, 'addEventListener' | 'removeEventListener'> = window): () => void {
  if (installed) return () => {};
  installed = true;
  const onError = (ev: Event) => {
    const e = ev as ErrorEvent;
    recordThrown('onerror', e.error ?? e.message ?? 'Script error', e.error ? undefined : `${e.filename ?? ''}:${e.lineno ?? ''}:${e.colno ?? ''}`);
  };
  const onRejection = (ev: Event) => recordThrown('unhandledrejection', (ev as PromiseRejectionEvent).reason);
  w.addEventListener('error', onError);
  w.addEventListener('unhandledrejection', onRejection);
  return () => { w.removeEventListener('error', onError); w.removeEventListener('unhandledrejection', onRejection); installed = false; };
}
