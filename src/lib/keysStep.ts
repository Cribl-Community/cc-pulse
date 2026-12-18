// Spec 080 D6, step 3 (Sender keys): pure helpers, so the step's wording and choices are testable.
import { applyRule, DEFAULT_WEAK, type Ev, type Sample } from './identity';
import { recommendKey, sourceId, type KeyOption, type SourceKeys } from './keyProbe';

export { sourceId };

/** The Sender names page's source id (`<group>|<input>`, as Identity.tsx, NewSince and Overview build it), not the
 *  step's sourceId (`<group>/<input>`): the `?source=` link must match it or the Key Advisor does not open. */
export const senderNamesSource = (s: { worker_group: string; input: string }): string => `${s.worker_group}|${s.input}`;

/** The link to the Sender names page with this source's Key Advisor open. */
export const senderNamesLink = (s: { worker_group: string; input: string }): string =>
  `/sender-names?source=${encodeURIComponent(senderNamesSource(s))}`;

/** Spec 090 C4: a source counted by the heartbeat on a group whose heartbeat is slower than a minute undercounts. */
export function countNote(s: SourceKeys, periodS: number): string {
  if (s.counted !== 'heartbeat' || !(periodS > 60)) return '';
  return `Counts on ${s.worker_group} are approximate: its heartbeat is every ${Math.round(periodS / 60)} min, so Pulse sees fewer events than it heard. Listening again installs pack 1.6.0, which counts every event.`;
}

/** Fewer slots than this: the verdict is not steady yet (spec 080 D8). */
export const STEADY_SLOTS = 10;

/** The summary line of the step, from sendersAfter. */
export const keysSummary = (before: number, after: number, sources: number): string =>
  `${after.toLocaleString('en-US')} senders across ${sources} source${sources === 1 ? '' : 's'} after your choice (today's keys: ${before.toLocaleString('en-US')})`;

/** Only the rows of the given worker groups (spec 080 D7: the Measure keys results show the measured groups only).
    No groups: every row. */
export function inGroups<T extends { worker_group: string }>(rows: readonly T[], groups: readonly string[]): T[] {
  return groups.length ? rows.filter((r) => groups.includes(r.worker_group)) : [...rows];
}

/** A Setup target's `final` (spec 080 D6 step 5): only in the first-run guide, once the Sender keys step has read its
 *  table. It carries only the keys chosen for this group's sources; the plan merges them over keys/<group> at run time
 *  (loadKeys), so nothing here stands in for the saved keys. Outside the guide (an existing install, after Measure keys
 *  D7) it is undefined: a later Deploy keeps its unchanged / route-only checks and never writes PULSE_KEYS. */
export function finalTarget(guided: boolean, sources: readonly SourceKeys[] | null | undefined, chosen: Record<string, string>,
  group: string): { keys: Record<string, string> } | undefined {
  if (!guided || !sources) return undefined;
  const keys: Record<string, string> = {};
  for (const s of sources) {
    const c = s.worker_group === group ? chosen[sourceId(s)] : undefined;
    if (c) keys[s.input] = c;
  }
  return { keys };
}

/** Spec 089: in a re-run the key Pulse uses today is preselected; on a first run, the recommendation. */
export const preselected = (s: SourceKeys, rerun: boolean): string | undefined =>
  (rerun && s.used ? s.used : s.recommended);

/** The effective choice: the user's pick, else the recommendation. A source with neither has nothing selected.
 *  Picks and the result are keyed by sourceId (`<group>/<input>`): the same input id on two worker groups is two
 *  sources, and one group's pick or recommendation never lands on the other. */
export function chosenKeys(sources: SourceKeys[], picks: Record<string, string>, rerun?: boolean): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of sources) {
    const id = sourceId(s);
    const c = picks[id] ?? preselected(s, !!rerun);
    if (c) out[id] = c;
  }
  return out;
}

/** Spec 089: shown when today's key differs from the recommendation. */
export const rerunNote = (s: SourceKeys): string | undefined =>
  (s.used && s.recommended && s.used !== s.recommended
    ? `Today Pulse uses \`${s.used}\`. Pick \`${s.recommended}\` to switch.` : undefined);

/** Spec 089: one line per source whose chosen key differs from its used key. A source with no used key (no event was
 *  named in the window) is listed when its chosen key differs from today's rule (`current`, 'auto' when none), because
 *  finalTarget writes that key into the group's plan too (review fix). */
export function keyChangeLines(sources: readonly { worker_group: string; input: string; used: string; current?: string }[], chosen: Record<string, string>): string[] {
  const out: string[] = [];
  for (const s of sources) {
    const c = chosen[sourceId(s)];
    if (!c) continue;
    const was = s.used || s.current || 'auto';
    if (c !== was) out.push(`${s.worker_group}/${s.input}: ${was} \u2192 ${c}`);
  }
  return out;
}

export const keyChangeHead = (n: number): string =>
  (n === 1 ? '1 source changes its sender key' : `${n} sources change their sender key`);

/** Spec 089 D9: the 074 sentence under the key changes of the re-run's Deploy confirmation. */
export const KEY_CHANGE_NOTE = 'At the change the old names stop and the new names start, so the old names show as missing. Use Retire old names on Sender names afterwards.';

/** Spec 089 D9: in a re-run a deployed group gets its final plan (pack, PULSE_KEYS, route…) only when one of its
 *  sources changes its sender key. Otherwise the target carries no `final`, so fleetPlan's route-only / unchanged
 *  checks decide: an unchanged deployed group is "up to date" and nothing redeploys its pack or route. A first run,
 *  or a group that is not deployed yet, keeps `final` as given. */
export function rerunFinal<F>(final: F | undefined, o: { rerun: boolean; deployed: boolean; group: string;
  sources: readonly SourceKeys[] | null | undefined; chosen: Record<string, string> }): F | undefined {
  if (!final || !o.rerun || !o.deployed) return final;
  const mine = (o.sources ?? []).filter((s) => s.worker_group === o.group);
  return keyChangeLines(mine, o.chosen).length ? final : undefined;
}

/** Today's rules for the step's table: keys/<group> per group, flattened to sourceId (`<group>/<input>`) so that
 *  sourceKeys reads each group's own rule for a shared input id. */
export function currentBySource(current: Record<string, Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [g, m] of Object.entries(current)) for (const [input, rule] of Object.entries(m ?? {})) out[sourceId({ worker_group: g, input })] = rule;
  return out;
}

const fmt = (v: number): string => Math.round(v).toLocaleString('en-US');
const pct = (v: number): string => `${Math.round(v * 100)} %`;

/** D4: the verdict line for one source. Built from the rule that failed, never parsed from `why`. */
export function verdictText(s: SourceKeys): string {
  const rec = recommendKey(s.options, s.used);
  if (rec.rule !== undefined) {
    const o = s.options.find((x) => x.rule === rec.rule) as KeyOption;
    return `Recommended: \`${o.rule}\`. It names ${pct(o.matched)} of events with ${o.senders} name${o.senders === 1 ? '' : 's'}`
      + (o.changing ? '.' : ', and the same names come back every minute.');
  }
  const best = [...s.options].sort((a, b) => b.matched - a.matched || b.senders - a.senders)[0];
  if (!best) return 'No key Pulse tried names any event. Write a rule in the Key Advisor.';
  const k = `\`${best.rule}\``;
  switch (rec.failed) {
    case 'changing':
      return `${k} names ${pct(best.matched)} of events, but its names change from minute to minute, so a sender would look new every time.`;
    case 'port':
      return `${k} carries a port in its names, so one sender shows up under many names.`;
    case 'one-name':
      return `${k} gives one name to every event, so it cannot tell senders apart.`;
    default: {
      const named = Math.round(best.matched * s.events);
      const rest = Math.max(0, s.events - named);
      const who = best.senders === 1 && best.names[0] ? `, all as \`${best.names[0].value}\`` : '';
      return `${k} names ${fmt(named)} of ${fmt(s.events)} events (${pct(best.matched)})${who}. `
        + `The other ${fmt(rest)} events (${pct(s.events > 0 ? rest / s.events : 0)}) get no name from any key Pulse tried. `
        + 'A key must name at least 95 % of events.';
    }
  }
}

/** D5: how often a key's names are heard. */
export function eachMinute(o: KeyOption, slots: number): string {
  if (o.senders === 1) return `heard in ${Math.round(o.perSlot * slots)} of ${slots} min`;
  return `≈ ${Math.round(o.perSlot)} of ${o.senders} names`;
}

const digPath = (o: unknown, p: string): unknown =>
  p.split('.').reduce<unknown>((a, k) => (a === undefined || a === null ? undefined : (a as Record<string, unknown>)[k]), o);
const weakReason = (v: unknown): string | undefined =>
  typeof v === 'string' || typeof v === 'number' ? (DEFAULT_WEAK.includes(String(v).trim().toLowerCase()) ? `\`${String(v).trim()}\` is on the weak-name list` : undefined) : undefined;
const evOf = (s: Sample): Ev => ({ ...s.fields, _raw: s.raw, ...(s.src_ip ? { src_ip: s.src_ip } : {}) });

/** D3: one certain reason an event gets no name from `rule`, else undefined (never a guess). */
export function whyUnnamed(rule: string, sample: Sample): string | undefined {
  const raw = sample.raw ?? '';
  if (rule === 'syslog') {
    return /^<\d{1,3}>/.test(raw) || /^[A-Z][a-z]{2} +\d{1,2} \d\d:\d\d:\d\d/.test(raw) ? undefined
      : `No syslog header: the event starts with \`${raw.slice(0, 20)}\``;
  }
  if (rule.startsWith('field:')) {
    const x = rule.slice(6);
    const v = digPath(sample.fields, x);
    return v === undefined || v === null || v === '' ? `No field \`${x}\`` : weakReason(v);
  }
  if (rule.startsWith('kv:')) {
    const x = rule.slice(3);
    const m = raw.match(new RegExp('(?:^|[\\s,;|])' + x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '=(?:"([^"]*)"|([^\\s,;|]+))'));
    return m ? weakReason(m[1] ?? m[2]) : `No \`${x}=\` in the event`;
  }
  if (rule.startsWith('json:')) {
    const x = rule.slice(5);
    let o: unknown;
    try { o = raw.charAt(0) === '{' ? JSON.parse(raw) : undefined; } catch { o = undefined; }
    if (o === undefined || o === null || typeof o !== 'object') return 'Not JSON';
    const v = digPath(o, x);
    return v === undefined || v === null ? `No \`${x}\` in the JSON` : weakReason(v);
  }
  if (rule === 'host' || rule === 'source') return weakReason((sample.fields as Record<string, unknown>)[rule]);
  return undefined;
}

export type SplitEntry = { value: string; sample: Sample };
export type UnnamedEntry = { sample: Sample; why?: string };

/** D2: split samples by what `rule` names (applyRule does the split). */
export function splitSamples(rule: string, samples: readonly Sample[]): {
  named: SplitEntry[]; unnamed: UnnamedEntry[]; namedCount: number; unnamedCount: number; total: number;
} {
  const byName = new Map<string, { n: number; sample: Sample; more: Sample[] }>();
  const unnamedAll: UnnamedEntry[] = [];
  let namedCount = 0;
  for (const sample of samples) {
    const v = applyRule(rule, evOf(sample));
    if (v) {
      namedCount++;
      const e = byName.get(v);
      if (e) { e.n++; e.more.push(sample); } else byName.set(v, { n: 1, sample, more: [] });
    } else unnamedAll.push({ sample });
  }
  const top = [...byName.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 3);
  // One event per top name; when fewer than 3 names exist, more events of those names fill up to 3 (check-088).
  const named: SplitEntry[] = top.map(([value, e]) => ({ value, sample: e.sample }));
  for (let i = 0; named.length < 3 && top.some(([, e]) => e.more.length > i); i++) {
    for (const [value, e] of top) if (named.length < 3 && e.more[i]) named.push({ value, sample: e.more[i] });
  }
  const unnamed = unnamedAll.slice(0, 3).map((u) => {
    const why = whyUnnamed(rule, u.sample);
    return why === undefined ? { sample: u.sample } : { sample: u.sample, why };
  });
  return { named, unnamed, namedCount, unnamedCount: unnamedAll.length, total: samples.length };
}

/** D2: `raw` cut around the first place the name appears, for the highlight. Undefined when the name is not in it. */
export function highlightSplit(raw: string, value: string): { before: string; match: string; after: string } | undefined {
  const at = value ? raw.indexOf(value) : -1;
  if (at < 0) return undefined;
  return { before: raw.slice(0, at), match: value, after: raw.slice(at + value.length) };
}

/** D2: the line above a named event whose name is not in `_raw` (a `field:` key): `hostname = fw-par-01`. */
export function nameLine(rule: string, e: SplitEntry): string | undefined {
  if ((e.sample.raw ?? '').includes(e.value)) return undefined;
  return `${rule.startsWith('field:') ? rule.slice(6) : rule} = ${e.value}`;
}

/** D2: the key the Sample events panel shows: the selected one, else the key that names the most events. */
export function sampleKey(s: SourceKeys, selected?: string): string | undefined {
  if (selected) return selected;
  const best = [...s.options].filter((o) => o.matched > 0).sort((a, b) => b.matched - a.matched || b.senders - a.senders)[0];
  return best?.rule;
}

/** D2: a column header's count, over the sample (not the probe's counts). */
export const ofSample = (n: number, total: number): string => `${n.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} in this sample`;

export const NOT_MEASURED = 'Not measured yet. Listen 10 min more measures it.';

/** The rows of the table: keys that named events, the heartbeat's used rule, today's rule and the pick. */
export function tableOptions(s: SourceKeys, pick?: string): KeyOption[] {
  return s.options.filter((o) => o.matched > 0 || o.rule === s.used || o.rule === s.current || o.rule === pick);
}

/** D6: measured keys that name nothing and are outside the table, at most 6 shown. */
export function nothingLine(s: SourceKeys, pick?: string): { shown: string[]; more: number } | undefined {
  const inTable = new Set(tableOptions(s, pick).map((o) => o.rule));
  const zero = s.options.filter((o) => o.measured !== false && o.matched === 0 && !inTable.has(o.rule)).map((o) => o.rule);
  if (!zero.length) return undefined;
  return { shown: zero.slice(0, 6), more: Math.max(0, zero.length - 6) };
}
