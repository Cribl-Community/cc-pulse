// Release notes: the "why" behind what an upgrade changes (spec 043). Newest first.
// Every version bump writes its entry; scripts/test-releases.mjs checks RELEASES[0].version = package.json.

export type ReleaseChange = {
  where: 'search' | 'notification' | 'lookup' | 'pack' | 'settings'
  id?: string
  what: string
  action: 'deploy-search' | 'deploy-groups' | 'none'
}

export type Release = {
  version: string
  date: string
  summary: string
  changes: ReleaseChange[]
  /** false: this UI cannot read what the previous version's searches produce. */
  readsOld: boolean
}

/** Spec 043 §6 (T0.5): the alertFeed guard in kql.ts. A saved search whose query changes needs a 'deploy-search' entry
 *  with its why, or the upgrade banner stays silent and the Review rows have no why. scripts/test-releases.mjs checks it. */
const ALERT_GUARD_WHY =
  'Reads only a ledger run from the last 5 minutes, so an alert left unsent when the load switches to once a day is dropped, not sent days late.'

export const RELEASES: Release[] = [
  {
    version: '0.2.32',
    date: '2026-12-08',
    summary: 'Pulse retries its own files when the network drops one, shows Loading Pulse… instead of a blank frame, and no longer ships a shell script that Import from Git flags.',
    changes: [
      { where: 'pack', what: 'Deploy retries reading and uploading the cribl-pulse pack file when a request gets no answer, and a failure names the request (for example: uploading cribl-pulse.crbl to wg-prod: Failed to fetch, tried 3 times). The install itself is not retried. No change to the pack.', action: 'none' },
      { where: 'settings', what: 'A page whose file does not download is retried before it shows an error, and the error names the file and says to reload. While Pulse loads, the frame shows Loading Pulse…; if its files do not load, it says so with a Reload button instead of staying blank. No change to searches, notifications or settings.', action: 'none' },
      { where: 'settings', what: 'The public repository no longer holds an executable script (scripts/build-pack.sh is now build-pack.mjs), so Import from Git lists no flagged files.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.31',
    date: '2026-12-08',
    summary: 'Pulse searches name their lookups with the .csv extension, so they no longer slowly load the Search config helper on Cribl Cloud. After upgrading, choose Deploy Search.',
    changes: [
      { where: 'search', id: 'pulse_state', what: 'Names its lookups in full (pulse_overrides.csv, pulse_assets.csv, pulse_maintenance.csv). A lookup named without its extension makes Search list every lookup to find it, and a Cribl bug (CRIBL-47810) makes each listing slower than the last, until the Search config helper runs at full CPU. Same results.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_alert_missing', what: 'Names its lookup in full (pulse_names.csv), for the same reason as pulse_state. Same alerts.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_roll_call', what: 'Names its lookups in full, for the same reason as pulse_state. Same roll call.', action: 'deploy-search' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.30',
    date: '2026-12-07',
    summary: 'Pulse has its own logo, in the navigation bar, the browser tab and the Marketplace listing.',
    changes: [
      { where: 'settings', what: 'The Pulse logo now shows in the navigation bar and as the browser tab icon. No change to searches, notifications or settings.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.29',
    date: '2026-12-04',
    summary: 'After Count now, the sources table shows the new senders straight away, until Pulse counts them itself.',
    changes: [
      { where: 'settings', what: 'After a sender key change, Count now also updates that source in the Cribl sources table: the sender count, how the senders were found and their names, tagged Counted now, until Pulse counts them itself.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.28',
    date: '2026-12-04',
    summary: 'After a sender key change, Pulse says when the sender count updates, counts the senders on demand, and retires the old names.',
    changes: [
      { where: 'settings', what: 'After you change a sender key, the source shows a notice that says when the count updates: waiting, late, or counted. Count now counts the senders on demand and changes nothing.', action: 'none' },
      { where: 'settings', what: 'Retire old names mutes the old sender names of a changed key until they leave the 24 h window. To unmute one early, choose Unmute on its sender page.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.27',
    date: '2026-12-03',
    summary: 'Republishes 0.2.26 (the documentation inside Pulse): the 0.2.26 Marketplace release stopped on a test that read the pack archive the macOS way.',
    changes: [
      { where: 'settings', what: 'No change in the app since 0.2.26. A release test now reads the pack archive on Linux as well.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.26',
    date: '2026-12-03',
    summary: 'The full documentation opens inside Pulse, with a first-run check of the sender names of every Cribl source.',
    changes: [
      { where: 'settings', what: 'Documentation: the full guide now opens inside Pulse (Documentation in the footer), with page navigation on the left and "On this page" on the right. The Marketplace README is a short listing.', action: 'none' },
      { where: 'settings', what: 'The first-run guide asks you to check the sender count of every Cribl source on Sender names, run Check all sources, and fix the sources that merge or split their senders.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.25',
    date: '2026-12-02',
    summary: 'Deploys faster: pulse_state saves in about half the time and the once-a-day roll call no longer times out, and a deploy step no longer fails when Search answers after the 30 s proxy limit.',
    changes: [
      { where: 'search', id: 'pulse_state', what: 'Deploys faster: pulse_state saves in about half the time. Each lookup adds about 5 s to a save, and it now runs 3 instead of 6: the maintenance windows cost one lookup instead of three, and display names come from pulse_assets.csv.', action: 'deploy-search' },
      { where: 'lookup', id: 'pulse_assets.csv', what: 'Gains a display_name column, so pulse_state and the roll call read display names without a lookup of their own. A sender with only a display name gets a row.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_roll_call', what: 'Saves faster: 5 lookups instead of 11. The carried senders re-check the source, group and fleet maintenance windows through one lookup.', action: 'deploy-search' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.24',
    date: '2026-12-02',
    summary: 'Sender display names, a Key Advisor that samples live from Stream and suggests a key from the text you select, and an IP in host is no longer taken for a sender name (Check all sources).',
    changes: [
      { where: 'lookup', id: 'pulse_names.csv', what: 'New lookup: the display names set on Identity or in Sender info. Published before the searches that join it.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_state', what: 'Joins pulse_names.csv and keeps each sender\'s display name next to its received name.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_ledger_source', what: 'Lists missing senders by display name when one is set.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_alert_missing', what: 'Names the sender as "display name (received name)"; the link and the incident id stay on the received name.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_alert_source_down', what: 'Lists missing senders by display name when one is set.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_source_digest', what: 'Lists missing senders and signals by display name when one is set.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_roll_call', what: 'Lists missing senders by display name when one is set.', action: 'deploy-search' },
      { where: 'settings', what: 'The Key Advisor captures 10 s of live events from Stream instead of reading pack samples, and selecting a value in a sample suggests the rule that finds it. This needs the new live-capture permission (/m/*/system/capture): it lets anyone the app is shared with capture raw events.', action: 'none' },
      { where: 'settings', what: 'An IP address in host now counts as "By source IP", not a sender name; Identity\'s Check all sources finds sources with a better key or a relay in front.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.23',
    date: '2026-11-30',
    summary: 'Setup and Alerts are one page: Overview, Stream and Search views, a guided first run, and a Deploy button per scope.',
    changes: [
      { where: 'settings', what: 'Alerts moved from Settings into Setup → Search; /alerts and /settings/alerts open it. Deploy Stream, Deploy Search and Deploy everything replace the "include Search in this deploy" tick.', action: 'none' },
      { where: 'pack', what: 'Pack 1.4.0 no longer sends Key Advisor samples; heartbeats still arrive. Deploy worker groups to pick up the pack.', action: 'deploy-groups' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.22',
    date: '2026-11-30',
    summary: 'Maintenance release: the public repository can now package a release on its own. No change to what Pulse does.',
    changes: [],
    readsOld: true,
  },
  {
    version: '0.2.21',
    date: '2026-11-30',
    summary: 'Maintenance release: the public repository\'s automated tests now run on the public source alone. No change to what Pulse does.',
    changes: [],
    readsOld: true,
  },
  {
    version: '0.2.20',
    date: '2026-11-30',
    summary: 'A new install alerts from the start (raw until the rollup is ready), Rollup moved under Advanced, and alert emails no longer repeat the long results URL.',
    changes: [
      { where: 'notification', id: 'pulse_alert_missing_notification', what: 'Email and in-product text no longer repeat the long results URL (Cribl adds its own link); the Incident link stays.', action: 'deploy-search' },
      { where: 'notification', id: 'pulse_alert_source_down_notification', what: 'Email and in-product text no longer repeat the long results URL (Cribl adds its own link); the Incident link stays.', action: 'deploy-search' },
      { where: 'notification', id: 'pulse_source_digest_notification', what: 'Email and in-product text no longer repeat the long results URL (Cribl adds its own link); the Incident link stays.', action: 'deploy-search' },
      { where: 'settings', what: 'Auto reads raw data until the rollup is ready, on a first install too; Rollup is under Settings → General → Advanced.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.19',
    date: '2026-11-30',
    summary: 'The Schedules switch on Setup\'s Search card is visible again, in the card\'s title row with its label.',
    changes: [{ where: 'settings', what: 'Setup: the Schedules enabled switch moved to the Search card title row; the facts line wraps.', action: 'none' }],
    readsOld: true,
  },
  {
    version: '0.2.18',
    date: '2026-11-30',
    summary: 'The upgrade banner counts only what is really waiting: searches follow the Search record, and a clean Review changes shows no banner.',
    changes: [
      { where: 'settings', what: 'The upgrade banner no longer promises saved-search changes that were already deployed; the Search version row says when a deploy only records the new version.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.17',
    date: '2026-11-29',
    summary:
      'A deploy no longer pauses working alerts while the rollup fills, a pause is a health Problem, and Deploy shows the run in front of you.',
    changes: [
      { where: 'settings', what: 'A Search deploy keeps raw data while the rollup is younger than 24 h, so alerts keep running; Next steps offers the switch once the rollup is ready.', action: 'none' },
      { where: 'settings', what: 'Alerts paused by a warming rollup are a health Problem with the end time, shown on the Overview and in the deploy confirmation.', action: 'none' },
      { where: 'settings', what: 'Deploy opens the run view with "Do not close this tab yet"; Show the past run.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.16',
    date: '2026-11-29',
    summary:
      'See what a deploy did: a run view with each step\'s status, duration and error, the last two runs kept, and a Search record written even after a failed step.',
    changes: [
      { where: 'settings', what: 'Show the plan is a run view: status, duration, result and the full error per step, with Retry from here. The Search card says where a deploy failed.', action: 'none' },
      { where: 'settings', what: 'The last two deploys are kept (Setup shows Last deploy …) and go into the diagnostics bundle.', action: 'none' },
      { where: 'settings', what: 'A failed Search deploy still records what it wrote, so the Search version row names the failed step; a failed rollup check keeps the current mode.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.15',
    date: '2026-11-29',
    summary:
      'Quiet period per sender, email from Setup, a Search version row in the health check, and Download diagnostics… for support.',
    changes: [
      { where: 'settings', what: 'Quiet period per sender (Settings → Alerts → Notify), off by default. Turning it on changes pulse_ledger_asset at the next Search deploy.', action: 'none' },
      { where: 'settings', what: 'Email from Setup: Email me… on Before you deploy, Email in Add a channel…, and an Email row on Alerts.', action: 'none' },
      { where: 'settings', what: 'The health check has a Search version row and counts an email as an alert channel; outdated counts include the route searches.', action: 'none' },
      { where: 'settings', what: 'Download diagnostics… (Setup → Search card ⋯, Health, the error screen) builds a read-only zip to send for support. New grant: GET /system/logs/notifications.log.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.14',
    date: '2026-11-29',
    summary:
      'Routed alerts carry their text again: each route search ends on the columns its notifications read (Cribl hands a notification only the first 20 columns of a row).',
    changes: [
      { where: 'search', id: 'pulse_route_default_missing', what: 'Ends on the columns the alert text reads, so the sender, criticality and team are filled in instead of "Pulse [P ]: Alerts this run: ." (and its slot copies _s1–_s4).', action: 'deploy-search' },
      { where: 'search', id: 'pulse_route_default_source_down', what: 'Ends on the columns the source alert text reads (and its slot copies _s1–_s4).', action: 'deploy-search' },
      { where: 'settings', what: 'Open in Cribl opens the notification targets page.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.13',
    date: '2026-11-28',
    summary:
      'Alerts on Every 15 minutes and Every hour reach the ledger and are sent once, including runs with only a few incidents; the rollup keeps every sender on a large fleet.',
    changes: [
      { where: 'search', id: 'pulse_ledger_asset', what: 'Writes out the sender snapshot instead of a tabular let, which Cribl Search reads as empty (no alert was sent on Every 15 minutes / Every hour).', action: 'deploy-search' },
      { where: 'search', id: 'pulse_ledger_source', what: 'Same fix as pulse_ledger_asset for source alerts.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_alert_missing', what: 'One sort and a joined count (a notified search with two blocking stages failed and re-sent every cycle); padded to next()\'s look-ahead so 1–8 incidents are sent.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_alert_source_down', what: 'Same fixes as pulse_alert_missing.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_source_digest', what: 'One sort and a joined count; padded to next()\'s look-ahead.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_rollup', what: 'No sort / prev(): Cribl\'s sort keeps 10,000 rows, so a large fleet lost senders from the rollup.', action: 'deploy-search' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.12',
    date: '2026-11-24',
    summary:
      'Shows what an upgrade changes and why before you deploy, keeps a backup before each deploy, and the two alert searches only read a recent ledger run.',
    changes: [
      { where: 'search', id: 'pulse_alert_missing', what: ALERT_GUARD_WHY, action: 'deploy-search' },
      { where: 'search', id: 'pulse_alert_source_down', what: ALERT_GUARD_WHY, action: 'deploy-search' },
      { where: 'settings', what: 'Pulse now knows its own version (shown in Setup).', action: 'none' },
      { where: 'settings', what: 'Setup shows what a deploy changes (Review changes) and keeps a backup before writing (Setup → ⋯ → Backups).', action: 'none' },
      { where: 'settings', what: 'Changing the load writes the new load\'s searches before it turns the old ones off.', action: 'none' },
    ],
    readsOld: true,
  },
]

/** Numeric compare of dotted versions: negative if a < b, 0 if equal, positive if a > b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((p) => parseInt(p, 10) || 0)
  const pb = b.split('.').map((p) => parseInt(p, 10) || 0)
  const n = Math.max(pa.length, pb.length)
  for (let i = 0; i < n; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

/** Changes of the releases in the half-open range (from, to], oldest release first. */
export function changesBetween(from: string, to: string): ReleaseChange[] {
  return RELEASES.filter((r) => compareVersions(r.version, from) > 0 && compareVersions(r.version, to) <= 0)
    .sort((x, y) => compareVersions(x.version, y.version))
    .flatMap((r) => r.changes)
}
