# The Search chain and search load

Pulse runs its work as scheduled searches in Cribl Search. Each one is named `pulse_*` and has `keepLastN: 2`, so only the two latest job records are kept. The exception is the routing searches (`pulse_route_*`) on Every 15 minutes and Every hour. They keep 4 and 3, because each one checks its own past results so it never sends an alert twice.

![The Cribl Search chain on the Every 15 minutes load](images/05-search-chain.svg)

## Search load

**Search load** (Settings → Setup → Search) sets how often Cribl Search runs Pulse's saved searches. Four loads exist, lightest first. **Economy · once a day** runs one roll call a day at the time and in the time zone you choose (who is reporting, who is missing), with no incident alerts; it carries its result forward between runs, and the history charts read raw data on demand instead of running on every tick. It suits fleets of up to 5,000 to 10,000 senders: its one search reads a day of heartbeats at once, and on a larger fleet it can run out of Search time and fail. Use Every hour or Every 15 minutes there. **Every hour** runs 145 searches a day and alerts about 90 minutes after a sender goes silent. **Every 15 minutes (recommended)** runs 600 searches a day and alerts about 27 minutes after. **Every 5 minutes (experimental)** runs 1,752 searches a day, about 3× every 15 minutes, and alerts about 11 minutes after; it sits under *Advanced*, you tick *I understand every 5 minutes is experimental* to choose it, and an install already on it sees a switch prompt in Settings → Setup → Search. Cribl Search is shared by everyone on the org: when it is busy, Pulse's searches start late and alerts arrive later than the schedule says, so 5 minutes is for short tests on a small fleet, not for production. The heartbeat stays at 60 seconds on purpose: a slower heartbeat changes no worker CPU or memory and only saves a little Lake storage, while the Search runs are where the cost is, so the load is what changes. Picking a load writes nothing to Cribl until you deploy from Setup; until then Cribl Search keeps the schedule it has. Searches that a load does not use are disabled, never deleted.

| Load | Searches a day | Alert delay | Notes |
|---|---|---|---|
| Economy · once a day | 1 | none (no incident alerts) | One roll call, `pulse_roll_call`, at the time and in the time zone you choose |
| Every hour | 145 | about 90 min | About a quarter of Every 15 minutes |
| Every 15 minutes (recommended) | 600 | about 27 min | The same chain on a 15-minute cadence, 4 minutes between steps |
| Every 5 minutes (experimental) | 1,752 | about 11 min | Under *Advanced*; about 3× every 15 minutes |

## The 5-minute chain

The table lists the seven searches of the 5-minute chain. The other loads use the same names with different crons.

| Search | Reads | Cron (UTC) | Offset |
|---|---|---|---|
| `pulse_state` | Heartbeats (`pulse_metrics`, `pulse_metrics_5m`) and 3 lookups: `pulse_overrides`, `pulse_assets` and `pulse_maintenance` | `*/5 * * * *` | 0 |
| `pulse_ledger_asset` | `$vt_results` of `pulse_state`, its own previous run and `pulse_alert_missing` | `2-59/5 * * * *` | 2 |
| `pulse_ledger_source` | `$vt_results` of `pulse_state`, its own previous run and `pulse_alert_source_down` | `2-59/5 * * * *` | 2 |
| `pulse_rollup` | Heartbeats (`pulse_metrics`) | `3-59/5 * * * *` | 3 |
| `pulse_alert_missing` | `$vt_results` of `pulse_ledger_asset` and its own past runs, and the `pulse_names` lookup for the alert label | `4-59/5 * * * *` | 4 |
| `pulse_alert_source_down` | `$vt_results` of `pulse_ledger_source` and its own past runs | `4-59/5 * * * *` | 4 |
| `pulse_source_digest` | `$vt_results` of `pulse_state` | `7 * * * *` (hourly) | 7 |

* **The 5-minute cycle.** The searches run as a chain, each a couple of minutes after the one it reads, so it reads a finished run. `pulse_state` runs at minute 0, 5, 10, and so on. The two ledger writers run 2 minutes later and open, remind and resolve incidents from the `pulse_state` snapshot. The two alert searches run 2 minutes after the writers and send the ledger events they have not sent yet. `pulse_rollup` runs at minute 3 and writes the 5-minute rollup (`pulse_metrics_5m`); it never reads `$vt_results`. `pulse_source_digest` runs once an hour and reads the `pulse_state` snapshot.
* **Other loads.** **Every hour** runs the six searches once an hour instead (`pulse_rollup` at :03, `pulse_state` at :05, the ledger writers at :15, the alert searches at :25, and the digest at minute 15 of the roll-call hour). **Every 15 minutes** runs the chain with `pulse_state` on `*/15`, the writers on `4-59/15`, `pulse_rollup` on `3-59/15`, the alert searches on `8-59/15`, and the digest at :07. **Economy · once a day** disables all seven and runs one search, `pulse_roll_call`, once a day at the time and in the time zone you choose.
* **Maintenance windows.** `pulse_state` checks every maintenance window in one lookup. When windows overlap, a Cribl source window wins over a group window, which wins over a fleet window.
* **What scans the dataset.** Only `pulse_state` and `pulse_rollup` scan the heartbeat dataset. The ledger writers, the alert searches and the digest read earlier results in `$vt_results`.
* **Compute now.** The app does not recompute the state on its own. When the snapshot is missing or too old, the Overview shows a *Snapshot not used* warning. Use **Compute now** there to run the state computation once.

## Changing the load

Changing the search load is make-before-break: the new schedules are turned on before the old ones are turned off. Switching to Economy pauses open incidents: no resolved notification is sent while in Economy, and PagerDuty incidents stay open until you switch back or resolve them there. Resuming alerting (Economy to any other load) alerts once for each sender that is missing now and was seen in the last 24 hours.
