# Choosing sender keys

The Sender keys step of Setup, and the Sender names page, show one row per Cribl source with the senders each key gives. This page explains how to read those rows and how to choose a key for each source.

## Listen mode

Listen mode is the 5-minute window in which the Pulse Stream pack measures every sender key on each source, on the events it really receives. Listen changes the Stream side of each chosen worker group only: it installs or upgrades the Pulse pack, creates the Lake dataset and the Pulse destination if they are missing, adds the Pulse route, sets the pack variables `PULSE_PROBE_UNTIL` and `PULSE_PROBE_RULES`, then commits and deploys the group. It installs no saved search, alert or roll call, so senders with bad names cannot raise alerts or break the daily count while you choose.

While the window is open, workers send extra `pulse.keyprobe` rows to the Pulse dataset. The window lasts 5 minutes. You can **extend** it by 10 minutes at a time, up to 60 minutes. Each extension changes a pack variable and commits and deploys the group again, so Pulse asks you to confirm it. Or you can let it **auto-stop**: the pack stops measuring by itself when the window ends, with no second deploy. You can close the tab. Pulse reads the results and suggests a key for each source. The Deploy step then writes the keys you chose to `PULSE_KEYS` and sets `PULSE_PROBE_UNTIL` back to `0`.

## Senders, churn, matched and the flags

Each key on a source has a row of counts:

* **senders**: how many distinct names the key gave in the window.
* **churn**: senders divided by the average number of distinct names per 60-second slot (`senders / perSlot`). A steady key names the same senders every minute, so its churn stays near 1. A key whose value keeps changing gives new names all the time, so its churn grows. The key is flagged **changing** when churn is 3 or more and the source was heard in at least 3 slots. Senders that send only every few minutes also raise churn in a short window, so while there are fewer than 10 slots Pulse says *Listen longer for a steadier verdict*.
* **matched**: the share of the source's events that the key gives a name for, from 0 to 1. A key that matches few events cannot name most senders.
* **ip** flag: at least half of the names are IP addresses.
* **port** flag: the names carry a port, such as `10.1.2.3:514`. Every new connection then counts as a new sender, and a source with a few hundred devices can show about 25,000 senders. Senders also seem to go missing whenever their port changes. A key with this flag is never recommended.
* **one-name** flag: every event gets the same name, over more than 1,000 events. It usually means the key names the whole source, not each sender.

Pulse preselects a key that matches at least 95 % of the events, is not changing, has no port and, unless it is today's key, is not one-name. Among those it prefers keys without the ip flag. If no key qualifies, nothing is preselected and Pulse suggests writing a rule in the Key Advisor. You always confirm, and only the Deploy step applies a key.

## Why a pack source can hide host

Many sources live in a pack of your own, the source's pack, not the Pulse pack. Events from such a source reach Pulse only after that pack's route pipeline has run and sent them on with *Send to Worker Group Routes*. That pipeline often parses or reshapes the event: it can drop or rename the `host` field, or rewrite `_raw` so the syslog header with the device name is gone. The capture you took on the source shows `host`, but the event Pulse receives no longer has it. Then the `host` key matches nothing, and the `auto` rule falls back to the sender **ip**.

That fallback is not a safe choice. On syslog sources the ip value can carry the connection's port, which gives one fake sender per connection: tens of thousands of senders instead of a few hundred, and senders that vanish when their port changes. That is why listen mode measures every key after the source pack, and why the table shows the port flag. Pick a key that the pack still sends on, or write a rule in the Key Advisor. Pulse does not change your source pack.

## Why captures are taken after the pack

Pulse takes its captures after the source pack has run, because that is the data your searches and alerts will see. A capture taken before the pack shows the raw event, which can have a `host` field that the pack removes later. The Source drawer shows both: the after-pack capture for the preview, and the before-pack capture to explain a mismatch.

## Measure keys for existing installs

If Pulse was installed before listen mode existed, its sender keys have not been measured. Open **Sender names** and choose **Measure keys (5 min)**. Pulse asks you to confirm the groups to measure. It then sets the two probe pack variables, `PULSE_PROBE_UNTIL` and `PULSE_PROBE_RULES`, on those groups and commits and deploys them, which opens the same 5-minute window, and opens the Sender keys table with the results. For those 5 minutes workers send extra rows, and keep up to 5 raw events per minute from each pack source in the Pulse dataset. Nothing else changes: your route and your current sender keys stay as they are. To change a source's key afterwards, use the Key Advisor on the Sender names page.
