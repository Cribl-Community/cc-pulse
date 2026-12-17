# The Search chain and refresh period

Pulse runs its work as scheduled searches in Cribl Search. Each one is named `pulse_*` and has `keepLastN: 2`, so only the two latest job records are kept. The exception is the routing searches (`pulse_route_*`) on Every 15 minutes and Every hour. They keep 4 and 3, because each one checks its own past results so it never sends an alert twice.

![The Cribl Search chain on the Every 15 minutes load](images/05-search-chain.svg)

## Refresh period

**Refresh period** (Settings → Setup → Search) sets how often Cribl Search runs Pulse's saved searches. Five periods exist, shortest first. Pulse recommends one from the senders it found while listening; the sender volume doesn't change the cost, and Once a day is never recommended. **Every 6 hours** runs the chain at 00:00, 06:00, 12:00 and 18:00 UTC, with an hourly rollup: 45 searches a day. **Once a day** runs one roll call a day at the time and in the time zone you choose (who is reporting, who is missing), with no incident alerts; it carries its result forward between runs, and the history charts read raw data on demand instead of running on every tick. It suits fleets of up to 5,000 to 10,000 senders: its one search reads a day of heartbeats at once, and on a larger fleet it can run out of Search time and fail. Use Every hour or Every 15 minutes there. **Every hour** runs 145 searches a day and alerts within about 2 hours after a sender goes silent. **Every 15 minutes (recommended)** runs 600 searches a day and alerts about 27 minutes after. **Every 5 minutes (experimental)** runs 1,752 searches a day, about 3× every 15 minutes, and alerts about 11 minutes after; it sits under *Advanced*, you tick *I understand every 5 minutes is experimental* to choose it, and an install already on it sees a switch prompt in Settings → Setup → Search. Cribl Search is shared by everyone on the org: when it is busy, Pulse's searches start late and alerts arrive later than the schedule says, so 5 minutes is for short tests on a small fleet, not for production. The heartbeat follows the refresh period: 60 seconds on Every 5 minutes and Every 15 minutes, 900 seconds on Every hour, and 3,600 seconds on Every 6 hours and Once a day (see [Refresh period and accuracy](#refresh-period-and-accuracy)). A slower heartbeat changes no worker CPU or memory and only saves a little Lake storage, while the Search runs are where the cost is. Picking a period writes nothing to Cribl until you deploy from Setup; until then Cribl Search keeps the schedule it has. Searches that a period does not use are disabled, never deleted.

| Load | Searches a day | Alert delay | Notes |
|---|---|---|---|
| Every 6 hours | 45 | about 8½ hours | Hourly rollup, the chain at 00:00, 06:00, 12:00 and 18:00 UTC |
| Once a day | 1 | none (no incident alerts) | One roll call, `pulse_roll_call`, at the time and in the time zone you choose, and a daily brief of missing senders ([not an alert](incidents.md#once-a-day-a-daily-brief-not-alerts)) |
| Every hour | 145 | about 2 hours | About a quarter of Every 15 minutes |
| Every 15 minutes (recommended) | 600 | about 27 min | The same chain on a 15-minute cadence, 4 minutes between steps |
| Every 5 minutes (experimental) | 1,752 | about 11 min | Under *Advanced*; about 3× every 15 minutes |

## Refresh period and accuracy

Each refresh period has one accuracy. It sets how often a sender's heartbeat is written (`PULSE_HB_PERIOD_S`) and the size of the rollup bucket, so it also sets how exactly Pulse can say when a sender stopped:

| Refresh period | Accuracy | Heartbeat period | Rollup | What Pulse tells you |
|---|---|---|---|---|
| Every 5 minutes (experimental), Every 15 minutes | To the minute | 60 s | `${dataset}_5m` | when a sender stopped, to the minute; gaps of 2 minutes and more |
| Every hour | To the quarter hour | 900 s (15 min) | `${dataset}_15m` | when it stopped, to the quarter hour |
| Every 6 hours | To the hour | 3,600 s (1 h) | `${dataset}_1h` | when it stopped, to the hour |
| Once a day | To the hour, checked once a day | 3,600 s (1 h) | none (the roll call reads raw data) | when it stopped, to the hour |

**Accuracy per group.** Settings → Data has an *Accuracy* setting for each worker group. *Follow the refresh period* is the default. You can make a group coarser (To the quarter hour, To the hour), never finer, because a finer rollup would throw the detail away. The deploy plan writes the heartbeat period for each group, with a confirmation first. Pulse recommends a coarser group when the senders don't fit the refresh period, and names the group.

**Counts lag one period.** A sender's count (events and bytes) arrives on its next heartbeat, so the volume chart on the sender page is one period late. The last period's count before a sender stops is lost. The page says *counted every 15 minutes* or *counted every hour* when the period is longer than a minute.

**A switch restarts the count.** When you change the refresh period, or a group's accuracy, Pulse does not copy the old data into the new rollup. It counts again from the time of the switch. The confirmation says so and shows when the restart ends. For 24 hours after the switch a banner on the Overview, Senders and Incidents pages says Pulse is restarting its count and until when. Searches look only at data from the switch onward, so history before it is not read. Open incidents stay open until the count catches up: while the restart lasts, the incident ledgers and the long-silence alert do not expire or drop an incident because its sender is not in the new count yet. Normal expiry resumes once the restart window is cleared, 26 hours after the switch.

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
* **Other refresh periods.** **Every hour** runs the six searches once an hour instead (`pulse_rollup` at :03, `pulse_state` at :05, the ledger writers at :15, the alert searches at :25, and the digest at minute 15 of the roll-call hour). **Every 15 minutes** runs the chain with `pulse_state` on `*/15`, the writers on `4-59/15`, `pulse_rollup` on `3-59/15`, the alert searches on `8-59/15`, and the digest at :07. **Every 6 hours** runs the chain four times a day: 45 searches a day. **Once a day** disables all seven and runs one search, `pulse_roll_call`, once a day at the time and in the time zone you choose.
* **Maintenance windows.** `pulse_state` checks every maintenance window in one lookup. When windows overlap, a Cribl source window wins over a group window, which wins over a fleet window.
* **What scans the dataset.** Only `pulse_state` and `pulse_rollup` scan the heartbeat dataset. The ledger writers, the alert searches and the digest read earlier results in `$vt_results`.
* **Compute now.** The app does not recompute the state on its own. When the snapshot is missing or too old, the Overview shows a *Snapshot not used* warning. Use **Compute now** there to run the state computation once.

## Changing the load

Changing the refresh period is make-before-break: the new schedules are turned on before the old ones are turned off. Switching to Once a day pauses open incidents: no resolved notification is sent while on Once a day, and PagerDuty incidents stay open until you switch back or resolve them there. Resuming alerting (Once a day to any other period) alerts once for each sender that is missing now and was seen in the last 24 hours.
