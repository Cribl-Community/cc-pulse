import { kvGet, kvPut } from './api';
import { normalizeLoad, type InstalledLoad, type SearchLoad } from './cadence';
import { DEFAULT_REFRESH, type RefreshChoice } from './refresh';
import { ALERT_EVENTS, type AlertEvent, type Route, type RouteKind } from './routes';

export type AiProvider = 'cribl' | 'anthropic' | 'openai';
export type AiSettings = { provider: AiProvider; model: string; apiKeySet?: boolean };
export type Learning = {
  K: number; MIN_GAP: number; MAX_GAP: number; LEARN_MIN: number; LOOKBACK: string;
  GRACE_S: number;     // stay missing this long before the alert fires (a blip that recovers never alerts)
  LAG_MAX: number;     // events older than this on arrival (s) => "delayed": data late, not lost
  FUTURE_S: number;    // events timestamped this far in the future (s) => clock skew
  VOL_MIN: number;     // last hour below this share of the asset's hourly average => low volume
  SRC_MIN: number;     // collective silence: at least this many assets of a source …
  SRC_PCT: number;     // … and this share of them missing => one source alert instead of N asset alerts
};
export type AppSettings = {
  dataset: string;          // Lake dataset holding pulse.heartbeat metric events
  destination: string;      // Stream destination id written by Deploy
  routeFilter: string;      // default observer filter
  learning: Learning;
  // recovery: Send recovery notifications (resolved/expired) by default; remindH: Remind every N hours (0 = off);
  // quietM: quiet period per sender in minutes (spec 049, 0 = off)
  notify: { targets: string[]; email: string; routes: Route[]; remindH?: number; recovery?: boolean; quietM?: number };
  refresh: RefreshChoice;   // auto-refresh cadence for snapshot reads
  rollup: RollupSetting;    // read the rollup dataset when current ('auto') or never ('off')
  searchLoad: SearchLoad;
  searchLoadChosenAt?: string; // ISO time the user chose the load (spec 044 D6); unset = never chosen
  rollCall: RollCall;
};
export const normalizeChosenAt = (v: unknown): string | undefined =>
  typeof v === 'string' && v && !Number.isNaN(Date.parse(v)) ? v : undefined;
/** True once the load was chosen in the app or schedules are already installed. */
export const isLoadChosen = (s: { searchLoadChosenAt?: string }, installed: InstalledLoad | null): boolean =>
  !!normalizeChosenAt(s.searchLoadChosenAt) || installed != null;
/**
 * Applies a settings patch. A patch that sets `searchLoad` is the user choosing the load (Settings → Setup → Search),
 * so it also stamps `searchLoadChosenAt` (spec 044 D7): the first deploy then skips the load page instead of
 * preselecting the recommended load over the user's pick.
 */
export function withLoadChoice<S extends { searchLoad: SearchLoad; searchLoadChosenAt?: string }>(s: S, patch: Partial<S>, at: string = new Date().toISOString()): S {
  const next = { ...s, ...patch };
  return patch.searchLoad !== undefined ? { ...next, searchLoadChosenAt: at } : next;
}
export type RollupSetting = 'auto' | 'off';
export type RollCall = { hour: number; minute: 0 | 15 | 30 | 45; tz: string; allClear: boolean };
export const browserTz = (): string => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
};
const validTz = (tz: string): boolean => {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
};
/** The time zones the Economy picker offers (spec 046 §2): every IANA zone the runtime knows, with UTC added. */
export function timeZoneList(): string[] {
  let zones: string[] = [];
  try { zones = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? []; } catch { zones = []; }
  const set = new Set(zones);
  set.add('UTC');
  set.add(browserTz());
  return [...set].sort();
}
/** `Europe/Paris (UTC+01:00)`: the zone with its current UTC offset. */
export function timeZoneLabel(tz: string, at: Date = new Date()): string {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? '';
    const off = part === 'GMT' ? 'UTC+00:00' : part.replace('GMT', 'UTC');
    return off ? `${tz} (${off})` : tz;
  } catch { return tz; }
}
export const normalizeRollCall = (v: unknown): RollCall => {
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const h = typeof r.hour === 'number' ? r.hour : r.hour == null || r.hour === '' ? NaN : Number(r.hour);
  const hour = Number.isInteger(h) && h >= 0 && h <= 23 ? h : 7;
  const m = typeof r.minute === 'number' ? r.minute : Number(r.minute);
  const minute = (m === 15 || m === 30 || m === 45 ? m : 0) as RollCall['minute'];
  const tz = typeof r.tz === 'string' && r.tz.trim() && validTz(r.tz.trim()) ? r.tz.trim() : browserTz();
  return { hour, minute, tz, allClear: r.allClear === true };
};
/** The rollup setting actually in force: daily load never reads the rollup. */
export const effectiveRollup = (s: { searchLoad?: SearchLoad; rollup: RollupSetting }): RollupSetting =>
  s.searchLoad === 'daily' ? 'off' : s.rollup;

export const DEFAULT_AI: AiSettings = { provider: 'cribl', model: 'cribl-ai-settings' };
export const DEFAULT_SETTINGS: AppSettings = {
  dataset: 'pulse_metrics',
  destination: 'pulse_lake',
  routeFilter: "!__inputId.startsWith('cribl:')",
  learning: { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 },
  notify: { targets: ['system_notifications'], email: '', routes: [], remindH: 0, recovery: true, quietM: 0 },
  refresh: DEFAULT_REFRESH,
  rollup: 'auto',
  searchLoad: 'fast',
  rollCall: { hour: 7, minute: 0, tz: browserTz(), allClear: false },
};
export const MODELS: Record<AiProvider, string[]> = {
  cribl: ['cribl-ai-settings'],
  anthropic: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'],
  openai: ['gpt-6-sol', 'gpt-6-luna'],
};

/** A Stream destination id: letters, digits, `_` and `-` (Stream rejects others, e.g. `cribl_lake:pulse`). */
export const DESTINATION_RE = /^[A-Za-z0-9_-]+$/;
export const validDestination = (id: string) => DESTINATION_RE.test(id);
export const normalizeRollup = (v: unknown): RollupSetting => (v === 'off' ? 'off' : 'auto');
/** The default when.events (routes without their own, and the default route): no resolved/expired when recovery is off. */
export const defaultEvents = (s: { notify?: { recovery?: boolean } }): AlertEvent[] =>
  s.notify?.recovery === false ? ['opened', 'reminder'] : [...ALERT_EVENTS];
/** Remind every N hours: a whole number ≥ 0 (0 = off). */
export const normalizeRemindH = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};
/** Spec 049: quiet period per sender, whole minutes 0–1440 (0 = off). */
export const normalizeQuietM = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(1440, Math.round(n)) : 0;
};
const ROUTE_IDS = ['r1', 'r2', 'r3', 'r4', 'r5'];
const ROUTE_KINDS = ['missing', 'source_down', 'digest'];
const ROUTE_SEVERITIES = ['critical', 'error', 'warning', 'info'];
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Normalize notify.routes: max 5, stable ids r1–r5, sanitized fields. */
export function normalizeRoutes(input: unknown): Route[] {
  if (!Array.isArray(input)) return [];
  const raw = input.filter((r) => r && typeof r === 'object').slice(0, ROUTE_IDS.length) as Record<string, any>[];
  const used = new Set<string>();
  const ids: (string | undefined)[] = raw.map((r) => {
    const id = r.id;
    if (typeof id === 'string' && ROUTE_IDS.includes(id) && !used.has(id)) { used.add(id); return id; }
    return undefined;
  });
  return raw.map((r, i) => {
    let id = ids[i];
    if (!id) { id = ROUTE_IDS.find((x) => !used.has(x))!; used.add(id); }
    const w = (r.when && typeof r.when === 'object' ? r.when : {}) as Record<string, any>;
    const when: Route['when'] = {};
    if (Array.isArray(w.kinds)) {
      const kinds = [...new Set(w.kinds.filter((k: unknown) => typeof k === 'string' && ROUTE_KINDS.includes(k)))] as RouteKind[];
      if (kinds.length) when.kinds = kinds;
    }
    const mc = Number(w.maxCriticality);
    if (w.maxCriticality != null && w.maxCriticality !== '' && Number.isFinite(mc)) when.maxCriticality = Math.min(4, Math.max(1, Math.round(mc))) as 1 | 2 | 3 | 4;
    const team = str(w.team); if (team) when.team = team;
    const inp = str(w.input); if (inp) when.input = inp;
    if (Array.isArray(w.events)) {
      const evs = ALERT_EVENTS.filter((e) => w.events.includes(e));
      if (evs.length) when.events = evs;
    }
    const targets = [...new Set((Array.isArray(r.targets) ? r.targets : []).map(str).filter(Boolean))];
    const route: Route = { id, name: str(r.name), when, targets, final: r.final === true || r.final === 'true' };
    if (typeof r.severity === 'string' && ROUTE_SEVERITIES.includes(r.severity)) route.severity = r.severity as Route['severity'];
    return route;
  });
}

export const normalizeSettings = (s: Partial<AppSettings> | null | undefined): AppSettings => {
  s = s ?? {};
  const { searchLoadChosenAt: rawChosen, ...rest } = s;
  const chosen = normalizeChosenAt(rawChosen);
  return { ...DEFAULT_SETTINGS, ...rest, ...(chosen ? { searchLoadChosenAt: chosen } : {}),rollup: normalizeRollup(s.rollup), searchLoad: s.searchLoad === undefined ? DEFAULT_SETTINGS.searchLoad : normalizeLoad(s.searchLoad), rollCall: normalizeRollCall(s.rollCall), learning: { ...DEFAULT_SETTINGS.learning, ...(s.learning ?? {}) }, notify: { ...DEFAULT_SETTINGS.notify, ...(s.notify ?? {}), routes: normalizeRoutes(s.notify?.routes), remindH: normalizeRemindH(s.notify?.remindH), quietM: normalizeQuietM(s.notify?.quietM), recovery: s.notify?.recovery !== false } };
};
export const loadSettings = async (): Promise<AppSettings> => normalizeSettings(await kvGet<Partial<AppSettings>>('settings/app', {}));
export const saveSettings = (s: AppSettings) => kvPut('settings/app', s);
/** Adds a notification target to the default targets and saves; returns the new settings. */
export async function addNotifyTarget(s: AppSettings, id: string): Promise<AppSettings> {
  const next = { ...s, notify: { ...s.notify, targets: s.notify.targets.includes(id) ? s.notify.targets : [...s.notify.targets, id] } };
  await saveSettings(next);
  return next;
}
/** Spec 058 D1: sets the email recipients (`parseRecipients(…).list.join(', ')`); alerts then also go out through system_email. */
export async function setNotifyEmail(s: AppSettings, email: string): Promise<AppSettings> {
  const next = { ...s, notify: { ...s.notify, email } };
  await saveSettings(next);
  return next;
}
/** Saves the load choice (settings only, nothing to Cribl); returns the new settings. */
export async function saveLoadChoice(s: AppSettings, c: { searchLoad: SearchLoad; searchLoadChosenAt: string; rollCall: RollCall }): Promise<AppSettings> {
  const next = { ...s, searchLoad: c.searchLoad, searchLoadChosenAt: c.searchLoadChosenAt, rollCall: c.rollCall };
  await saveSettings(next);
  return next;
}
export const loadAi =async () => ({ ...DEFAULT_AI, ...(await kvGet<Partial<AiSettings>>('settings/ai', {})) });
export async function saveAi(ai: AiSettings, apiKey?: string) {
  if (apiKey) { await kvPut(`secrets/${ai.provider}ApiKey`, apiKey, true); ai = { ...ai, apiKeySet: true }; }
  await kvPut('settings/ai', ai);
  return ai;
}
