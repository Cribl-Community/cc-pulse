/* Asset identity (spec 003). The Stream pack resolves the asset with the same rules (pulse_heartbeat Code
   function) — keep the two in sync; scripts/test-identity.mjs runs both on the same fixtures.
   A key spec says where the asset name lives in an event:
     host | field:<path> | json:<path> | syslog | csv:<n> | kv:<key> | ip | source | none | regex:<pattern>
   Chain fallbacks with " | " ("kv:devname | ip"); a regex: segment must come last; "auto" expands to AUTO. */

export type Ev = Record<string, unknown>;
export const DEFAULT_WEAK = ['localhost', 'localhost.localdomain', '127.0.0.1', '::1', 'unknown', '-', 'none', 'null', 'undefined'];
export const AUTO = ['host', 'field:hostname', 'field:host.name', 'field:hostName', 'field:ComputerName', 'field:Computer',
  'field:computer_name', 'field:device_name', 'field:dvchost', 'field:devname', 'field:agent.hostname', 'syslog',
  'kv:devname', 'kv:dvchost', 'ip'];
export const SOURCE_LABEL = '(source)';

const dig = (o: unknown, p: string) => p.split('.').reduce<unknown>((a, k) => (a === undefined || a === null ? undefined : (a as Record<string, unknown>)[k]), o);
const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Spec 080 D5: the sender IP of `__srcIpPort`, trimmed first. `[v6]` or `[v6]:port` → inside the brackets; a value
 *  ending in a dotted quad (`10.0.0.1`, `::ffff:10.0.0.1`) loses an optional `:port`; anything else (a bare IPv6) stays
 *  whole. The pack's Code functions carry the same lines (pulse_heartbeat, pulse_keyprobe). */
export function ipOf(v: unknown): string {
  const t = v === undefined || v === null ? '' : String(v).trim();
  const b = t.match(/^\[([^\]]*)\](?::\d+)?$/);
  if (b) return b[1];
  const q = t.match(/^(.*\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})(?::\d+)?$/);
  return q ? q[1] : t;
}

export function chainOf(spec: string): string[] {
  const chain: string[] = [];
  for (const p of (spec || 'auto').split(' | ')) {
    if (chain.length && chain[chain.length - 1].startsWith('regex:')) chain[chain.length - 1] += ' | ' + p;
    else if (p === 'auto') chain.push(...AUTO);
    else chain.push(p.trim());
  }
  return chain;
}

/** One rule on one event. Returns '' when the rule finds nothing usable. */
export function applyRule(s: string, e: Ev, weak = DEFAULT_WEAK): string {
  const raw = typeof e._raw === 'string' ? e._raw : '';
  const good = (v: unknown) => {
    if (v === undefined || v === null || typeof v === 'object') return '';
    const t = String(v).trim();
    return t && t.length <= 253 && !weak.includes(t.toLowerCase()) ? t : '';
  };
  if (s === 'host') return good(e.host);
  if (s === 'ip') return good(e.__srcIpPort ? ipOf(e.__srcIpPort) : e.src_ip);
  if (s === 'source') return good(e.source);
  if (s === 'syslog') {
    if (raw.charAt(0) !== '<' && !/^[A-Z][a-z]{2} /.test(raw)) return '';
    const m = raw.match(/^<\d{1,3}>1 \S+ (\S+) /) || raw.match(/^(?:<\d{1,3}>)?[A-Z][a-z]{2} +\d{1,2} \d\d:\d\d:\d\d (\S+) /);
    return m ? good(m[1] === '-' ? '' : m[1]) : '';
  }
  if (s.startsWith('field:')) return good(dig(e, s.slice(6)));
  if (s.startsWith('json:')) { try { return raw.charAt(0) === '{' ? good(dig(JSON.parse(raw), s.slice(5))) : ''; } catch { return ''; } }
  if (s.startsWith('csv:')) return good(raw.split(',')[Number(s.slice(4))]);
  if (s.startsWith('kv:')) {
    const m = raw.match(new RegExp('(?:^|[\\s,;|])' + reEsc(s.slice(3)) + '=(?:"([^"]*)"|([^\\s,;|]+))'));
    return m ? good(m[1] !== undefined ? m[1] : m[2]) : '';
  }
  if (s.startsWith('regex:')) { try { const m = raw.match(new RegExp(s.slice(6))); return m && m[1] !== undefined ? good(m[1]) : ''; } catch { return ''; } }
  return '';
}

export function resolve(e: Ev, spec = 'auto', weak = DEFAULT_WEAK): { asset: string; src: string } {
  for (const s of chainOf(spec)) {
    if (s === 'none') break;
    const a = applyRule(s, e, weak);
    if (a) return { asset: a, src: s };
  }
  return { asset: SOURCE_LABEL, src: 'none' };
}

/* ---------- labels ---------- */
export function describeRule(s: string): string {
  if (s === 'host') return 'host field';
  if (s === 'ip') return 'sender IP';
  if (s === 'source') return 'source path';
  if (s === 'syslog') return 'syslog header';
  if (s === 'none') return 'whole source';
  if (s === 'auto') return 'automatic';
  if (s.startsWith('field:')) return `field ${s.slice(6)}`;
  if (s.startsWith('json:')) return `JSON ${s.slice(5)} in the raw event`;
  if (s.startsWith('csv:')) return `CSV column ${Number(s.slice(4)) + 1}`;
  if (s.startsWith('kv:')) return `${s.slice(3)}= in the raw event`;
  if (s.startsWith('regex:')) return 'regular expression';
  return s;
}
export const describeSpec = (spec: string) => (spec || 'auto').split(' | ').map(describeRule).join(', then ');

export const KEY_RULE_EXAMPLE = 'For example json:observer.hostname, field:hostname or kv:devname | ip. Chain fallbacks with " | ".';
export const JSON_VS_FIELD = '`json:` reads the raw event when it is a JSON object. When Cribl has already parsed the JSON into fields, use `field:` with the same path.';
export function keyRuleHelp(spec: string): string {
  const t = (spec || '').trim();
  if (t === '' || t === 'auto') return KEY_RULE_EXAMPLE;
  return `${describeSpec(spec)}. Chain fallbacks with " | ".`;
}

export type JsonFieldHint = { segment: string; replacement?: string; text: string };
export function jsonFieldHint(spec: string, samples: { raw: string; fields: Record<string, unknown>; src_ip?: string }[]): JsonFieldHint | undefined {
  const evs = samples.map((s) => ({ ...s.fields, _raw: s.raw, src_ip: s.src_ip }) as Ev);
  if (!evs.length) return undefined;
  const segment = spec.split(' | ').find((p) => p.startsWith('json:') && !evs.some((e) => applyRule(p, e)));
  if (!segment) return undefined;
  const replacement = 'field:' + segment.slice(5);
  if (evs.some((e) => applyRule(replacement, e))) {
    return { segment, replacement, text: `This source has already parsed the JSON. Use ${replacement}.` };
  }
  if (!samples.some((s) => typeof s.raw === 'string' && s.raw.charAt(0) === '{')) {
    return { segment, text: 'The raw events are not JSON.' };
  }
  return undefined;
}
export function applyJsonFieldHint(spec: string, hint: JsonFieldHint): string {
  if (!hint.replacement) return spec;
  const parts = spec.split(' | ');
  const i = parts.indexOf(hint.segment);
  if (i < 0) return spec;
  parts[i] = hint.replacement;
  return parts.join(' | ');
}

/* ---------- identity health of a source (what the heartbeat already tells us) ---------- */
export type IdHealth = 'strong' | 'fallback' | 'weak' | 'source';
export const ID_LABEL: Record<IdHealth, string> = { strong: 'Identified', fallback: 'By sender IP', weak: 'Unreliable', source: 'One per source' };
const looksWrong = (a: string) => /\s|@/.test(a) || a.length > 80;

const octetOk = (s: string) => /^\d{1,3}$/.test(s) && Number(s) >= 0 && Number(s) <= 255;
const hexGroup = /^[0-9a-fA-F]{1,4}$/;

/** Spec 072 D1: IPv4 dotted quad (optional `:port`), or IPv6 (optional `[…]:port`).
 *  Uncompressed IPv6 is exactly 8 hex groups. `::` stands in for at least one group, so at most 7
 *  explicit groups, including none (`::`). An embedded IPv4 tail counts as two groups: exactly 6
 *  hex groups, or `::` with at most 5. A 6-group MAC (`00:50:56:ab:cd:ef`) is not IPv6.
 *  Digit-led hostnames are not IP-shaped. */
export function isIpShaped(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  const t = v.trim();
  if (!t) return false;
  const v6body = (body: string) => {
    if (!/^[0-9a-fA-F:.]+$/.test(body)) return false;
    let addr = body;
    let embedded = false;
    const v4m = addr.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (v4m) {
      const quad = v4m[1];
      const head = addr.slice(0, -quad.length);
      // The tail is embedded only when a colon introduces it. Strip the dotted quad alone so
      // `::` immediately before it stays `::` (`2001:db8::10.0.0.1`). A single separator colon
      // is not compression; drop that one so the hex groups parse without an empty slot.
      if (!head.endsWith(':')) return false;
      if (!quad.split('.').every(octetOk)) return false;
      embedded = true;
      addr = head.endsWith('::') ? head : head.slice(0, -1);
    }
    if (!addr.includes(':')) return false;
    const sides = addr.split('::');
    if (sides.length > 2) return false;
    const hexes = (side: string): string[] | null => {
      if (side === '') return [];
      const gs = side.split(':');
      // An empty slot here is a leftover colon (`:::`, `1:::`). Do not filter it out.
      if (gs.some((g) => !hexGroup.test(g))) return null;
      return gs;
    };
    const limit = embedded ? 6 : 8;
    if (sides.length === 1) {
      const gs = hexes(addr);
      return !!gs && gs.length === limit;
    }
    const left = hexes(sides[0]);
    const right = hexes(sides[1]);
    if (!left || !right) return false;
    // `::` replaces at least one group. Zero explicit groups is `::` or `::a.b.c.d`.
    return left.length + right.length < limit;
  };
  const bracket = t.match(/^\[([^\]]+)\]:(\d+)$/);
  if (bracket) return /^\d+$/.test(bracket[2]) && v6body(bracket[1]);
  const v4p = t.match(/^(\d{1,3}(?:\.\d{1,3}){3}):(\d+)$/);
  if (v4p) return /^\d+$/.test(v4p[2]) && v4p[1].split('.').every(octetOk);
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(t)) return t.split('.').length === 4 && t.split('.').every(octetOk);
  if (t.includes(':')) return v6body(t);
  return false;
}

const HOST_IP_WHY = 'Cribl put the sending IP in `host` (raw TCP and UDP sources do this). Relays, NAT and load balancers can hide or merge senders. Check this source to see if the events name them.';

export function sourceIdentity(assets: { asset: string; key_src?: string }[]): { health: IdHealth; why: string } {
  const n = assets.length, srcs = new Set(assets.map((a) => a.key_src || '?'));
  if (!n) return { health: 'source', why: 'No sender seen yet.' };
  if (assets.every((a) => a.asset === SOURCE_LABEL || a.key_src === 'none')) return { health: 'source', why: 'No rule found a sender name, so the Cribl source is watched as one entity.' };
  const bad = assets.filter((a) => DEFAULT_WEAK.includes(a.asset.toLowerCase()) || looksWrong(a.asset));
  if (bad.length) return { health: 'weak', why: `${bad.length === n ? 'Every' : bad.length} sender name${bad.length > 1 && bad.length !== n ? 's' : ''} look${bad.length > 1 || bad.length === n ? '' : 's'} like a placeholder or free text (“${bad[0].asset.slice(0, 40)}”). Pick a key that names the sender.` };
  if (assets.every((a) => a.key_src === 'host') && assets.every((a) => isIpShaped(a.asset))) return { health: 'fallback', why: HOST_IP_WHY };
  if (srcs.size === 1 && srcs.has('ip')) return { health: 'fallback', why: 'Senders are identified by sender IP only. Relays, NAT and load balancers can hide or merge senders.' };
  if (n === 1 && !srcs.has('host')) return { health: 'weak', why: 'A single sender on this source — check that it really is the sender and not a relay.' };
  const ipHostN = assets.filter((a) => a.key_src === 'host' && isIpShaped(a.asset)).length;
  const base = `Senders come from ${[...srcs].map(describeRule).join(' and ')}.`;
  if (ipHostN === 1) return { health: 'strong', why: `${base} 1 name is an IP address.` };
  if (ipHostN > 1) return { health: 'strong', why: `${base} ${ipHostN} names are IP addresses.` };
  return { health: 'strong', why: base };
}

/* ---------- Key Advisor: rank candidate specs on real samples ---------- */
export type Sample = { raw: string; fields: Record<string, unknown>; src_ip?: string };
export type Candidate = { spec: string; label: string; coverage: number; distinct: number; examples: string[]; score: number; note: string };

const CAPTURE_FIELD_DROP = new Set(['_raw', '_time', 'cribl_breaker', 'cribl_pipe']);

/** Turn streamed capture events into Key Advisor samples (spec 071). */
export function samplesFromCapture(events: Record<string, unknown>[]): Sample[] {
  return events.map((event) => {
    const raw = typeof event._raw === 'string' ? event._raw : '';
    const src_ip =
      event.__srcIpPort === undefined || event.__srcIpPort === null
        ? ''
        : ipOf(event.__srcIpPort);
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(event)) {
      if (k.startsWith('__') || CAPTURE_FIELD_DROP.has(k)) continue;
      if (typeof v === 'string' || typeof v === 'number') fields[k] = v;
      else if (v !== null && typeof v === 'object') fields[k] = JSON.stringify(v);
      else fields[k] = v;
    }
    return { raw, fields, src_ip };
  });
}

const HOSTY = /(host|computer|device|dvc|devname|node|server|serial|sensor|agent|machine|beat|instance)/i;
const valueOk = (v: string) => !!v && v.length <= 80 && !/\s/.test(v) && !/^\d{1,4}$/.test(v) && !/^\d{4}[-/]\d\d[-/]\d\d/.test(v) && !/^\d+(\.\d+)?$/.test(v) || /^\d{8,}$/.test(v);

function discoverSpecs(samples: Sample[]): Set<string> {
  const specs = new Set<string>(['host', 'syslog', 'ip', ...AUTO]);
  for (const s of samples) {
    for (const [k, v] of Object.entries(s.fields)) if (typeof v === 'string' || typeof v === 'number') specs.add(`field:${k}`);
    for (const m of s.raw.matchAll(/(?:^|[\s,;|])([A-Za-z_][\w.]{1,40})=/g)) if (HOSTY.test(m[1])) specs.add(`kv:${m[1]}`);
    if (s.raw.charAt(0) === '{') {
      try {
        const obj = JSON.parse(s.raw);
        for (const k of Object.keys(obj)) if (HOSTY.test(k)) specs.add(`json:${k}`);
        // Nested paths a.b, at most 40 considered per sample.
        let seen = 0;
        for (const [k, v] of Object.entries(obj)) {
          if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
          for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) {
            if (seen++ >= 40) break;
            if ((typeof v2 === 'string' || typeof v2 === 'number') && HOSTY.test(k2)) specs.add(`json:${k}.${k2}`);
          }
          if (seen >= 40) break;
        }
      } catch { /* not JSON */ }
    }
    const cols = s.raw.split(',');
    if (cols.length >= 6) cols.slice(0, 90).forEach((_, i) => specs.add(`csv:${i}`));
  }
  return specs;
}

function buildCandidate(spec: string, evs: Ev[]): Candidate | null {
  const n = evs.length;
  const vals = evs.map((e) => applyRule(spec, e)).filter(Boolean);
  if (!vals.length) return null;
  const coverage = vals.length / n, distinct = new Set(vals).size, okShare = vals.filter(valueOk).length / vals.length;
  const name = spec.split(':').slice(1).join(':');
  const named = HOSTY.test(name) || spec === 'syslog' || spec === 'host';
  const hostShape = vals.filter((v) => /^[A-Za-z][\w.-]*\d[\w.-]*$/.test(v) || /^\d{8,}$/.test(v)).length / vals.length;
  let score = coverage * 50 + okShare * 20 + (named ? 15 : 0) + hostShape * 12;
  if (distinct === vals.length && n > 6) score -= 30;
  // A single IP is not a sender name, including when n <= 6. Without that, it
  // scores the same as a digit-less device name (hostShape requires a digit)
  // and the stable sort keeps host, so a short relay is classified OK.
  if (distinct === 1 && (n > 6 || vals.every((v) => isIpShaped(v)))) score -= named ? 6 : 28;
  if (vals.some((v) => DEFAULT_WEAK.includes(v.toLowerCase()))) score -= 40;
  if (spec === 'ip') score -= 6;
  const note = distinct === vals.length && n > 6 ? 'different on every event — probably an id, not a sender'
    : distinct === 1 ? 'one value in every sample' : `${distinct} senders in ${n} samples`;
  return { spec, label: describeRule(spec), coverage, distinct, examples: [...new Set(vals)].slice(0, 4), score, note };
}

export function candidates(samples: Sample[]): Candidate[] {
  if (!samples.length) return [];
  const evs: Ev[] = samples.map((s) => ({ ...s.fields, _raw: s.raw, src_ip: s.src_ip }));
  const out: Candidate[] = [];
  for (const spec of discoverSpecs(samples)) {
    const c = buildCandidate(spec, evs);
    if (c) out.push(c);
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 8);
}

/* Pack 1.4.1 resolver (spec 072 D5), kept local so AUTO and applyRule stay on the 1.3 chain.
   host-name, then the AUTO rules between host and ip except the final kv:dvchost, then kv:dvchost, host, ip.
   host-name is applyRule('host') and refuses an IP-shaped value. */
const D5_CHAIN: readonly string[] = (() => {
  const middle = AUTO.slice(AUTO.indexOf('host') + 1, AUTO.indexOf('ip'));
  const at = middle.lastIndexOf('kv:dvchost');
  const body = at < 0 ? middle : [...middle.slice(0, at), ...middle.slice(at + 1)];
  return ['host-name', ...body, 'kv:dvchost', 'host', 'ip'];
})();

function assetD5(e: Ev): string {
  for (const rule of D5_CHAIN) {
    if (rule === 'host-name') {
      const host = applyRule('host', e);
      if (host && !isIpShaped(host)) return host;
      continue;
    }
    const a = applyRule(rule, e);
    if (a) return a;
  }
  return SOURCE_LABEL;
}

/** Distinct current assets for which at least one sample's D5 name differs. Every sample is compared. */
function renamedByD5(spec: string, evs: Ev[]): number {
  if (spec !== 'auto') return 0;
  const changed = new Set<string>();
  for (const e of evs) {
    const cur = resolve(e, spec).asset;
    if (cur !== assetD5(e)) changed.add(cur);
  }
  return changed.size;
}

const parsePackTriplet = (pack: string): [number, number, number] | null => {
  const m = pack.trim().match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};

/** true when pack is unknown/unparsable or ≥ 1.4.0 (numeric X.Y.Z, so 1.10.0 counts as newer than 1.4.0). */
const packUsesLiveCapture = (pack?: string): boolean => {
  if (typeof pack !== 'string') return true;
  const v = parsePackTriplet(pack);
  if (!v) return true;
  const [maj, min, pat] = v;
  if (maj > 1) return true;
  if (maj < 1) return false;
  if (min > 4) return true;
  if (min < 4) return false;
  return pat >= 0;
};

/** Empty Advisor copy (spec 072 D4): pack from deployments/<group>.pack when set. */
export function noSamplesText({ input, durationS, pack }: { input: string; durationS: number; pack?: string }): string {
  if (packUsesLiveCapture(pack)) {
    return `No events from ${input} in ${durationS} s. Try Capture 25 s, or check that the source is receiving data.`;
  }
  const ver = typeof pack === 'string' ? pack : '';
  return `No events captured, and no samples in the dataset yet. Pack ${ver} writes about 3 samples per source every 15 minutes after a deploy.`;
}

/** A Check open is final only when the scan captured at least one event. `[]` (No events) is not. */
export function scanSamplesFinal(samples: readonly unknown[] | null | undefined): boolean {
  return Array.isArray(samples) && samples.length > 0;
}

/** Pack ≤ 1.3 copy claims the dataset has no samples. Show that sentence only once both queries were empty. */
export function showNoSamplesCopy(copy: string, bothEmpty: boolean): boolean {
  if (copy.includes('no samples in the dataset') && !bothEmpty) return false;
  return true;
}

/** Check cell and scan summary: how many current names pack 1.4.1 would change (spec 072 D5). */
export function namesWouldChange(n: number): string {
  return `${n} ${n === 1 ? 'name' : 'names'} would change`;
}

export type KeyVerdict = {
  status: 'ok' | 'better' | 'relay' | 'none' | 'measure';
  current: { distinct: number; ipShare: number };
  best?: Candidate;
  renamed: number;
  why: string;
};

const sampleEv = (s: Sample): Ev => ({ ...s.fields, _raw: s.raw, src_ip: s.src_ip });

/** Rank the current key against candidates(). `renamed` is how many current names pack 1.4.1 would change. */
export function keyVerdict(spec: string, samples: Sample[], ctx?: { pack?: string; sending?: boolean }): KeyVerdict {
  if (!samples?.length && ctx?.pack && ctx.sending) {
    return { status: 'measure', current: { distinct: 0, ipShare: 0 }, renamed: 0, why: 'No samples yet. Measure the senders this key gives.' };
  }
  if (!samples?.length) {
    return { status: 'none', current: { distinct: 0, ipShare: 0 }, renamed: 0, why: 'No samples to rank.' };
  }
  const evs = samples.map(sampleEv);
  const assets = evs.map((e) => resolve(e, spec).asset);
  const distinct = new Set(assets).size;
  const ipShare = assets.filter((a) => isIpShaped(a)).length / assets.length;
  const ranked = candidates(samples);
  const best = ranked.find((c) => c.spec !== spec && c.coverage >= 0.9 && !c.note.startsWith('different on every event'));
  const renamed = renamedByD5(spec, evs);
  const bestVals = best ? evs.map((e) => applyRule(best.spec, e)).filter((v) => v !== '') : [];
  const nonIp = bestVals.filter((v) => !isIpShaped(v));
  const nonIpDistinct = new Set(nonIp).size;
  const nonIpShare = bestVals.length ? nonIp.length / bestVals.length : 0;
  const self = ranked.find((c) => c.spec === spec);
  const beatsCurrent = !!best && (self === undefined || best.score > self.score);
  const only = distinct === 1 ? assets[0] : undefined;
  const status: KeyVerdict['status'] =
    only !== undefined && isIpShaped(only) && nonIpDistinct >= 2 ? 'relay'
    : ipShare >= 0.5 && nonIpShare >= 0.5 && beatsCurrent ? 'better'
    : 'ok';
  const why = status === 'relay'
    ? `One IP is the only current name, and ${best!.label} has ${nonIpDistinct} named senders. This looks like a relay.`
    : status === 'better'
      ? `${best!.label} names senders better than the current key.`
      : 'The current key is fine.';
  const out: KeyVerdict = { status, current: { distinct, ipShare }, renamed, why };
  if (best) out.best = best;
  return out;
}

export type RuleSelection = { text: string; start?: number; field?: string };

/** Rules that return exactly the selected value on the chosen sample, ranked over all samples. */
export function rulesFor(sel: RuleSelection, e: Ev, samples: Sample[]): Candidate[] {
  const text = sel.text.slice(0, 253);
  if (!text || !samples.length) return [];
  const evs: Ev[] = samples.map((s) => ({ ...s.fields, _raw: s.raw, src_ip: s.src_ip }));
  const specs = discoverSpecs(samples);
  if (sel.field) specs.add(`field:${sel.field}`);
  const out: Candidate[] = [];
  for (const spec of specs) {
    if (spec.startsWith('regex:')) continue;
    if (applyRule(spec, e) !== text) continue;
    const c = buildCandidate(spec, evs);
    if (c) out.push(c);
  }
  if (!out.length && !sel.field) {
    const raw = typeof e._raw === 'string' ? e._raw : '';
    const start = sel.start ?? raw.indexOf(text);
    if (start >= 0) {
      const prefix = raw.slice(0, start).slice(-40);
      const regexSpec = `regex:${reEsc(prefix)}(${reEsc(text)})`;
      if (applyRule(regexSpec, e) === text) {
        const c = buildCandidate(regexSpec, evs);
        if (c) out.push(c);
      }
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

export const PRESETS: { spec: string; label: string; hint: string }[] = [
  { spec: 'auto', label: 'Automatic', hint: 'host, common host fields, syslog header, devname/dvchost, then sender IP' },
  { spec: 'syslog', label: 'Syslog header', hint: 'hostname in an RFC 3164/5424 header, when the source does not parse it' },
  { spec: 'csv:2 | ip', label: 'Palo Alto serial (CSV column 3)', hint: 'PAN-OS CSV logs; falls back to the sender IP' },
  { spec: 'kv:devname | ip', label: 'Fortinet devname', hint: 'FortiGate key=value logs' },
  { spec: 'kv:dvchost | ip', label: 'CEF dvchost', hint: 'ArcSight CEF extension' },
  { spec: 'field:Computer | field:ComputerName', label: 'Windows Computer', hint: 'Windows event logs' },
  { spec: 'field:host.name | field:agent.hostname', label: 'Elastic / Beats host.name', hint: 'ECS documents' },
  { spec: 'ip', label: 'Sender IP', hint: 'one sender per sending address' },
  { spec: 'none', label: 'Whole source', hint: 'no per-sender identity; watch the source as one entity (volume and silence)' },
];
