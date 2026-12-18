# Removing Pulse

Remove Pulse takes Pulse's own objects out of this Cribl environment: the Search saved searches, notifications and lookups, and the Stream route, pack and destination on each worker group. It does not touch your data. Use it when you no longer want Pulse running here, or before you reinstall it from scratch.

## Where the button is

Open **Settings → General** and scroll to the last section, **Remove Pulse**. Click **Remove Pulse…**. Opening the section reads nothing. The scan starts only when you click the button.

## What it removes

The confirmation shows a table with *Where* and *What is removed*, one row per object type with a count. Click *Review every object* to see each id. There are two parts, and both are ticked by default. You can untick one part, for example to keep the alerts while you re-deploy Stream.

**Search** (`default_search`), in this order:

1. A backup of the Search objects is taken first.
2. Every Pulse notification is deleted. This comes first, so no half-removed search can alert.
3. Every Pulse saved search is deleted.
4. The four Pulse lookups are deleted. This comes last, because the searches read them.
5. The Search deployment record is cleared.

**Stream**, one lane per worker group, in this order:

1. The `pulse_observer` route is removed from the group's routes. Every other route stays as it was, in the same order. The change is committed and deployed, and the data stops here.
2. The `cribl-pulse` pack is deleted from the group, unless another route or pipeline still uses it.
3. The Pulse destination is deleted, unless another route or output still sends to it. Only a Cribl Lake destination whose description starts with *Pulse heartbeat metrics* is treated as Pulse's.
4. The change is committed and deployed.
5. Pulse's own records for the group are cleared: the deployment, keys, key changes, key counts, known sources and known senders.

If a step fails, only that group stops. Use **Retry** or **Skip** on the failed row. A pack or destination that another route still uses is shown as *kept* with its reason, not as a failure.

## What is left in place

The confirmation lists these under *Left in place*. Remove Pulse never deletes them.

* **Lake datasets**: `pulse_metrics`, `pulse_metrics_5m` and their `_pq` copies. They hold data, and retention expires them.
* **Notification targets**: they are organisation-wide and can be shared with other apps or teams.
* **`pulse_*` ids that are not Pulse's**: for example, a saved search you named `pulse_my_report`. Only ids that match Pulse's own patterns are removed.
* **The Pulse app itself**, with its settings, backups, run history, inventory, overrides and maintenance windows.

An admin who wants to delete these by hand does it in the Cribl UI: datasets in Lake, notification targets in Search, and the app from the app list in Cribl.

## Undo

* **Search**: open **Backups…** in the Pulse app and restore the Search backup. It puts the saved searches, notifications and lookups back.
* **Stream**: Pulse does not undo the Stream removal. Deploy again from **Setup** to put the route, pack and destination back.

After a removal, Pulse shows the first-run setup state, because there are no deployment records. Deploying from Setup brings it back.

## Demo mode

Demo mode cannot run Remove Pulse. The button is shown, but *Remove* is disabled, as Deploy is in demo mode.

## Related

* [Data and storage](data-storage.md): what Pulse keeps in KV and in Lake.
* [Retire a sender](retire-a-sender.md): removing one sender without removing Pulse.
