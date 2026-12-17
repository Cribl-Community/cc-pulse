/**
 * Spec 079 §1 — the alert rules per criticality class, as a pure reference model (no I/O).
 *
 * Four classes, P1–P4. Unclassified senders, and any criticality outside 1–4, are P4 (D3, Q7).
 * Each class has: `alert` (D2, gates opening only), `waitS` (D4/D5, seconds past tolerance before opening),
 * `quietM` (D6, minutes of quiet period per sender) and `remindH` (D6, hours between reminders, 0 = never).
 *
 * Units in `writerTerms`: every value is in **seconds**, the unit the writer compares against
 * (`now() - plo < quietCase`, `now() - pt >= remindCase`, `... > todouble(tolerance_s) + waitCase + 60`).
 */

export const UNCLASSIFIED_CRIT = 4;

export type ClassKey = '1' | '2' | '3' | '4';
export type ClassRules = { alert: boolean; waitS: number; quietM: number; remindH: number };
export type Legacy = { GRACE_S: number; quietM: number; remindH: number };

export const CLASS_KEYS: ClassKey[] = ['1', '2', '3', '4'];

/** Default scan window of the asset writer (LOOKBACK), seconds. */
export const DEFAULT_LOOKBACK_S = 86400;
/** The longest wait: the long-silence search reads 7 days, so a wait is at most 6 days (D5). */
export const MAX_WAIT_S = 6 * 86400;
export const MAX_QUIET_M = 1440;

/**
 * remindCase's value for a class that never reminds (remindH 0, alert off, or a long wait: D2, D6).
 * The writer's test is `now() - pt >= remindCase`, with `pt` an epoch-seconds notified_at (≥ 0). `now()` is
 * about 1.8e9 seconds, so an age can never reach 1e10 (~317 years): the test is false for that class on every
 * run. (A null `pt` makes the comparison null, so false too.) A plain 0 would mean "remind on every run".
 */
export const REMIND_NEVER_S = 10_000_000_000;

const HOUR = 3600;

function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

/** Whole seconds, 0 – 6 days, never inside (23 h, 24 h) on the default lookback: snapped to the nearer of the two. */
export function clampWaitS(v: number, lookbackS = DEFAULT_LOOKBACK_S): number {
  let w = Math.min(MAX_WAIT_S, Math.max(0, Math.round(v)));
  const lo = lookbackS - HOUR;
  if (w > lo && w < lookbackS) w = w - lo <= lookbackS - w ? lo : lookbackS;
  return w;
}

function clampQuietM(v: number): number {
  return Math.min(MAX_QUIET_M, Math.max(0, Math.round(v)));
}

function clampRemindH(v: number): number {
  return Math.max(0, Math.round(v));
}

/**
 * The four classes, every field filled. A missing class or field is taken from `legacy` (the three global settings
 * the classes replace: learning.GRACE_S, notify.quietM, notify.remindH); `alert` defaults to true.
 */
export function normalizeClasses(v: unknown, legacy: Legacy): Record<ClassKey, ClassRules> {
  const src = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const lw = clampWaitS(num(legacy?.GRACE_S) ?? 0);
  const lq = clampQuietM(num(legacy?.quietM) ?? 0);
  const lr = clampRemindH(num(legacy?.remindH) ?? 0);
  const out = {} as Record<ClassKey, ClassRules>;
  for (const k of CLASS_KEYS) {
    const raw = src[k];
    const c = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const w = num(c.waitS);
    const q = num(c.quietM);
    const r = num(c.remindH);
    out[k] = {
      alert: typeof c.alert === 'boolean' ? c.alert : true,
      waitS: w === undefined ? lw : clampWaitS(w),
      quietM: q === undefined ? lq : clampQuietM(q),
      remindH: r === undefined ? lr : clampRemindH(r),
    };
  }
  return out;
}

/** The class a criticality reads as: "1"–"4", anything else (empty, "0", "7", "x") is "4" (D3, Q7). */
export function classOf(criticality: unknown): ClassKey {
  const s = criticality === null || criticality === undefined ? '' : String(criticality).trim();
  return (CLASS_KEYS as string[]).includes(s) ? (s as ClassKey) : (String(UNCLASSIFIED_CRIT) as ClassKey);
}

/** A wait longer than the window less an hour belongs to the long-silence search (D5). */
export function isLong(waitS: number, lookbackS = DEFAULT_LOOKBACK_S): boolean {
  return waitS > lookbackS - HOUR;
}

export function rulesFor(
  classes: Record<ClassKey, ClassRules>,
  criticality: string,
  lookbackS = DEFAULT_LOOKBACK_S,
): ClassRules & { long: boolean } {
  const r = classes[classOf(criticality)];
  return { ...r, long: isLong(r.waitS, lookbackS) };
}

/** True when some alerted class has a long wait, i.e. the long-silence search is needed (D5). */
export function hasLongWait(classes: Record<ClassKey, ClassRules>, lookbackS = DEFAULT_LOOKBACK_S): boolean {
  return CLASS_KEYS.some((k) => classes[k].alert && isLong(classes[k].waitS, lookbackS));
}

/** `case(col == "1", v1, col == "2", v2, col == "3", v3, v4)`, or the single constant when all four are equal. */
function caseOf(col: string, vals: Record<ClassKey, number>): string {
  const vs = CLASS_KEYS.map((k) => vals[k]);
  if (vs.every((x) => x === vs[0])) return String(vs[0]);
  return `case(${col} == "1", ${vs[0]}, ${col} == "2", ${vs[1]}, ${col} == "3", ${vs[2]}, ${vs[3]})`;
}

export type WriterTerms = {
  /** The classes the asset writer opens incidents for: alerted and not long (D2, D5). */
  alertIn: ClassKey[];
  /** Seconds past tolerance before opening (D4); the writer adds its own `+ 60`. */
  waitCase: string;
  /** Seconds of quiet period (D6): `now() - plo < quietCase`. 0 = no quiet period. */
  quietCase: string;
  /** Seconds between reminders (D6): `now() - pt >= remindCase`. REMIND_NEVER_S = never. */
  remindCase: string;
  /** The largest quiet period of an `alertIn` class, seconds: the memory join's window. 0 = no quiet join. */
  maxQuietS: number;
};

/**
 * The asset writer's per-class terms (§2). Each term is a KQL `case()` on `col`, the row's class as CRIT_KQL gives it
 * ("1"–"4"; default column `criticality`), and collapses to one constant when the four values are equal, so four
 * equal classes give today's constants (wait GRACE_S, quiet quietM * 60, remind remindH * 3600).
 *
 * - A class outside `alertIn` never opens (elig is false for it), so its wait and quiet values are never read: they are
 *   set to those of the first alerted class, which lets the case collapse whenever the alerted classes agree.
 * - remindCase: a class with remindH 0, alert off or a long wait never reminds (D2, D6): its value is REMIND_NEVER_S,
 *   which `now() - pt` can never reach. Any other class reminds every remindH * 3600 seconds. When no class reminds
 *   the whole term is REMIND_NEVER_S, and the writer may drop its reminder branch as it does today for remindH 0.
 */
export function writerTerms(
  classes: Record<ClassKey, ClassRules>,
  lookbackS = DEFAULT_LOOKBACK_S,
  col = 'criticality',
): WriterTerms {
  const alertIn = CLASS_KEYS.filter((k) => classes[k].alert && !isLong(classes[k].waitS, lookbackS));
  const on = new Set(alertIn);
  const ref = alertIn[0];
  const pick = (f: (r: ClassRules) => number) =>
    Object.fromEntries(CLASS_KEYS.map((k) => [k, f(classes[on.has(k) || !ref ? k : ref])])) as Record<ClassKey, number>;
  const wait = pick((r) => r.waitS);
  const quiet = pick((r) => r.quietM * 60);
  const remind = Object.fromEntries(
    CLASS_KEYS.map((k) => [k, on.has(k) && classes[k].remindH > 0 ? classes[k].remindH * HOUR : REMIND_NEVER_S]),
  ) as Record<ClassKey, number>;
  const maxQuietS = alertIn.reduce((m, k) => Math.max(m, classes[k].quietM * 60), 0);
  return { alertIn, waitCase: caseOf(col, wait), quietCase: caseOf(col, quiet), remindCase: caseOf(col, remind), maxQuietS };
}

/** The board tag for a class (spec 079 D2, §4): 'Not alerted' when alert is off, 'Alerts after N d' for a long wait, else ''. */
export function classTagLabel(r: Pick<ClassRules, 'alert' | 'waitS'>, lookbackS = DEFAULT_LOOKBACK_S): string {
  if (!r.alert) return 'Not alerted';
  if (!isLong(r.waitS, lookbackS)) return '';
  const d = Math.round((r.waitS / 86400) * 10) / 10;
  return `Alerts after ${d} d`;
}
