# Changelog

All notable Pulse changes are documented here. The public repository and the
GitHub Release for each version carry the matching section.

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

