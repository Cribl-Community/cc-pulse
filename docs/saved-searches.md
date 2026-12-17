# Saved searches

Pulse runs scheduled searches in your Cribl environment. Each one is named `pulse_*` and has `keepLastN: 2`, so only the two latest job records are kept. The exception is the routing searches (`pulse_route_*`) on Every 15 minutes and Every hour. They keep 4 and 3, because each one checks its own past results so it never sends an alert twice. The load you pick sets how many runs there are:

| Load | Runs a day | Alert delay | Notes |
|---|---|---|---|
| Every 6 hours | 45 | about 8½ hours | Hourly rollup, the chain runs at 00:00, 06:00, 12:00 and 18:00 UTC |
| Once a day | 1 | none (no incident alerts) | One roll call, `pulse_roll_call`, at the time and in the time zone you choose, and a daily brief of missing senders ([not an alert](incidents.md#once-a-day-a-daily-brief-not-alerts)) |
| Every hour | 145 | about 2 hours | About one twelfth of Every 5 minutes |
| Every 15 minutes (recommended) | 600 | about 27 min | The same chain on a 15-minute cadence, 4 minutes between steps |
| Every 5 minutes (experimental) | 1,752 | about 11 min | Under *Advanced*; about 3× every 15 minutes |

The table below lists the seven searches of the 5-minute chain (the Every 5 minutes load). Their crons are the 5-minute ones.

| Search | Reads | Cron (UTC) | Offset |
|---|---|---|---|
| `pulse_state` | Heartbeats (`pulse_metrics`, `pulse_metrics_5m`) and three lookups: `pulse_maintenance`, `pulse_overrides`, `pulse_assets` | `*/5 * * * *` | 0 |
| `pulse_ledger_asset` | `$vt_results` of `pulse_state`, its own previous run and `pulse_alert_missing` | `2-59/5 * * * *` | 2 |
| `pulse_ledger_source` | `$vt_results` of `pulse_state`, its own previous run and `pulse_alert_source_down` | `2-59/5 * * * *` | 2 |
| `pulse_rollup` | Heartbeats (`pulse_metrics`) | `3-59/5 * * * *` | 3 |
| `pulse_alert_missing` | `$vt_results` of `pulse_ledger_asset` and of its own past runs, and the `pulse_names` lookup (display names) | `4-59/5 * * * *` | 4 |
| `pulse_alert_source_down` | `$vt_results` of `pulse_ledger_source` and of its own past runs | `4-59/5 * * * *` | 4 |
| `pulse_source_digest` | `$vt_results` of `pulse_state` | `7 * * * *` (hourly) | 7 |

* **The 5-minute cycle.** The searches run as a chain, each a couple of minutes after the one it reads, so it reads a finished run. `pulse_state` runs at minute 0, 5, 10, and so on. The two ledger writers run 2 minutes later and open, remind and resolve incidents from the `pulse_state` snapshot. The two alert searches run 2 minutes after the writers and send the ledger events they have not sent yet. `pulse_rollup` runs at minute 3 and writes the 5-minute rollup (`pulse_metrics_5m`); it never reads `$vt_results`. `pulse_source_digest` runs once an hour and reads the `pulse_state` snapshot.
* **Other refresh periods.** **Every hour** runs the six searches once an hour instead (`pulse_rollup` at :03, `pulse_state` at :05, the ledger writers at :15, the alert searches at :25, and the digest at minute 15 of the roll-call hour): 145 searches a day. **Every 15 minutes** runs the chain with `pulse_state` on `*/15`, the writers on `4-59/15`, `pulse_rollup` on `3-59/15`, the alert searches on `8-59/15`, and the digest at :07: 600 searches a day. **Every 6 hours** runs the chain four times a day with an hourly rollup: 45 searches a day. **Once a day** disables all seven and runs one search, `pulse_roll_call`, once a day at the time and in the time zone you choose. It reads the heartbeats, its own previous run and five lookups. Its notification is sent by a second search, `pulse_roll_call_notify`, which reads the roll call's result every hour for six hours after it and sends each run once. It suits fleets of up to 5,000 to 10,000 senders: its one search reads a day of heartbeats at once, and on a larger fleet it can run out of Search time and fail. Use Every hour or Every 15 minutes there.
* **What scans the dataset.** Only `pulse_state` and `pulse_rollup` scan the heartbeat dataset. The ledger writers, the alert searches and the digest read earlier results in `$vt_results`.
