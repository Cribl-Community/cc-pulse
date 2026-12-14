// Search run doctor (spec 078 D8–D9): pure functions that explain one Search run. No network, no writes.
import { cadenceOf, type SearchLoad } from './cadence';
import type { SourceCensus } from './census';

export type RunEvidence = {
  job: Record<string, unknown>;
  metrics?: Record<string, unknown>;
  errorState?: string[];
  logs: { file: string; lines: Record<string, unknown>[]; truncated: boolean }[];
  forbidden?: string[];
};
export type Finding = {
  id: string;
  title: string;
  cause: string;
  evidence: { line: string; time?: string }[];
  fix?: { label: string; to: string };
  confidence: 'confirmed' | 'likely';
  follows?: string;
};

export const RUN_LOG_MAX = 2 * 1024 * 1024;
export const RUN_LOGS_TOTAL_MAX = 8 * 1024 * 1024;
export const AI_THREAD_MAX = 60 * 1024;

type Ctx = { load: SearchLoad; census?: SourceCensus[] };
type Line = { line: string; time?: string; ms?: number; level: string; stage: 'state' | 'log' };

const EVIDENCE_MAX = 5;

function toMs(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v) {
    const n = Date.parse(v);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function lineText(l: Record<string, unknown>): string {
  const m = l.message ?? l.msg ?? l.error;
  return typeof m === 'string' ? m : m == null ? JSON.stringify(l) : String(m);
}

function lineLevel(l: Record<string, unknown>): string {
  const v = l.level ?? l.severity;
  if (typeof v === 'number') return v >= 50 ? 'error' : v >= 40 ? 'warn' : 'info';
  const s = String(v ?? '').toLowerCase();
  return s === 'warning' ? 'warn' : s;
}

function collect(run: RunEvidence): Line[] {
  const out: Line[] = [];
  for (const m of run.errorState ?? []) out.push({ line: String(m), level: 'error', stage: 'state' });
  for (const f of run.logs ?? []) {
    for (const l of f.lines ?? []) {
      const raw = toMs(l.time ?? l._time ?? l.ts ?? l.timestamp);
      const ms = raw !== undefined && raw < 1e11 && typeof (l.time ?? l._time ?? l.ts ?? l.timestamp) === 'number' ? raw * 1000 : raw;
      out.push({ line: lineText(l), level: lineLevel(l), ms, time: ms !== undefined ? new Date(ms).toISOString() : undefined, stage: 'log' });
    }
  }
  return out;
}

const isWarnOrError = (l: Line) => l.level === 'warn' || l.level === 'error' || l.stage === 'state';

function quote(lines: Line[], re: RegExp, onlyWarn = false): { line: string; time?: string }[] {
  const seen = new Set<string>();
  const out: { line: string; time?: string }[] = [];
  for (const l of lines) {
    if (onlyWarn && !isWarnOrError(l)) continue;
    if (!re.test(l.line) || seen.has(l.line)) continue;
    seen.add(l.line);
    out.push(l.time ? { line: l.line, time: l.time } : { line: l.line });
    if (out.length >= EVIDENCE_MAX) break;
  }
  return out;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

function rowsIn(run: RunEvidence, lines: Line[]): number | undefined {
  const tm = (run.metrics?.totalMetrics ?? {}) as Record<string, unknown>;
  const fromMetrics = num(tm.eventsIn);
  if (fromMetrics) return fromMetrics;
  for (const l of lines) {
    const m = /([\d][\d,_]{3,})\s+(?:heartbeat\s+)?(?:rows|events)/i.exec(l.line);
    if (m) return Number(m[1].replace(/[,_]/g, ''));
  }
  return undefined;
}

function millions(n: number): string {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n.toLocaleString('en-US');
}

const SETUP = '/settings/setup';

export function diagnoseRun(run: RunEvidence, ctx: Ctx): Finding[] {
  const lines = collect(run);
  const job = run.job ?? {};
  const status = String(job.status ?? '');
  const out: Finding[] = [];
  const suspect = (ctx.census ?? []).some((s) => s.suspect);
  const sizeFix = suspect
    ? { label: 'Open Sender names', to: '/sender-names' }
    : { label: 'Choose a lighter load', to: SETUP };
  const loadFix = { label: 'Choose a lighter load', to: SETUP };
  const deployFix = { label: 'Deploy Search from Setup', to: SETUP };
  const add = (f: Finding) => out.push(f);

  const oomEv = quote(lines, /Last few GCs|allocation failure|heap out of memory|Mark-Compact/i);
  const hasOom = oomEv.length > 0;
  if (hasOom) {
    const n = rowsIn(run, lines);
    add({
      id: 'oom',
      title: n ? `Search ran out of memory after ${millions(n)} heartbeat rows` : 'Search ran out of memory',
      cause: 'The search held more rows in memory than the coordinator allows. This is usually a very large or fast-changing sender count.',
      evidence: oomEv, fix: sizeFix, confidence: 'confirmed',
    });
  }
  const capEv = quote(lines, /exceeded the maximum,? configured capacity|func:eventstats.*capacity/i);
  if (capEv.length) {
    add({
      id: 'rows-cap',
      title: 'More than 50,000 sender rows reached one step',
      cause: 'A step that keeps every row (eventstats) hit its 50,000 row cap, so the sender count is too high for this load.',
      evidence: capEv, fix: sizeFix, confidence: 'confirmed', ...(hasOom ? { follows: 'oom' } : {}),
    });
  }
  const ntfEv = quote(lines, /Signal event received in notify pipeline function/i);
  if (ntfEv.length) {
    add({ id: 'notify-preview', title: 'A notification ran on a counting search (SEARCH-10203)',
      cause: 'A notification was attached to a search that cannot handle previews, so the run failed.',
      evidence: ntfEv, fix: deployFix, confidence: 'confirmed' });
  }
  const exEv = quote(lines, /no pending executors|executor(s)? time(d)? ?out|timed out waiting for executor/i);
  if (exEv.length) {
    add({ id: 'executors', title: 'Search ran out of compute for this run',
      cause: 'No executor became available in time.', evidence: exEv, fix: loadFix, confidence: 'likely' });
  }
  const sortEv = quote(lines, /applying implicit topN to sort/i);
  if (sortEv.length) {
    add({ id: 'sort-cap', title: 'An old search keeps only 10,000 rows',
      cause: 'The deployed search text sorts without a limit, so Search keeps only the top 10,000 rows.',
      evidence: sortEv, fix: deployFix, confidence: 'confirmed' });
  }
  const csvEv = quote(lines, /CRIBL-47810|lookup\s+pulse_\w+(?![\w.])(?!\.csv)/i, true);
  if (csvEv.length) {
    add({ id: 'lookup-csv', title: 'Old search text: a lookup without .csv',
      cause: 'The deployed search uses the older lookup name (fixed in 0.2.31).', evidence: csvEv, fix: deployFix, confidence: 'likely' });
  }
  const dsEv = quote(lines, /datasets addressed in this query are disallowed by permissions/i);
  if (dsEv.length) {
    add({ id: 'dataset-denied', title: 'The dataset is not granted to Pulse',
      cause: 'Search refused the dataset in the query because of permissions.', evidence: dsEv,
      fix: { label: 'Read the permissions note', to: '/docs' }, confidence: 'confirmed' });
  }
  const exportEv = quote(lines, /Not allowed to export data to lake dataset/i);
  if (exportEv.length) {
    add({ id: 'export-denied', title: 'The rollup export grant is missing',
      cause: 'Search was not allowed to write to the lake dataset.', evidence: exportEv,
      fix: { label: 'Read the permissions note', to: '/docs' }, confidence: 'confirmed' });
  }
  const longEv = quote(lines, /auto-?cancel|maxDurationSecs|exceeded.*(max(imum)?|allowed).*(duration|running time)/i, true);
  if (longEv.length || (status === 'canceled' && !job.user)) {
    add({ id: 'too-long', title: 'The run ran out of time',
      cause: 'Search cancelled the run because it took longer than allowed.',
      evidence: longEv.length ? longEv : [{ line: 'status: canceled' }], fix: loadFix, confidence: longEv.length ? 'confirmed' : 'likely' });
  }
  const start = toMs(job.timeStarted);
  const end = toMs(job.timeCompleted);
  if (status === 'completed' && start !== undefined && end !== undefined) {
    const dur = end - start;
    const interval = cadenceOf(ctx.load).everyS * 1000;
    if (dur > interval / 2) {
      add({ id: 'slow', title: `Run took ${Math.round((dur / interval) * 100)}% of the ${Math.round(interval / 60000)} min interval`,
        cause: 'The run is close to overlapping the next one.',
        evidence: [{ line: `duration ${Math.round(dur / 1000)} s of ${Math.round(interval / 1000)} s` }], fix: loadFix, confidence: 'confirmed' });
    }
  }

  if (!out.length && status === 'failed') {
    const errs = lines.filter((l) => l.stage === 'state');
    const pool = errs.length ? errs : lines.filter((l) => l.level === 'error');
    add({ id: 'unknown', title: 'Not recognised',
      cause: 'This failure does not match a known signature. The first error lines are quoted below.',
      evidence: pool.slice(0, 3).map((l) => (l.time ? { line: l.line, time: l.time } : { line: l.line })), confidence: 'likely' });
  }
  return out;
}

export function runTimeline(run: RunEvidence): { at: number; what: string }[] {
  const job = run.job ?? {};
  const out: { at: number; what: string }[] = [];
  const push = (v: unknown, what: string) => {
    const at = toMs(v);
    if (at !== undefined) out.push({ at, what });
  };
  const end = toMs(job.timeCompleted);
  push(job.timeCreated, 'Scheduled');
  push(job.timeStarted, 'Started');
  const trace = (run.metrics?.trace ?? {}) as { children?: { executors?: { endTime?: number } } };
  push(trace.children?.executors?.endTime ?? job.timeCompleted, 'Query done');
  const first = collect(run).filter((l) => l.level === 'warn' || l.level === 'error').find((l) => l.ms !== undefined);
  if (first) out.push({ at: first.ms as number, what: `First ${first.level}: ${first.line.slice(0, 120)}` });
  else if (run.errorState?.length && end !== undefined) out.push({ at: end, what: `First error: ${run.errorState[0].slice(0, 120)}` });
  push(job.timeCompleted, String(job.status ?? '') === 'failed' ? 'Failed' : 'Ended');
  return out.map((e, i) => ({ e, i })).sort((a, b) => a.e.at - b.e.at || a.i - b.i).map((x) => x.e);
}

/* ── Evidence collection (spec 078 D8): GET only ── */
export type RunGet = (path: string, as?: 'json' | 'text' | 'buffer') => Promise<unknown>;

const SEARCH = '/m/default_search/search/jobs';

const defaultGet: RunGet = async (path, as = 'json') => {
  const w = globalThis as unknown as { CRIBL_API_URL?: string };
  const res = await fetch((w.CRIBL_API_URL ?? '/api/v1') + path, { method: 'GET' });
  if (!res.ok) throw Object.assign(new Error(`${res.status} ${path}`), { status: res.status });
  if (as === 'buffer') return res.arrayBuffer();
  const text = await res.text();
  if (as === 'text') return text;
  try { return JSON.parse(text); } catch { return text; }
};

const enc = new TextEncoder();
const dec = new TextDecoder();

function parseNdjson(text: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const raw of text.split('\n')) {
    const s = raw.trim();
    if (!s) continue;
    try {
      const v = JSON.parse(s);
      out.push(v && typeof v === 'object' ? (v as Record<string, unknown>) : { message: s });
    } catch { out.push({ message: s }); }
  }
  return out;
}

/** Keeps the last `max` bytes of `text` (cut from the start). */
function tail(text: string, max: number): { text: string; truncated: boolean } {
  const bytes = enc.encode(text);
  if (bytes.length <= max) return { text, truncated: false };
  let cut = dec.decode(bytes.slice(bytes.length - max));
  const nl = cut.indexOf('\n');
  if (nl >= 0 && nl < cut.length - 1) cut = cut.slice(nl + 1); // drop the partial first line
  return { text: cut, truncated: true };
}

const isForbidden = (e: unknown) => (e as { status?: number } | null)?.status === 403;

/** Reads one run, all GET. `opts.logs: false` skips the log listing and the log files (the gap banner's light read). */
export async function readRun(id: string, get: RunGet = defaultGet, opts: { logs?: boolean } = {}): Promise<RunEvidence> {
  const base = `${SEARCH}/${encodeURIComponent(id)}`;
  const forbidden: string[] = [];
  const tryGet = async (path: string, as: 'json' | 'text' | 'buffer' = 'json'): Promise<unknown> => {
    try { return await get(path, as); } catch (e) {
      if (isForbidden(e)) { forbidden.push(path.split('?')[0]); return undefined; }
      throw e;
    }
  };
  const unwrap = (r: unknown): Record<string, unknown> => {
    const items = (r as { items?: unknown[] } | undefined)?.items;
    const v = Array.isArray(items) ? items[0] : r;
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  };

  const job = unwrap(await tryGet(base));
  const metricsRaw = await tryGet(`${base}/metrics`);
  const metrics = metricsRaw === undefined ? undefined : unwrap(metricsRaw);

  const listing = opts.logs === false ? [] : await tryGet(`${base}/logs`);
  const rawItems = Array.isArray(listing) ? listing : ((listing as { items?: unknown[] } | undefined)?.items ?? []);
  const names = rawItems
    .map((i) => {
      if (typeof i === 'string') return i;
      const o = (i ?? {}) as Record<string, unknown>;
      return String(o.file ?? o.name ?? o.id ?? '');
    })
    .filter(Boolean);
  const stage = names.filter((n) => /^search\.root-.*\.log$/.test(n)).sort();
  const order = [...names.filter((n) => n === 'search.log'), ...stage];

  const logs: RunEvidence['logs'] = [];
  let total = 0;
  for (const file of order) {
    const room = RUN_LOGS_TOTAL_MAX - total;
    if (room <= 0) break;
    const body = await tryGet(`${base}/logs/${encodeURIComponent(file)}`, 'text');
    if (body === undefined) continue;
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    const cut = tail(text, Math.min(RUN_LOG_MAX, room));
    total += enc.encode(cut.text).length;
    logs.push({ file, lines: parseNdjson(cut.text), truncated: cut.truncated });
  }

  const out: RunEvidence = { job, metrics, logs };
  if (String(job.status ?? '') === 'failed') {
    const buf = await tryGet(`${base}/diag?includeResults=false`, 'buffer');
    if (buf instanceof ArrayBuffer) {
      try { out.errorState = await errorStateFromDiag(buf); } catch { out.errorState = []; }
    } else if (ArrayBuffer.isView(buf)) {
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
      try { out.errorState = await errorStateFromDiag(ab); } catch { out.errorState = []; }
    }
  }
  if (forbidden.length) out.forbidden = forbidden;
  return out;
}

/** The 076 gap banner's title (spec 078 AC5): the first finding of a failed run, read light and kept for the session.
 *  The light read is the job, its metrics and /diag (error-state.json), never the logs, so a page view or a remount
 *  does not pull megabytes of log files through the app proxy just to word one sentence. A failed run does not change,
 *  so one read per id and load is enough; a read that throws is dropped from the cache so a later view can retry. */
const gapFindings = new Map<string, Promise<Pick<Finding, 'id' | 'title'> | undefined>>();
export function gapFinding(id: string, load: SearchLoad, get: RunGet = defaultGet): Promise<Pick<Finding, 'id' | 'title'> | undefined> {
  const key = `${load} ${id}`;
  const hit = gapFindings.get(key);
  if (hit) return hit;
  const p = readRun(id, get, { logs: false }).then((run) => {
    const f = diagnoseRun(run, { load })[0];
    return f ? { id: f.id, title: f.title } : undefined;
  });
  gapFindings.set(key, p);
  p.catch(() => { if (gapFindings.get(key) === p) gapFindings.delete(key); });
  return p;
}

/** Gunzips a diag .tgz, walks the tar headers and returns the messages of error-state.json ([] when absent). */
export async function errorStateFromDiag(tgz: ArrayBuffer): Promise<string[]> {
  const stream = new Blob([tgz]).stream().pipeThrough(new DecompressionStream('gzip'));
  const data = new Uint8Array(await new Response(stream).arrayBuffer());
  const str = (a: number, n: number) => {
    const s = dec.decode(data.subarray(a, a + n));
    const z = s.indexOf('\0');
    return z >= 0 ? s.slice(0, z) : s;
  };
  let pos = 0;
  while (pos + 512 <= data.length) {
    if (data[pos] === 0) break;
    const name = str(pos, 100);
    const size = parseInt(str(pos + 124, 12).trim() || '0', 8) || 0;
    const type = str(pos + 156, 1);
    const start = pos + 512;
    if ((type === '0' || type === '') && /(^|\/)error-state\.json$/.test(name)) {
      const json = JSON.parse(dec.decode(data.subarray(start, start + size))) as unknown;
      const list: unknown[] = Array.isArray(json) ? json : ((json as { errors?: unknown[] }).errors ?? []);
      return list
        .map((e) => (typeof e === 'string' ? e : String((e as { message?: unknown } | null)?.message ?? '')))
        .filter(Boolean);
    }
    pos = start + Math.ceil(size / 512) * 512;
  }
  return [];
}

/* ── D10: redaction, the digest and the Ask AI thread ── */

export const DIGEST_MAX = 30 * 1024;
export const DIGEST_LOG_LINES = 200;

const DROP_KEYS = /^(user|username|displayusername|hostname|host|authorization|proxy-authorization|cookie|set-cookie|x-api-key|token|access_token|password|secret|clientsecret|email)$/i;
const ID_KEYS = /^(org|orgid|organization|organizationid|workspace|workspaceid|tenant|tenantid)$/i;
const PATH_KEYS = /^(lookup|lookups|lookuppath|datasetpath|path|file|filepath)$/i;
/** Containers of dataset/lookup paths (e.g. ScalerClient `task.pathsByDatasetId`: bucket names carry the org id). */
const PATH_TREE_KEYS = /^(paths|pathsbydatasetid|datasetpaths|lookuppaths)$/i;

const MASK = '[redacted]';

const maskLeaves = (v: unknown): unknown =>
  typeof v === 'string' ? MASK
  : Array.isArray(v) ? v.map(maskLeaves)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, maskLeaves(x)]))
  : v;

const bytes = (s: string): number => new TextEncoder().encode(s).length;

function scrubString(s: string, secrets: string[]): string {
  let out = s;
  for (const v of secrets) out = out.split(v).join(MASK);
  return out
    .replace(/auth0\|[\w.-]*/gi, MASK)
    .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, `$1 ${MASK}`)
    .replace(/\b(authorization|cookie|x-api-key)\s*[:=]\s*[^\s,;"']+/gi, `$1: ${MASK}`)
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, MASK)
    .replace(/\bip-\d+-\d+-\d+-\d+\b/g, MASK)
    .replace(/\b(lookups|datasets)\/[\w.$-]+/g, `$1/${MASK}`);
}

function gatherSecrets(v: unknown, out: Set<string>): void {
  if (Array.isArray(v)) return v.forEach((x) => gatherSecrets(x, out));
  if (!v || typeof v !== 'object') return;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if ((DROP_KEYS.test(k) || ID_KEYS.test(k)) && typeof x === 'string' && x.length >= 3) out.add(x);
    else gatherSecrets(x, out);
  }
}

function redactValue(v: unknown, secrets: string[], key = ''): unknown {
  if (typeof v === 'string') {
    if (key === 'query') return scrubString(v, secrets.filter((s) => !v.includes(`"${s}"`)));
    return scrubString(v, secrets);
  }
  if (Array.isArray(v)) return v.map((x) => redactValue(x, secrets, key));
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (DROP_KEYS.test(k)) continue;
      if (ID_KEYS.test(k) || PATH_KEYS.test(k)) {
        if (typeof x === 'string') { out[k] = MASK; continue; }
      }
      if (PATH_TREE_KEYS.test(k)) { out[k] = maskLeaves(x); continue; }
      out[k] = redactValue(x, secrets, k);
    }
    return out;
  }
  return v;
}

/** A copy of the run with identity, hostnames, org/workspace ids, auth0| strings, lookup/dataset paths and auth headers removed. */
export function redactRun(run: RunEvidence): RunEvidence {
  const found = new Set<string>();
  gatherSecrets(run, found);
  const secrets = [...found].sort((a, b) => b.length - a.length);
  return redactValue(run, secrets) as RunEvidence;
}

function sumCpu(m: Record<string, unknown> | undefined): number | undefined {
  const c = (m?.cpuMetrics ?? {}) as Record<string, unknown>;
  return num(c.totalCPUSeconds) ?? num(c.billableCPUSeconds);
}

function digestText(run: RunEvidence, findings: Finding[], ctx: Ctx, nLogs: number, queryMax: number): string {
  const job = run.job ?? {};
  const tm = (run.metrics?.totalMetrics ?? {}) as Record<string, unknown>;
  const started = num(job.timeStarted), done = num(job.timeCompleted);
  const stages = Array.isArray(job.stages) ? job.stages.length : undefined;
  const query = typeof job.query === 'string' ? job.query : '';
  const out: string[] = [];
  out.push(`# Search run ${String(job.id ?? '')}`, `Status: ${String(job.status ?? 'unknown')}`);
  out.push('', '## Query', query.length > queryMax ? query.slice(0, queryMax) + '\n[query cut]' : query);
  out.push('', '## Metrics');
  out.push(`- events in: ${num(tm.eventsIn) ?? 'n/a'}`, `- bytes in: ${num(tm.bytesIn) ?? 'n/a'}`);
  out.push(`- CPU-s: ${sumCpu(run.metrics) ?? 'n/a'}`);
  out.push(`- duration s: ${started !== undefined && done !== undefined ? Math.round((done - started) / 1000) : 'n/a'}`);
  out.push(`- stages: ${stages ?? 'n/a'}`);
  out.push('', '## Findings');
  if (!findings.length) out.push('(none)');
  for (const f of findings) {
    out.push(`- [${f.id}] ${f.title} (${f.confidence}${f.follows ? `, follows ${f.follows}` : ''}): ${f.cause}`);
    for (const e of f.evidence.slice(0, EVIDENCE_MAX)) out.push(`    > ${e.line.slice(0, 300)}`);
  }
  out.push('', '## Error state');
  if (!run.errorState?.length) out.push('(none)');
  for (const m of (run.errorState ?? []).slice(0, 20)) out.push(`- ${String(m).slice(0, 500)}`);
  out.push('', '## Load and census', `Load: ${ctx.load}`);
  const census = ctx.census ?? [];
  if (!census.length) out.push('Census: not available');
  else {
    const total = census.reduce((n, c) => n + c.senders, 0);
    out.push(`Census: ${total} senders in ${census.length} sources, ${census.filter((c) => c.suspect).length} suspect`);
    for (const c of census.slice(0, 10)) out.push(`- ${c.worker_group}/${c.input}: ${c.senders} senders${c.suspect ? ' (suspect)' : ''}`);
  }
  const logs = collect({ ...run, errorState: [] }).filter(isWarnOrError);
  out.push('', `## Warn/error log lines (${Math.min(nLogs, logs.length)} of ${logs.length})`);
  for (const l of logs.slice(0, nLogs)) out.push(`${l.time ? l.time + ' ' : ''}${l.level}: ${l.line.slice(0, 400)}`);
  return out.join('\n');
}

/** The first message of the Ask AI thread: redacted, ≤ 30 KB (log lines are trimmed first). */
export function runDigest(run: RunEvidence, findings: Finding[], ctx: Ctx): string {
  const r = redactRun(run);
  let n = DIGEST_LOG_LINES;
  let queryMax = Infinity;
  let text = digestText(r, findings, ctx, n, queryMax);
  while (bytes(text) > DIGEST_MAX && n > 0) {
    n = n > 20 ? Math.floor(n / 2) : 0;
    text = digestText(r, findings, ctx, n, queryMax);
  }
  if (bytes(text) > DIGEST_MAX) {
    queryMax = 8000;
    text = digestText(r, findings, ctx, 0, queryMax);
  }
  while (bytes(text) > DIGEST_MAX && queryMax > 100) {
    queryMax = Math.floor(queryMax / 2);
    text = digestText(r, findings, ctx, 0, queryMax);
  }
  return text;
}

export type AiMessage = { role: 'user' | 'assistant'; content: string };

/** The whole thread sent each turn: digest first, then the turns, the oldest Q/A pairs dropped past AI_THREAD_MAX. */
export function aiThread(digest: string, turns: AiMessage[]): AiMessage[] {
  const first: AiMessage = { role: 'user', content: digest };
  let rest = turns.slice();
  const size = (t: AiMessage[]) => bytes(digest) + t.reduce((n, m) => n + bytes(m.content), 0);
  while (rest.length && size(rest) > AI_THREAD_MAX) {
    rest = rest[0].role === 'user' && rest[1]?.role === 'assistant' ? rest.slice(2) : rest.slice(1);
  }
  return [first, ...rest];
}

export const AI_SYSTEM_PROMPT = [
  'You explain why one Cribl Search run of the Pulse app failed or ran slowly. Answer in plain text only.',
  'You cannot change anything in the org: never claim to have done something, and do not output actions.',
  'The first message is a redacted digest of the run: the query, metrics, findings, error state, warn/error log lines, the load and a census summary.',
  'Explain from what you are given instead of guessing. If the digest does not show the cause, say so.',
  'Known signatures (the catalog the analyzer matches, in order):',
  '- oom: "Last few GCs", "allocation failure", "heap out of memory". Search ran out of memory after N rows. Fix: Sender names when the census has a suspect source, otherwise a lighter load.',
  '- rows-cap: func:eventstats "exceeded the maximum, configured capacity". More than 50,000 sender rows reached one step. Fix as oom.',
  '- notify-preview: "Signal event received in notify pipeline function". A notification on a counting search (SEARCH-10203). Fix: deploy Search from Setup.',
  '- executors: "no pending executors", executor timeout. Search ran out of compute for this run. Fix: a lighter load.',
  '- sort-cap: "applying implicit topN to sort". An old search keeps only 10,000 rows. Fix: deploy Search from Setup.',
  '- lookup-csv: CRIBL-47810, a lookup pulse_* without .csv. Old search text (0.2.31 fix). Fix: deploy Search from Setup.',
  '- dataset-denied: "datasets addressed in this query are disallowed by permissions". The dataset is not granted to Pulse.',
  '- export-denied: "Not allowed to export data to lake dataset". The rollup export grant is missing.',
  '- too-long: auto-cancel, maxDurationSecs, canceled with no user. Ran out of time. Fix: a lighter load.',
  '- slow: completed, duration over 50% of the load interval. Close to overlapping the next run. Fix: a lighter load.',
].join('\n');
