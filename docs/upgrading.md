# Upgrading Pulse

**The popup.** When a newer Pulse is listed in the Cribl Marketplace, a small popup appears in the bottom-right corner with **Open Apps to update** and **What's new**. Pulse checks the Marketplace listing about 5 seconds after it loads and then every 6 hours. Click **Later** to hide it for this visit. Until Pulse is listed in the Marketplace, the popup stays silent.

**Who upgrades.** An Organization administrator upgrades Pulse in Cribl: **Apps → Installed → ⋯ → Upgrade**. Pulse does not upgrade itself.

**Nothing in Cribl changes until you deploy.** An upgrade replaces the app code only. Saved searches, notifications, lookups and Stream packs keep their current state. The version line in Setup shows the installed Pulse version. When the release changes something in Cribl, an upgrade banner appears on Overview and Setup and says what will change. Click **Review changes** to see those changes, then deploy from Setup.

## Review changes

**Review changes** opens the *What this deploy changes* drawer. It has up to four sections, and empty sections are hidden:

* **Your setting changes:** settings you changed that differ from what is deployed now (for example, a load or a route).
* **From the upgrade** (titled with the two versions, for example *From the upgrade 0.2.24 → 0.2.25*): the release summary, and the saved searches, notifications, lookups and Stream pack changes that come with the new version.
* **Edited in Cribl:** objects that were changed in Cribl Search since Pulse deployed them. For each one, choose **Overwrite (backup kept)**, the default, or **Keep mine**. **Keep mine** leaves that object as it is and marks its row *kept, not upgraded*. The choice lasts for this visit only.
* **Edited on worker groups:** if you edited the Pulse pack on a Stream worker group, Pulse keeps that edited pack and does not upgrade it. The group row shows `edited on the group` and `pack kept (edited)`. To replace your edits with the shipped pack, open the group's ⋯ menu and choose **Replace edits and upgrade the pack…**. The confirmation lists the edits that will be lost. Before the pack is replaced, Pulse saves the group's current pack export as a backup.

The deploy confirmation repeats these changes in its *What changes* column before anything is written.

## Backups

Before Pulse overwrites anything in Cribl Search, it saves what it is about to change. Backups are kept in **5 rotating slots**. When all 5 slots are full, the oldest one is overwritten. Pulse never deletes a backup.

To see the slots, open Setup, choose ⋯ on the **Cribl Search alerts** card, and choose **Backups…**. Each row shows when it was saved, the Pulse version, the load and what it holds. **Restore…** writes the slot back after a confirmation that names the saved searches, notifications and lookups it will overwrite. Restoring affects Search only. It does not touch Stream.

Stream keeps its own commit history, so each Stream group's previous commit is still available in Stream. The confirmation shows the commit before the deploy.

## Safe load switches

Changing the refresh period (for example, Every 15 minutes to Once a day) is make-before-break:

* Pulse writes the new load's searches first, then turns off the old load's searches. If a step fails in between, both loads stay on, and Setup says so with a **Retry** button. Pulse never leaves you with no schedule running.
* **Prime the rollup** is a separate, announced step when the rollup has no buckets yet. It runs after the new schedules are on and reads the last hour of raw heartbeats (one-off). **Skip** is allowed: the rollup then fills itself over the lookback, and alerts start once its history is 24 h old; until then, history reads that need an older window may use raw data. A failed or skipped prime does not fail the switch.
* **Resuming alerting** (Once a day to Every 15 minutes, Every hour, or Every 5 minutes): senders missing now and seen in the last 24 hours are alerted once. Incidents that were still open before Once a day resolve or expire.
* **Pausing alerting** (switching to Once a day): open incidents are paused. No resolved notification is sent while on Once a day, and PagerDuty incidents stay open until you switch back or resolve them there. The confirmation shows how many incidents are open.
