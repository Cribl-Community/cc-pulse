# Changelog

All notable Pulse changes are documented here. The public repository and the
GitHub Release for each version carry the matching section.

## [Unreleased]

## [0.2.45] - 2026-12-18

### Added

- **Run the setup guide again.** Setup → *Run the setup guide again* walks the five steps on an existing install. Groups that are already deployed listen with the probe only. Each source starts from the key Pulse uses today, and Deploy lists every sender key change, or says there is nothing to deploy.
- **Custom sender keys in Setup.** The Sender keys step shows the names each key gives and sample events. *Use this rule* opens a drawer to pick a custom key for a source without leaving Setup.
- **Retire a sender.** Retire drops a sender for good: it leaves the Overview, the Senders board, the known senders and the daily brief, and its open incident expires as retired.
- **QuickConnect warning.** Setup and Deploy warn when a source uses QuickConnect, because its events skip the Routes and Pulse cannot hear its senders.
- **Remove Pulse.** Settings → General → Remove Pulse removes Pulse from Search and Stream after a typed confirmation. Datasets and notification targets are never deleted. Search can be restored from *Backups…*. `config/policies.yml` gains 5 DELETE grants for this.

### Changed

- `pulse_state`, `pulse_seen` and (once a day) `pulse_roll_call` leave out retired senders. Deploy Search to pick them up.
- Pack 1.6.0: Listen mode counts every probed event per source (`pulse.keytotal`), so the share of events a key names is right on every heartbeat period. Deploy worker groups to pick it up.

### Fixed

- Pack sources (a source inside another pack) show their senders in Setup and Sender names.
- The diagnostics bundle's `health.json` keeps only each source's id, type, state and connections, never its full configuration.

## [0.2.42] - 2026-12-17

### Added

- **Alert rules by criticality.** Settings → Alerts has a table with four classes, P1 to P4. Each class has its own Alert switch, wait before alerting, quiet period and reminder. A wait of 24 hours or more is a long wait, checked hourly over 7 days (the longest wait is 6 days). The Senders board shows *Not alerted* or *Alerts after N d*. The global *Grace before alerting*, *Quiet period per sender* and *Remind every* fields are removed; their values move into the table on upgrade.
- **Long silence alerts.** A new saved search, `pulse_alert_long_silence`, sends `opened`, `reminder` and `back` events for classes with a long wait.
- **Refresh period replaces Search load. New: Every 6 hours. Pulse recommends a period from the senders it found while listening.**

- **New sources and senders on the Overview.** The Overview section *New since last acknowledged* lists new sources and new senders, bursts and over-cap rows. The Sender names nav item and the Overview title count them. Acknowledge (shared by all users, with Undo) clears them. Measure keys for one source sends extra rows for that source only, for 5 minutes. See *New sources and senders* in the docs.

- **Accuracy per refresh period (pack 1.5.0).** Each refresh period has one accuracy: To the minute (Every 5 or 15 minutes), To the quarter hour (Every hour), To the hour (Every 6 hours), and To the hour, checked once a day (Once a day). Settings → Data has an *Accuracy* setting per worker group that can only be coarser than the refresh period. The sender volume chart says *counted every 15 minutes* or *counted every hour*, and counts lag one period. A switch restarts the count: the confirmation says so, and a banner shows the restart for 24 hours. See *Refresh period and accuracy* in the docs.

- **Pulse remembers every sender for 30 days.** A sender that stops sending stays listed on the Overview and Senders as *not seen since …* for 30 days, on every refresh period, then Pulse forgets it. A new daily search, `pulse_seen`, keeps the list in the `<dataset>_seen` dataset. Once a day is now *Seen today or not*: the roll call says *47 of 50 seen today, 3 not seen*, with no late, delayed, clock or volume signals. An incident stays open while its sender is remembered, and closes with *forgotten after 30 days* instead of when the sender leaves the 24 h window.

### Changed

- **Once a day sends a daily brief of missing senders, not alerts.** The Setup and Alerts tiles say so, and the email subject is now *Pulse daily brief: missing senders* (deploy Search to apply it). The brief lists the known senders with no heartbeat in the last 24 hours, once a day. It has no reminders and no resolved message. [Incident lifecycle](docs/incidents.md#once-a-day-a-daily-brief-not-alerts) compares it with an incident alert.
- **Unclassified senders are P4, not P3.** Messages say P4. The PagerDuty severity for unclassified senders moves from `warning` to `info`. Incidents opened before the upgrade keep P3 until they close.
- **Routes with Max criticality 3 lose unclassified senders.** A route with *P1–P3* no longer receives them. The Alerts plan and the Routing preview name each affected route. Change the route to *P1–P4* to keep them.
- **One-time *outdated* Alerts plan after upgrade.** Every alert search's text changes from `"3"` to `"4"` for unclassified senders, so the Alerts plan shows *outdated* until you deploy from Setup once.
- **Removed settings.** *Grace before alerting* (Setup → Search), and *Quiet period per sender* and *Remind every* (Alerts → Notify) are removed. Their values migrate into all four classes, so an install that never opens the table behaves as before, apart from the P4 change above.

## [0.2.39] - 2026-12-14

### Added

- **The load picker recommends a load.** It shows your senders count and suggests the load that fits.
- **Sender names during a gap.** A census table and a Sample names Drawer with ip, host and custom rule hints.
- **Listen and Sender keys steps in Setup.** Pack 1.5.0 is required for listening. The table shows per-key sender
  counts measured after the pack, and a Drawer shows the after-pack capture of a sender.
- **Measure keys (5 min) on Sender names.** Counts senders per key on an existing install.
- **Health tab and run doctor.** Settings → Health lists Search runs. A run Drawer shows findings, Ask AI and Download for support.
  No change to searches, notifications or settings.

## [0.2.38] - 2026-12-11

### Added

- **Pulse has a logo.** The Cribl Apps page and the Cribl Marketplace show it in place of the default App icon. No
  change to searches, notifications or settings.

## [0.2.37] - 2026-12-09

### Fixed

- **The once-a-day count completes and keeps its results.** Cribl Search marked the daily count as failed because
  its notification sat on it, and a failed job keeps no results. Every page stayed empty after a reload, and the daily
  notification was never sent. The notification now comes from a small search, `pulse_roll_call_notify`, that reads
  the newest count and sends it once, every hour for six hours after it. Deploy Search from Setup to apply it.
- **More than 10,000 rows on the once-a-day load.** The daily count no longer sorts its rows, which kept only the
  first 10,000.

### Changed

- **Economy · once a day is for fleets of up to 5,000 to 10,000 senders.** Its one search reads a day of heartbeats at
  once: 5,000 senders took about 5 minutes, and 20,000 ran out of Search time and failed. Use Every hour or Every 15
  minutes on a larger fleet. The load picker and the docs say so.

## [0.2.36] - 2026-12-09

### Changed

- **Only the new senders are counted after a key change.** Once a sender key change is counted, the Identity table
  counts only the senders seen since the change, and shows a *+N old names* line for the names from before it. The
  notice under the source gives the same count as its row.
- **Waiting rows are greyed out.** A row waiting for its sender count is greyed out until Pulse counts it.
- **Warning before a second key change.** The Key Advisor warns before it applies another sender key while a previous
  key change is still waiting for its count.
- **Why the daily count is missing.** On the Identity page, the line for a missing daily count says why: the roll call
  failed, ran and found no senders, or is still running.

## [0.2.35] - 2026-12-09

### Fixed

- **The automatic reload happens once inside Cribl.** In 0.2.34 it could repeat without end while a file kept
  failing, because the mark that stops it did not survive a reload in the app frame. It now lives in the frame's
  name, and a page opened by any reload (Pulse's own, F5 or the Reload button) never reloads by itself. Pulse
  reloads by itself at most once, only when first opened, then shows the notice.

## [0.2.34] - 2026-12-09

### Fixed

- **Pulse says why it could not start.** When one of its own files does not load, Pulse asks for it again and shows
  what came back: the HTTP status and type, the `Via` header and the title of a proxy's block page. It says whether
  the request was dropped, the page came from an older version, a proxy or web filter answered in its place, the
  server refused the file, or the connection was cut. If a network that inspects traffic is the cause, ask your
  network team to exempt your Cribl host from inspection.
- **Reload works like Ctrl+Shift+R.** Asking again bypasses the browser cache and replaces a bad copy kept there.
  The notice also says to use Ctrl+Shift+R (Cmd+Shift+R on a Mac) if the problem comes back.
- **One automatic reload.** When it can help, Pulse reloads once by itself: after a dropped request, a bad cached
  copy, an older page, a refusal or a cut connection. It does not reload on a block page, which would not change. A
  second failure within a minute shows the notice and says Pulse already reloaded once.

## [0.2.33] - 2026-12-09

### Changed

- **Every sender key rule has an example.** The **Key rule** field shows the examples while it is empty or `auto`,
  the *When the host field is missing* card adds `json:observer.hostname`, and the sender names guide has a
  *Key rule syntax* table.
- **Nested JSON suggestions.** The Key Advisor suggests nested JSON paths, such as `json:observer.hostname`, when the
  last part of the path names a host.
- **The 'use field:' hint.** When a `json:` rule finds no sender but Cribl has already parsed the JSON into fields,
  the Key Advisor says so and offers a **Use field:** button. It changes the rule only when you choose it. When the
  raw events are not JSON, it says that instead.
- **Count now is kept across a reload.** The senders it counted still show on the source until Pulse counts them
  itself.
- **Names from before the change.** After a sender key change, and before Count now, the *Found by* and *Sender
  names* cells say the names are from before the change, with the time Pulse counts again or a prompt to use
  Count now.
- **Economy says when the gap ends.** Before the first daily count, the Identity page says when Pulse counts the
  senders, for example *at 07:00 Europe/Paris*.
- **Changed sources during the gap.** The Identity page still lists the sources whose sender key changed, with the
  Key rule, the change and Count now. Their sender counts read *Not counted yet* until counted.

## [0.2.32] - 2026-12-08

### Fixed

- **A dropped request no longer fails a deploy outright.** The pack step retries reading and uploading
  `cribl-pulse.crbl` when a request gets no answer, and checks that the pack file really was read. A failure now
  names the request and the number of tries instead of a bare "Failed to fetch". The install step is not retried.
- **A page whose file does not download is retried** before it shows an error. If it still fails, the error names
  the file and says to reload (a Git-installed Pulse upgraded while the page was open can cause this).
- **No more blank frame.** While Pulse loads, the frame shows *Loading Pulse…*, with a note after 15 seconds on a
  slow network. If its files do not load, or it fails before its first page, it says so with a **Reload** button.
  An error outside a page now shows the error page instead of unmounting the app.
- **No flagged files on Import from Git.** The pack build script is `scripts/build-pack.mjs`, run with Node; the
  repository holds no shell script and no file marked executable.

## [0.2.31] - 2026-12-08

### Fixed

- **Pulse no longer loads the Search config helper.** `pulse_state`, `pulse_alert_missing` and `pulse_roll_call` name
  their lookups in full (`pulse_overrides.csv`, not `pulse_overrides`). A lookup named without its extension makes
  Search list every lookup to find it. On Cribl Cloud versions without the fix for a Cribl bug in that listing, each
  call is slower than the last, and the Search config helper climbs to full CPU over a few days. Results are
  unchanged. After upgrading, choose **Deploy Search** so the searches are rewritten.

## [0.2.30] - 2026-12-07

### Added

- **The Pulse logo.** It shows in the navigation bar, as the browser tab icon and on the Marketplace listing.

## [0.2.29] - 2026-12-04

### Changed

- **Count now updates the table.** After a sender key change, Count now also shows the new sender count, how the
  senders were found and their names in the Cribl sources table, tagged *Counted now*, until Pulse counts them itself.

## [0.2.28] - 2026-12-04

### Added

- **After a sender key change, Pulse says when the count updates.** A notice on the source shows *waiting*, *late* or
  *counted*, so you know when the new sender names can be counted.
- **Count now.** Counts the senders of a changed key on demand. It is read-only and changes nothing.
- **Retire old names.** Mutes the old sender names of a changed key until they leave the 24 h window. To unmute one
  early, choose **Unmute** on its sender page.

## [0.2.27] - 2026-12-03

### Fixed

- **The 0.2.26 Marketplace release.** It stopped on a release test that read the pack archive with macOS tar's name
  matching. The test now works with GNU tar too. The app is the same as 0.2.26.

## [0.2.26] - 2026-12-03

### Added

- **In-app documentation.** Pulse → **Documentation** now opens the full guide inside the app: page navigation on the
  left, the page in the middle, *On this page* on the right. The Marketplace README is a short listing that links to it.
- **A first-run check of the sender names.** The guide asks you to compare the sender count of every Cribl source with
  the devices you know, run *Check all sources*, and fix the sources that merge or split their senders.

No saved search changed: nothing to deploy.

## [0.2.25] - 2026-12-02

### Changed

- **Deploys faster: pulse_state saves in about half the time.** Each lookup in a saved search adds about 5 s to its
  save, and the app proxy gives up at 30 s. `pulse_state` now runs 3 lookups instead of 6: the maintenance windows cost
  one lookup instead of three (one pass checks the source, group and fleet windows, the source's first), and display
  names come from `pulse_assets.csv`, which gains a `display_name` column, instead of a lookup of their own.
- **The roll call saves faster.** `pulse_roll_call` (Economy load) runs 5 lookups instead of 11, so an Economy deploy
  no longer times out on it. The alert searches are unchanged. Deploy Search to apply it.

### Fixed

- **A slow saved-search write no longer fails the deploy.** When Search stores a search after the app proxy's 30 s
  limit, the step re-reads it, passes once it is there, and says so (*Search answered after 30 s*).

## [0.2.24] - 2026-12-02

### Added

- **Sender display names.** Set one on Identity or in Sender info; alerts and lists show it next to the received name.
- **Key Advisor on a live capture.** It samples 10 s of live events from Stream, and selecting a value suggests the rule
  that finds it. New grant: `/m/*/system/capture`.
- **An IP in host is not a sender name.** It counts as *By source IP*; Identity's *Check all sources* finds sources with
  a better key or a relay in front.

## [0.2.23] - 2026-11-30

### Changed

- **Setup and Alerts are one page.** Setup has three views: *Overview* (health, a Stream card, a Search card, Deploy
  everything), *Stream* (the worker groups, Deploy Stream) and *Search* (alerts, channels, routing, Deploy Search).
  Until something is deployed, Setup walks you through it as a three-step guide. Alerts is no longer a Settings tab:
  `/alerts` and `/settings/alerts` open Setup → Search. The *include Search in this deploy* tick is gone: pick the
  Deploy button for what you want to install.

## [0.2.22] - 2026-11-30

### Fixed

- The repository now includes `scripts/package.mjs`, which `npm run package` runs, so the release workflow can build the
  package from the public source alone. 0.2.21 fixed the test and lint failures but could not package. Pulse itself
  is unchanged.

## [0.2.21] - 2026-11-30

### Fixed

- The automated tests in this repository now run on the public source alone. Three wording checks that need a
  development-only script are skipped here (they still run in development), and the pack-edit test reads its fixtures
  from `scripts/fixtures`. This fixes the failing Release and Test workflows for 0.2.20. Pulse itself is unchanged.
- Removed unused imports and variables from several test scripts, which clears most lint warnings.

## [0.2.20] - 2026-11-30

### Fixed

- **Alert emails are shorter.** Cribl adds its own *Search results* link to every alert email (and *Go to search* in
  product), so Pulse no longer repeats the ~600-character results URL there; the short *Incident* link stays. Email is
  plain text, so a link cannot hide behind a label. Deploy Search to update the notifications.
- **A new install alerts from the start.** With Rollup on Auto, Pulse now reads raw data until the 5-minute rollup is
  ready, on a first install too, and Next steps offers the switch once it is. The Rollup setting moved under Settings →
  General → Advanced: leave it on Auto.
- **History is complete at any fleet size.** Cribl Search's `sort` keeps 10,000 rows, so on a larger fleet the history pages' gap query lost senders from availability, incidents and flapping. The query no longer sorts. It returns only where each silence starts and ends, and Pulse pairs them into the same gaps. A sender that was up the whole range returns nothing, and *incomplete* now means a query really reached the row limit.

## [0.2.19] - 2026-11-30

Everything since the last public release, 0.2.12. Upgrading replaces the app only: deploy from Setup before the Search and Stream changes below take effect.

### Added

- **Four search loads.** Lightest first: *Economy · once a day* (you choose the time, in 15-minute steps, and the time zone), *Every hour*, *Every 15 minutes (recommended)* and *Every 5 minutes (experimental)*. Every 5 minutes sits under *Advanced*, shows its cost (about 3× every 15 minutes) and asks you to confirm. An install already on it is offered a switch to every 15 minutes.
- **The Senders page.** The old Assets page is now Senders. `/assets` and `/assets/<name>` redirect to `/senders`. Alert text says *sender*. Data fields and API names are unchanged (`asset`, `asset_src`, `pulse_assets`).
- **Quiet period per sender.** Settings → Alerts → Notify, off by default. After a sender alerts, a new incident for the same sender inside the quiet period is held: it is sent if the sender is still missing when the period ends, and dropped if the sender is back. Recoveries and reminders are still sent, so PagerDuty still auto-resolves, and the sender stays on the board as missing. Deploy from Setup to apply it. With the period off, the saved searches are unchanged.
- **Email from Setup.** *Before you deploy* has *Email me…*, and *Add a channel…* lists **Email** first when the org has Cribl's `system_email` target. Enter recipients and save. Pulse creates no target; alerts also go out through `system_email`. An org without that target sees Email disabled, with a link to Cribl's notification targets.
- **Download diagnostics.** Setup → the Cribl Search alerts card's ⋯ menu, the Health check header, and the error page build one read-only zip: versions, the health check, Pulse saved searches and notifications, the last 24 h of Pulse jobs and `notifications.log`, the latest snapshot, each watched group's route, pack and destination, app KV and the last 50 client errors, plus `summary.md`. It includes no secrets and no target configs, hides email addresses by default, and can hash sender and host names. New grant: `GET /system/logs/notifications.log`.
- **Search version in the health check.** A *Search version* row compares the Pulse that last deployed Search with the one you are running, and counts searches that differ. A Search-only redeploy from Setup clears it.
- **The deploy run view.** *Show the plan* opens a table per lane (step, status, duration, result). Deploy and Retry open that view and keep it up, with *Do not close this tab yet* while the steps run. A failed row shows the error (method, path, HTTP status and the start of the response), with *Copy the error*, *Retry from here* and *Skip*. Setup keeps the last two runs and shows *Last deploy &lt;time&gt; UTC* with *Show the past run*.

### Fixed

- **Every 15 minutes and Every hour alerts are sent.** The incident ledgers were reading an empty snapshot on those loads, so no alert went out. They now write the snapshot out at each use.
- **An alert is sent once.** A notified search with two blocking stages failed and kept no results, so the same alert went out every cycle. Alert, route and digest searches now have one sort and a joined count.
- **A short run is sent.** `next()` failed the job when a run had only a few incidents, which is the usual case. The searches pad enough rows for that look-ahead.
- **The rollup keeps every sender.** Cribl Search's `sort` keeps 10,000 rows, so on a larger fleet the rollup stored only the first buckets and a long silence was never alerted. The rollup no longer sorts. The columns it writes are unchanged.
- **Routed alerts carry their text.** Cribl Search gives a notification the first 20 columns of a row, so a routed alert arrived with no sender, criticality or team. Each route search now ends on the columns its message reads. Apply the Alerts plan again after upgrading so those searches are rewritten.
- **A deploy no longer pauses working alerts while the rollup warms up.** A Search redeploy used to switch a working raw install onto a rollup that was only hours old, and both incident ledgers then froze until the rollup held 24 h. The rollup check now keeps raw mode until the rollup is ready, and switches only then. A first install still starts on the rollup and waits out the warm-up. A pause is a health Problem (*Alerts are paused until &lt;time&gt; UTC*), shown on the Overview and in the deploy confirmation. The fix is Settings → Rollup: Off, then deploy Search. When the rollup is ready, Next steps offers *Deploy Search to switch*.
- **A failed Search deploy is still recorded.** The objects that did get written no longer look hand-edited, and the *Search version* row names the step that failed. A retry that succeeds writes a complete record.
- **A slow rollup check keeps the current mode.** A check that fails or times out rewrites nothing. Only a clear verdict (rollup missing, off, on another dataset, or behind) moves the searches to raw.
- **No false "no heartbeat" while the snapshot search fails.** If the last `pulse_state` run failed or is still running and there is no heartbeat to read, *Newest heartbeat* says *Not checked* and why. *Last pulse_state run* still reports the failure.
- **The upgrade banner counts what is really waiting.** Searches follow the Search deployment record. A clean review shows no search changes, and the pack line appears only when an installed pack is older.
- **The Schedules switch is visible.** It sits in the Search card's title row, with its label. The facts line under it wraps.
- **Open in Cribl** opens the notification targets page.
- **The app reports the version it ships.** A release used to record the previous version in its deployment records.

## [0.2.11] - 2026-11-23

### Added

- Added a Setup page centered on the worker-group fleet, with filtering,
  group selection, and an All/Pick source drawer.
- Added a single deployment plan that can apply Stream, Lake, and Search
  changes together after one confirmation.
- Added Standard, Hourly, and Economy Search load modes.
- Added incident lifecycle tracking, alert routing, recovery handling, and
  notification channels for Slack, Teams, PagerDuty, SNS, and webhooks.

### Fixed

- Made Search queries run against the configured Search org and handle empty
  roll-call results safely.
- Improved live Setup parity, deployment retries, stale-search handling, and
  README/install documentation.

