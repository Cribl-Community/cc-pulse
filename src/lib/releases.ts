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
    version: '0.2.45',
    date: '2026-12-18',
    summary: 'Run the setup guide again, retire a sender for good, choose a custom sender key from Setup, a QuickConnect warning, and Remove Pulse.',
    changes: [
      { where: 'settings', what: 'Setup → Run the setup guide again walks the five steps on an existing install. Deployed groups listen with the probe only; each source starts from the key Pulse uses today; Deploy lists every sender key change, or says there is nothing to deploy.', action: 'none' },
      { where: 'settings', what: 'Sender keys in Setup show the names each key gives and sample events, and a Use this rule drawer picks a custom key for a source without leaving Setup. The share of events a key names is counted from every probed event, not from heartbeats.', action: 'none' },
      { where: 'settings', what: 'Pack sources (a source inside another pack) show their senders in Setup and Sender names: capture now reads them before post-processing.', action: 'none' },
      { where: 'settings', what: 'Setup and Deploy warn when a source uses QuickConnect: its events skip the Routes, so Pulse cannot hear its senders. Such sources are locked out of the source picker, and a row reads every source except N.', action: 'none' },
      { where: 'settings', what: 'Retire on a sender drops it for good: it leaves the Overview, the Senders board, the known senders and the daily brief, and its open incident expires as retired. Retire old names after a sender key change now retires the old names instead of muting them. A mute from an earlier version stays until it ends; to unmute one early, choose Unmute on its sender page.', action: 'none' },
      { where: 'settings', what: 'Settings → General → Remove Pulse removes Search and Stream after a typed confirmation. Datasets and notification targets are never deleted. Search can be restored from Backups…. policies.yml gains 5 DELETE grants.', action: 'none' },
      { where: 'search', id: 'pulse_state', what: 'Leaves out a retired sender (a retire override acknowledged after its last event), so it no longer tiles or counts.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_seen', what: 'Drops retired senders from <dataset>_seen, so Pulse stops remembering them.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_roll_call', what: 'Once a day: the daily brief no longer lists retired senders.', action: 'deploy-search' },
      { where: 'pack', what: 'Pack 1.6.0 counts every probed event per source in Listen mode (pulse.keytotal), so the share of events a key names is right on every heartbeat period. Deploy worker groups to pick up the pack.', action: 'deploy-groups' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.42',
    date: '2026-12-17',
    summary: 'Pulse remembers every sender for 30 days: a sender that stops is listed as not seen since …, and its incident stays open until Pulse forgets it. Once a day is "seen today or not".',
    changes: [
      { where: 'settings', what: 'The Overview and Senders list known senders that are not in the latest snapshot as Not seen, with not seen since <time>, for 30 days on every refresh period. The Missing and Senders tiles say how many more are not seen.', action: 'none' },
      { where: 'settings', what: 'Once a day is Seen today or not: a sender is seen today, not seen today, or new. No late, delayed, clock or volume signals on Once a day.', action: 'none' },
      { where: 'settings', what: 'Deploy creates the Lake dataset <dataset>_seen (the known senders), and the app asks for read access to it.', action: 'none' },
      { where: 'search', id: 'pulse_seen', what: 'New: once a day, writes every sender seen in the last 30 days to <dataset>_seen, from the latest snapshot and the previous list. It reads no heartbeats.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_ledger_asset', what: 'An incident stays open while its sender is in <dataset>_seen, and closes as expired only once the sender is silent 30 days. It used to close when the sender left the 24 h window. The 24 h hold after a refresh period switch is gone: the 30-day list covers it.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_ledger_source', what: 'A source incident stays open while its senders are known, as for senders.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_alert_missing', what: 'An expired incident reads forgotten after 30 days; Pulse stopped tracking it.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_alert_source_down', what: 'An expired source incident reads forgotten after 30 days.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_roll_call', what: 'Once a day: reads the known senders from <dataset>_seen instead of its own previous run, so a failed roll call no longer loses who was missing. Each sender is seen today, not seen today or new.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_roll_call_notify', what: 'Sends the new roll call message: 47 of 50 seen today, 3 not seen: …, without signals.', action: 'deploy-search' },
      { where: 'notification', id: 'pulse_roll_call_notification', what: 'New message: Pulse roll call: N of M seen today, K not seen: names. The email subject is now Pulse daily brief: missing senders.', action: 'deploy-search' },
      { where: 'settings', what: 'Once a day is described as a daily brief of missing senders, not alerts. The brief has no reminders and no resolved message; the docs (Incident lifecycle) compare it with an incident alert.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.40',
    date: '2026-12-17',
    summary: 'Each refresh period has its own accuracy, alerts follow a policy per criticality, and Setup listens to your senders before you choose their keys (pack 1.5.0).',
    changes: [
      { where: 'settings', what: 'Refresh period replaces ' + 'Search ' + 'load. New: Every 6 hours. Pulse recommends a period from the senders it found while listening.', action: 'none' },
      { where: 'settings', what: 'Setup has Listen and Sender keys steps. Listening needs pack 1.5.0. The Sender keys table shows per-key sender counts measured after the pack, and a Drawer captures a sender after the pack.', action: 'none' },
      { where: 'settings', what: 'Sender names has Measure keys (5 min) to count senders per key on an existing install. No change to searches or notifications.', action: 'none' },
      { where: 'settings', what: 'Accuracy per refresh period with pack 1.5.0: To the minute (Every 5 or 15 minutes), To the quarter hour (Every hour), To the hour (Every 6 hours), and To the hour, checked once a day (Once a day). Settings → Data sets an Accuracy per worker group, coarser only. Counts lag one period. A switch restarts the count for 24 hours, and a banner says so.', action: 'none' },
      { where: 'settings', what: 'The Overview lists new sources and new senders since you last acknowledged them, with a count on the Sender names nav item. Acknowledge clears them for every user; Measure keys for one source adds extra rows for that source only, for 5 minutes. No change to searches or notifications.', action: 'none' },
      { where: 'settings', what: 'Settings → Alerts sets a policy per criticality, P1 to P4: whether it alerts, how long it waits, its quiet period and reminders. A sender with no criticality is now P4, not P3.', action: 'none' },
      { where: 'settings', what: 'The app asks for read access to the 15-minute and 1-hour rollup datasets (Every hour, Every 6 hours).', action: 'none' },
      { where: 'pack', what: 'Pack 1.5.0 writes a heartbeat every 1, 15 or 60 minutes to match the refresh period, adds Listen mode for Setup, and tightens the ip sender key. Deploy worker groups to pick up the pack.', action: 'deploy-groups' },
      { where: 'search', id: 'pulse_ledger_asset', what: 'A sender with no criticality is P4, not P3, so its incidents carry P4 and info severity. A route that matches P3 no longer gets them.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_ledger_source', what: 'Counts a sender with no criticality as P4, as the sender ledger does.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_alert_missing', what: 'A sender with no criticality is alerted as P4, not P3.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_source_digest', what: 'Counts a sender with no criticality as P4, not P3.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_rollup', what: 'On Every hour, writes 15-minute buckets to pulse_metrics_15m instead of 5-minute ones, counted on each sender\'s heartbeat period.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_state', what: 'On Every hour, reads the 15-minute rollup and counts on each sender\'s heartbeat period. Every 5 and 15 minutes are unchanged.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_roll_call', what: 'Counts on each sender\'s heartbeat period, so a sender on a 1-hour heartbeat is not missing between two heartbeats.', action: 'deploy-search' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.39',
    date: '2026-12-14',
    summary: 'Pulse recommends a load from your sender count, shows sender names during a gap, and adds a Health tab with a run doctor.',
    changes: [
      { where: 'settings', what: 'The load picker shows the senders count and recommends a load.', action: 'none' },
      { where: 'settings', what: 'Sender names during a gap shows a table of the census and a Sample names Drawer with key hints.', action: 'none' },
      { where: 'settings', what: 'Settings has a Health tab with a Search runs table. A run Drawer lists findings, offers Ask AI and Download for support. No change to searches, notifications or settings.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.38',
    date: '2026-12-11',
    summary: 'Pulse has its own logo on the Cribl Apps page and in the Cribl Marketplace.',
    changes: [
      { where: 'settings', what: 'Pulse ships a logo, shown in place of the default App icon on the Apps page and in the Marketplace. No change to searches, notifications or settings.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.37',
    date: '2026-12-09',
    summary: 'On the once-a-day load, the daily count now completes and keeps its results, so Pulse shows your senders after a reload and the daily notification is sent.',
    changes: [
      { where: 'search', id: 'pulse_roll_call', what: 'The daily count carries no notification anymore. Cribl Search marked the job failed when a notification sat on it, and a failed job keeps no results, so the pages stayed empty after the 07:00 run. It also no longer sorts its rows, which kept only the first 10,000 senders.', action: 'deploy-search' },
      { where: 'search', id: 'pulse_roll_call_notify', what: 'New: a small search that reads the newest daily count and sends its notification once. It runs every hour for six hours after the count, so a count that starts late is still sent.', action: 'deploy-search' },
      { where: 'notification', id: 'pulse_roll_call_notification', what: 'The daily notification moves onto pulse_roll_call_notify. Same targets and message.', action: 'deploy-search' },
      { where: 'settings', what: 'Once a day suits fleets of up to 5,000 to 10,000 senders. Its one search reads a day of heartbeats at once: 5,000 senders took about 5 minutes, and 20,000 ran out of Search time and failed. Use Every hour or Every 15 minutes on a larger fleet.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.36',
    date: '2026-12-09',
    summary: 'After a sender key change is counted, the Identity table counts only the senders seen since the change, and says why a daily count is missing.',
    changes: [
      { where: 'settings', what: 'After a sender key change is counted, the Identity table counts only the senders seen since the change, and shows a +N old names line for the names from before it. The notice under the source gives the same count as its row. No change to searches, notifications or settings.', action: 'none' },
      { where: 'settings', what: 'A row waiting for its sender count is greyed out until Pulse counts it.', action: 'none' },
      { where: 'settings', what: 'The Key Advisor warns before it applies another sender key while a previous key change is still waiting for its count.', action: 'none' },
      { where: 'settings', what: 'On the Identity page, the line for a missing daily count says why: the roll call failed, ran and found no senders, or is still running.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.35',
    date: '2026-12-09',
    summary: 'Pulse\'s automatic reload, when one of its files does not load, now happens once inside Cribl as intended, instead of repeating.',
    changes: [
      { where: 'settings', what: 'Inside Cribl, the automatic reload of 0.2.34 could repeat without end while a file kept failing: the mark that stops it did not survive a reload in the app frame. It now lives in the frame\'s name, and a page opened by any reload (Pulse\'s own, F5 or the Reload button) never reloads by itself. So Pulse reloads by itself at most once, only when first opened, then shows the notice. No change to searches, notifications or settings.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.34',
    date: '2026-12-09',
    summary: 'When one of Pulse\'s own files does not load, Pulse asks for it again, says why it failed, and reloads once by itself when that can help.',
    changes: [
      { where: 'settings', what: 'When Pulse could not start, it asks for the file again and shows what came back: the HTTP status and type, the Via header, and the title of a proxy\'s block page. It says whether the request was dropped, the page came from an older version, a proxy or web filter answered in its place, the server refused it, or the connection was cut. No change to searches, notifications or settings.', action: 'none' },
      { where: 'settings', what: 'Asking again bypasses the browser cache and replaces a bad copy kept there, so Reload then works as Ctrl+Shift+R would. The notice also says to use Ctrl+Shift+R (Cmd+Shift+R on a Mac) if the problem comes back.', action: 'none' },
      { where: 'settings', what: 'When it can help, Pulse reloads once by itself: after a dropped request, a bad cached copy, an older page, a refusal or a cut connection. It does not reload on a block page, which would not change. A second failure within a minute shows the notice and says Pulse already reloaded once.', action: 'none' },
    ],
    readsOld: true,
  },
  {
    version: '0.2.33',
    date: '2026-12-09',
    summary: 'A sender key change can be checked the same day when Pulse runs once a day: Count now is kept across a reload, the Identity page still lists changed sources before the daily count, and every key rule has an example.',
    changes: [
      { where: 'settings', what: 'Every sender key rule has an example: the Key rule field shows them while it is empty or auto, the When the host field is missing card adds json:observer.hostname, and the sender names guide has a Key rule syntax table. No change to searches, notifications or settings.', action: 'none' },
      { where: 'settings', what: 'The Key Advisor suggests nested JSON paths (for example json:observer.hostname) when the last part of the path names a host.', action: 'none' },
      { where: 'settings', what: 'When a json: rule finds no sender but Cribl has already parsed the JSON into fields, the Key Advisor says so and offers a Use field: button. It changes the rule only when you choose it. When the raw events are not JSON, it says that instead.', action: 'none' },
      { where: 'settings', what: 'Count now rows are kept across a reload: the senders it counted still show on the source until Pulse counts them itself.', action: 'none' },
      { where: 'settings', what: 'After a sender key change, and before Count now, the Found by and Sender names cells say the names are from before the change, with the time Pulse counts again or a prompt to use Count now.', action: 'none' },
      { where: 'settings', what: 'When Pulse runs once a day, before its first daily count, the Identity page says when Pulse counts the senders (for example at 07:00 Europe/Paris) instead of repeating the same sentences.', action: 'none' },
      { where: 'settings', what: 'During that gap, the Identity page still lists the sources whose sender key changed, with the Key rule, the change and Count now; their sender counts read Not counted yet until counted.', action: 'none' },
    ],
    readsOld: true,
  },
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
