# Choosing sender keys

The Sender keys step of Setup, and the Sender names page, show one row per Cribl source with the senders each key gives. This page explains how to read those rows and how to choose a key for each source.

## Listen mode

Listen mode is the 5-minute window in which the Pulse Stream pack measures every sender key on each source, on the events it really receives. Listen changes the Stream side of each chosen worker group only: it installs or upgrades the Pulse pack, creates the Lake dataset and the Pulse destination if they are missing, adds the Pulse route, sets the pack variables `PULSE_PROBE_UNTIL` and `PULSE_PROBE_RULES`, then commits and deploys the group. It installs no saved search, alert or roll call, so senders with bad names cannot raise alerts or break the daily count while you choose.

While the window is open, workers send extra `pulse.keyprobe` rows to the Pulse dataset. The window lasts 5 minutes. You can **extend** it by 10 minutes at a time, up to 60 minutes. Each extension changes a pack variable and commits and deploys the group again, so Pulse asks you to confirm it. Or you can let it **auto-stop**: the pack stops measuring by itself when the window ends, with no second deploy. You can close the tab. Pulse reads the results and suggests a key for each source. The Deploy step then writes the keys you chose to `PULSE_KEYS` and sets `PULSE_PROBE_UNTIL` back to `0`.

If a source was heard for fewer than 10 minutes, its own table shows a warning: *Heard for K minute(s) only. Senders that speak every few minutes look like they change in a short window.* with **Listen 10 min more…**, which takes you back to the Listen step and asks you to confirm. The warning is per source, and the other sources are not affected.

## What each table shows

Each source has a verdict line above its table:

* **Recommended:** *Recommended: `<key>`. It names N % of events with M names, and the same names come back every minute.* The last clause appears only when the names do not change.
* **None recommended:** the first rule that the best key fails, with its numbers, then *Write a rule for this source…*. The four reasons no key is recommended are: under 95 % of events named; names that change; a port carried in the name; and one name for every event.

Each key is one row in the table, with these columns:

* **Names it found**: the top names for the key, for example `pan-fw-01`, and *+ N more* when there are more names than the ones shown. Pulse reads the names on the first read and each time you choose **Refresh**. The automatic update every minute keeps the names from the last read.
* **Events named**: a bar and the percentage of events the key names. The bar turns warning-coloured under 95 %.
* **Each minute**: with one name, *heard in K of M min*. With several, *≈ P of S names*: the typical number of names per minute against the total.
* **Notes**: *used today*, *Recommended*, *IP address*, *carries a port*, *names change*.

Keys that found no name in the source are not in the table. They appear on one line: *N other keys found no name in this source: the first 6, and M more*. That line expands in place and is not selectable. The key used today stays in the table even when it names nothing, so you can see that it names nothing.

The summary line reads *N senders across M sources after your choice (today's keys: B)*.

## Sample events

Under each table, **Sample events for `<key>`** shows up to 3 events the key names and up to 3 it does not. The two columns are headed *Named · N of M in this sample* and *No name · …*, and the part of each event the key reads is highlighted. The panel is open by default on a source with no recommendation. It takes its sample when you open it; **Capture again** takes a new one. Pulse never takes a sample on its timer.

An event with no name gets a reason when Pulse can tell why:

* *No syslog header: the event starts with `<first 20 characters>`*, when the event has no `<PRI>` and no `Mmm dd hh:mm:ss` header.
* *No field `X`*, for a key that reads field `X`.
* *No `X=` in the event*, for a key that reads `X=value` text.
* *Not JSON*, or *No `X` in the JSON*, for a key that reads JSON.
* *`<value>` is on the weak-name list*, when the name is one Pulse ignores.

When Pulse cannot tell why, it shows no reason. It does not guess.

## Senders, churn and the flags

How Pulse counts the keys: it counts the distinct names each key gives over the listen window, and it measures these internal values for each key:

* **senders**: how many distinct names the key gave in the window.
* **churn**: senders divided by perSlot (`senders / perSlot`), where perSlot is the average number of distinct names in each 60-second slot. A steady key names the same senders every minute, so its churn stays near 1. A key whose value keeps changing gives new names all the time, so its churn grows. The key is flagged **changing** when churn is 3 or more and the source was heard in at least 3 slots. Senders that send only every few minutes also raise churn in a short window, so while a source has fewer than 10 slots its table shows *Heard for K minute(s) only* (see above).
* **matched**: the share of the source's events the key names, from 0 to 1. A key that matches few events cannot name most senders.
* **ip** flag: at least half of the names are IP addresses.
* **port** flag: the names carry a port, such as `10.1.2.3:514`. Every new connection then counts as a new sender, and a source with a few hundred devices can show about 25,000 senders. Senders also seem to go missing whenever their port changes. A key with this flag is never recommended.
* **one-name** flag: every event gets the same name, over more than 1,000 events. It usually means the key names the whole source, not each sender.

Pulse preselects a key that names at least 95 % of the events, is not changing, has no port and, unless it is today's key, is not one-name. Among those it prefers keys without the ip flag. If no key qualifies, nothing is preselected and Pulse suggests writing a rule in the Key Advisor. You always confirm, and only the Deploy step applies a key.

## Why a pack source can hide host

Many sources live in a pack of your own, the source's pack, not the Pulse pack. Events from such a source reach Pulse only after that pack's route pipeline has run and sent them on with *Send to Worker Group Routes*. That pipeline often parses or reshapes the event: it can drop or rename the `host` field, or rewrite `_raw` so the syslog header with the device name is gone. The capture you took on the source shows `host`, but the event Pulse receives no longer has it. Then the `host` key matches nothing, and the `auto` rule falls back to the sender **ip**.

That fallback is not a safe choice. On syslog sources the ip value can carry the connection's port, which gives one fake sender per connection: tens of thousands of senders instead of a few hundred, and senders that vanish when their port changes. That is why listen mode measures every key after the source pack, and why the table shows the port flag. Pick a key that the pack still sends on, or write a rule in the Key Advisor. Pulse does not change your source pack.

## Why captures are taken after the pack

Pulse takes its captures after the source pack has run, because that is the data your searches and alerts will see. A capture taken before the pack shows the raw event, which can have a `host` field that the pack removes later. The Source drawer shows both: the after-pack capture for the preview, and the before-pack capture to explain a mismatch. Cribl has no capture point at the Pulse route itself, so the after-pack capture is taken at *Before post-processing pipeline*: if a group route after Pulse runs a pipeline that changes the event, the preview shows that change too. When the capture finds nothing, the drawer shows the samples Measure keys stored instead.

## Measure keys for existing installs

If Pulse was installed before listen mode existed, its sender keys have not been measured. Open **Sender names** and choose **Measure keys (5 min)**. Pulse asks you to confirm the groups to measure. It then sets the two probe pack variables, `PULSE_PROBE_UNTIL` and `PULSE_PROBE_RULES`, on those groups and commits and deploys them, which opens the same 5-minute window, and opens the Sender keys table with the results. For those 5 minutes workers send extra rows, and keep up to 5 raw events per minute from each pack source in the Pulse dataset. Nothing else changes: your route and your current sender keys stay as they are. To change a source's key afterwards, use the Key Advisor on the Sender names page.

## Writing a rule in Setup (step 3)

When no key is recommended for a source, or none of the keys fits, use **Write a rule for this source…** on that source's row in step 3 (Sender keys). It opens the drawer for that source, which holds the same Key Advisor as the Sender names page: the capture, the probe samples, the chips, *Which rule finds …?*, the rule box and the names preview.

* **Use this rule** picks the rule for the source. The pick is only recorded in the table at first: the table shows it as the pick, with *Not measured yet* until the probe has measured it. The pick is applied at **Deploy in step 5**, the same as a key you choose from the table. Nothing is written to the group until you Deploy.
* While the listen window is open, the probe measures the rule from the next minute on, so the rule's names appear in the table as the minutes pass. If the window has already ended, the drawer says *Listen again to measure this rule.*
* A rule that has not been measured yet shows *Not measured yet* in the names column, with no bar and no per-minute figure. **Listen 10 min more** measures it too, because the extension carries the rules you wrote.
* **Open in Sender names** opens the full Key Advisor for that source on the Sender names page, with the same source selected.

## Key totals and pack 1.6.0

The summary of the sender keys counts events through the Pulse pack's `pulse.keytotal` events. Pack 1.6.0 emits one `pulse.keytotal` count for every event the probe sees, so the totals in step 2 and step 3 do not depend on how often the worker heartbeat runs. Earlier packs counted heartbeat samples, so a group whose heartbeat is every 60 min sees fewer events than it heard.

Groups still on pack 1.5.0 show an approximate-counts note: *Counts on `<group>` are approximate: its heartbeat is every N min, so Pulse sees fewer events than it heard.* The note appears when the heartbeat period is above 60 s. Listening again installs pack 1.6.0 on that group, which counts every event, and the note goes away after the next listen.
