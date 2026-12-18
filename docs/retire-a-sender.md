# Retire a sender

**Retire…** tells Pulse that a sender is gone for good: decommissioned, replaced or renamed. Pulse stops expecting it now, instead of listing it as *not seen* for 30 days.

## What Retire… does

A retired sender is not counted, not listed and never alerted.

* **Not counted:** the next run leaves it out of the sender counts.
* **Not listed:** the pages hide it at once, because they read the overrides. The next run also drops it from the list of known senders, so the Once a day roll call does not list it.
* **Never alerted:** no missing alert or reminder is sent for it. If it had an open incident, the incident expires on the next ledger run, and the Incidents page shows the note of the retire, for example *Retired by alice.*

Retire is an override, like a mute or an acknowledgement. It is written to the Search lookup `pulse_overrides.csv` with the time the sender was last seen and a note that says who retired it.

## Where to find it

* **The sender page:** choose **Retire…** in the actions at the top of the page to retire that one sender.
* **The Not seen lists on Overview and Senders:** tick the senders you want to retire, then choose **Retire…** above the list. The button stays disabled until at least one sender is ticked.

## The confirmation

**Retire…** never writes anything on its own. It opens a confirmation Modal that names the senders and says what happens, for example:

> **Retire 3 senders?** Pulse stops expecting them now: no alert, not counted. If one sends again, it comes back as new.

Nothing is written until you choose **Retire** in the Modal. Close it to cancel. Pulse then reports whether the write succeeded.

## If a retired sender sends again

A retire covers only what the sender sent up to the moment it was retired. If the sender sends a heartbeat after that, it comes back as new: Pulse learns it again like any new sender, counts it and alerts on it. There is nothing to undo. The app removes the stale override the next time it writes the overrides.

## How long the override stays

The override has no end date. Once the sender has left the list of known senders it has nothing left to do, so the app removes retire overrides older than `ROLL_CALL_FORGET_D` days (30) the next time it writes the overrides.

## Demo mode

In demo mode **Retire…** writes nothing. The Modal opens and closes as usual, but no override is saved and the Search lookup is not changed.

## Related

* [Sender names](sender-names.md): **Retire old names** after a key change retires the old names the same way.
* [Policies](policies.md): mutes, acknowledgements and the other overrides.
* [Incident lifecycle](incidents.md): how incidents open, resolve and expire.
