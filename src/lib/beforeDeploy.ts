/** Spec 044 §3: the wording of the Before you deploy card and the summary bar. Pure. */
import { LOAD_LABEL, RECOMMENDED_LOAD, alertDelayMaxS, alertsText, cadenceOf, type InstalledLoad, type SearchLoad } from './cadence';
import { parseRecipients } from './email';

/** Spec 044 D7: which page the deploy confirmation opens on. The load page comes first only while no load is chosen. */
export const firstConfirmPage = (loadChosen: boolean): 'load' | 'plan' => (loadChosen ? 'plan' : 'load');

export const IN_PRODUCT = 'system_notifications';

/** Spec 058 D4: a non-empty `settings.notify.email` is a destination too (it goes out through `system_email`). */
export const onlyInProduct = (targets: readonly string[], email = ''): boolean =>
  !email.trim() && (targets.length === 0 || targets.every((t) => t === IN_PRODUCT));

/** `email me@corp.com`, or `email me@corp.com +2` for more recipients; '' when there is no email. */
export function emailPhrase(email = ''): string {
  const { list, bad } = parseRecipients(email);
  const all = [...list, ...bad];
  if (!all.length) return '';
  return `email ${all[0]}${all.length > 1 ? ` +${all.length - 1}` : ''}`;
}

/** `pulse_slack_ops` → `slack ops`; the in-product target reads `in-product only` when it is alone; an email adds
 *  `email <first>` (spec 058 D4). */
export function destinations(targets: readonly string[], email = ''): string {
  if (onlyInProduct(targets, email)) return 'in-product only';
  const names = targets.map((t) => (t === IN_PRODUCT ? 'in-product' : t.replace(/^pulse_/, '').replace(/_/g, ' ')));
  const mail = emailPhrase(email);
  return [...names, ...(mail ? [mail] : [])].join(', ');
}

export const loadPhrase = (load: SearchLoad): string => LOAD_LABEL[load].toLowerCase();

/** One line: how often, alert delay, searches a day (all from cadenceOf). */
export function loadLine(load: SearchLoad, rollCall?: { hour: number; tz: string }): string {
  const c = cadenceOf(load, rollCall);
  // Spec 081 D6: above 2 hours (Every 6 hours) the delay is written in hours, as alertsText does.
  const delay = load === 'daily' ? 'no incident alerts' : alertDelayMaxS(load) >= 7200 ? `alerts within ${alertsText(load)}` : `alerts within about ${Math.round(alertDelayMaxS(load) / 600) * 10} min`;
  return `${LOAD_LABEL[load]} · ${delay} · ${c.runsPerDay} ${c.runsPerDay === 1 ? 'search' : 'searches'} a day`;
}

export const installedText = (installed: InstalledLoad | null): string =>
  installed == null ? '' : installed === 'mixed' ? 'two loads' : loadPhrase(installed);

/** The summary bar's tail: `checks every hour · alerts to in-product only`. */
export const summaryTail = (load: SearchLoad, chosen: boolean, targets: readonly string[], email = ''): string =>
  `${chosen ? `checks ${loadPhrase(load)}` : `checks ${loadPhrase(RECOMMENDED_LOAD)} (not chosen yet)`} · alerts to ${destinations(targets, email)}`;

/** The collapsed card once Pulse is deployed (the trailing `change` is a button). */
export const collapsedLine = (load: SearchLoad, targets: readonly string[], email = ''): string =>
  `Checks ${loadPhrase(load)} · alerts to ${destinations(targets, email)}`;
