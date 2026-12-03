# Incident lifecycle

Pulse opens an incident when a sender or a whole Cribl source goes missing and closes it when the data comes back. By default, a Cribl source incident means at least 3 watched senders on that Cribl source, and at least half of them, went silent at once: Pulse then sends one alert for the Cribl source instead of one per sender. Incidents are stored in the search results of two saved searches, not in lookups. The history of incidents is on the Incidents page.

![Incident lifecycle](images/06-incident-lifecycle.svg)

## Ledgers

- `pulse_ledger_asset` holds sender incidents. One row per incident, with `incident_id`, `opened_at`, `last_seen_at_open`, `notified_at`, `event`, `criticality`, `state` and the entity columns (`worker_group`, `input`, `asset`).
- `pulse_ledger_source` holds Cribl source incidents, with `asset` empty, `crit_min` and `teams` instead of `criticality` and `team`, and the counts `s_live` and `s_missing`.

## Events

Each ledger row has an `event`:

| Event | Meaning |
|---|---|
| `opened` | The entity is missing and eligible, and has no open incident. It is sent once. |
| `open` | An incident that was already notified and is still open. It is kept in the ledger and not sent again. |
| `reminder` | Sent every *Remind every* hours while the incident is still open. |
| `held` | Not sent: a new incident inside the sender's quiet period. Only when *Quiet period per sender* is above 0. |
| `resolved` | The entity is sending again (`ok` or `late`). It keeps the opener's `incident_id`. |
| `expired` | The entity left the 24 h tracking window, so Pulse stopped tracking it. It is sent like a resolve, with the same `incident_id`. |
| `none` | Nothing happened for this entity on this run. |

On the first run, senders that are already missing are written as `open` and nothing is sent, so installing Pulse does not set off an alert storm.

Opening is based on state, not on a time window. A run that starts late or is skipped still opens the incident on its next run.

## Incident ID

`incident_id` is `pulse:<kind>:<worker_group>:<input>:<asset>:<opened_at>`. For Cribl source incidents, `<kind>` is `source` and the sender part is empty.

`incident_id` uses the **received name**, not the display name. The received name is the key, so the ID stays the same when you rename a sender with a display name. The ID is stable from `opened` to `resolved` and is unique per incident. Receivers use it to thread or dedupe events.

Alerts show the sender as `<display> (<received>)`, for example `fw-paris-01 (192.0.2.10)`. When no display name is set, the received name is shown alone. The `incident_id` itself always carries the received name.

## Suppressions

Suppressions (acknowledged, muted, or a maintenance window) only gate **opening**. A suppression that starts after an incident is open does not close it. The incident stays open quietly, with no reminders while the sender is acked, muted or in maintenance, and it resolves normally when the data returns.

## Late or missing snapshots

A late, skipped or lagging state snapshot does not close anything. If a writer run finds no fresh `pulse_state` rows, it keeps every open incident as it was. It only retries events that were not delivered yet: no new `expired`, no `resolved`, and a new `incident_id` is never opened for an outage that is still going on.

## Delivery

Delivery is confirmed against the alert search's own results. The writer compares its ledger with the `(incident_id, event)` pairs that the alert search has delivered. An `opened` or `reminder` that was not delivered is sent again with the same `incident_id`. A `resolved` or `expired` that was not delivered is sent again on the next run.

Delivery is at least once, so a receiver may get the same event twice. Use `incident_id` and `event` to dedupe.

## Reminders and quiet periods

- **Remind every (hours)** sends a `reminder` every that many hours for an open incident. 0 turns reminders off.
- **Quiet period per sender (minutes)** stops a flapping sender from alerting on every flap. After a sender's `opened` is sent, a new incident for the same sender within that many minutes is written as `held` and not sent. When the quiet period is up and the sender is still missing, Pulse sends that incident's `opened`. Only `opened` starts a quiet period: `resolved`, `expired` and `reminder` events are always sent.

The quiet period applies to sender incidents only, and it is checked once per Search load cycle. *Economy · once a day* has no incident ledger, so the setting does nothing there.

## Pausing and resuming

- **Pausing alerting** (switching to Economy): open incidents are paused. No resolved notification is sent while in Economy.
- **Resuming alerting** (switching to Every 15 minutes, Every hour, or Every 5 minutes): senders missing now and seen in the last 24 hours are alerted once. Incidents that were still open before Economy resolve or expire.
