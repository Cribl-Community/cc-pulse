// Spec 078 D8/D11: the pure helpers behind the run Drawer on Settings → Health. GET only.
import type { Finding } from './runDoctor';

/** The URL parameter that opens a run's Drawer: /settings/health?job=<id>. */
export const RUN_JOB_PARAM = 'job';
export const SEARCH_JOBS = '/m/default_search/search/jobs';
/** The steps in Cribl Search that produce the same support bundle by hand (D11). */
export const SEARCH_DIAG_STEPS = 'Diagnostics → Exclude Results';

export const runJobPath = (id: string) => `${SEARCH_JOBS}/${encodeURIComponent(id)}`;
/** D11: the support bundle, without the result rows. */
export const supportDiagPath = (id: string) => `${runJobPath(id)}/diag?includeResults=false`;
/** D11: `<job id>.tar.gz`. */
export const supportFileName = (id: string) => `${id}.tar.gz`;
/** The job in Cribl Search (opened with target="_top", outside the app frame). */
export const searchJobHref = (id: string) => `/search/jobs/${encodeURIComponent(id)}`;

/** Spec 061 style: one note per 403 path, naming it. */
export const forbiddenNotes = (paths: string[] | undefined): string[] =>
  [...new Set(paths ?? [])].map((p) => `403 Forbidden: GET ${p} is not granted to the app, so this part of the run could not be read.`);

export const isNotRecognised = (f: Finding) => /not recognised/i.test(f.title);

/** "Follows from: <earlier finding's title>" for a finding explained by an earlier one. */
export function followsLabel(f: Finding, all: Finding[]): string | undefined {
  if (!f.follows) return undefined;
  const from = all.find((x) => x.id === f.follows);
  return `Follows from: ${from?.title ?? f.follows}`;
}

/** The query text of a job record ('' when absent). */
export function jobQuery(job: Record<string, unknown>): string {
  const q = job.query ?? (job.queryParams as { query?: unknown } | undefined)?.query;
  return typeof q === 'string' ? q : '';
}

/** The ?job= value to open (null when absent or blank). */
export const jobFromParams = (p: URLSearchParams): string | null => (p.get(RUN_JOB_PARAM)?.trim() || null);

/** Returns a copy of `p` with ?job=<id> set, or removed when id is null. */
export function withJob(p: URLSearchParams, id: string | null): URLSearchParams {
  const n = new URLSearchParams(p);
  if (id) n.set(RUN_JOB_PARAM, id); else n.delete(RUN_JOB_PARAM);
  return n;
}

type Fetch = (url: string, init: { method: 'GET' }) => Promise<{ ok: boolean; status: number; blob: () => Promise<Blob> }>;
type Doc = { createElement: (tag: 'a') => { href: string; download: string; rel?: string; click: () => void; remove?: () => void }; body: { appendChild: (n: never) => unknown } };
type Urls = { createObjectURL: (b: Blob) => string; revokeObjectURL: (u: string) => void };

/** Saves a Blob through <a download="name">. */
export function saveBlob(blob: Blob, name: string, doc: Doc, urls: Urls): void {
  const href = urls.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = href;
  a.download = name;
  a.rel = 'noopener';
  doc.body.appendChild(a as never);
  a.click();
  a.remove?.();
  setTimeout(() => urls.revokeObjectURL(href), 1000);
}

/** D11: GETs the diag bundle and saves it as <id>.tar.gz. Throws with .status on an HTTP error. */
export async function downloadSupport(id: string, base: string, fetchFn: Fetch, doc: Doc, urls: Urls): Promise<string> {
  const path = supportDiagPath(id);
  const res = await fetchFn(base + path, { method: 'GET' });
  if (!res.ok) throw Object.assign(new Error(res.status === 403 ? forbiddenNotes([path.split('?')[0]])[0] : `${res.status} GET ${path}`), { status: res.status });
  const name = supportFileName(id);
  saveBlob(await res.blob(), name, doc, urls);
  return name;
}
