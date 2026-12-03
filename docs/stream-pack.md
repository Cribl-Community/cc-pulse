# The Stream pack

The `cribl-pulse` Stream pack is the part of Pulse that runs in your worker groups. For every event it sees, it produces at most one heartbeat metric, `pulse.heartbeat`, per Cribl source (`input`) and sender each 60 seconds. The pack is installed by Pulse and is version **1.4.0**.

![What the cribl-pulse Stream pack does to each event](images/02-stream-pack.svg)

## What it emits

Each heartbeat is a metric with these fields:

* `_metric` is `pulse.heartbeat` and `_value` is the number of events in the minute.
* `bytes` and `event_lag_s` describe the volume and the delay.
* Dimensions: `worker_group`, `input`, `asset`, `asset_src` (the rule that named the sender), and `worker`.

Your original events are not changed or removed. The pack works on a copy, and the metric is sent to the Lake.

## The three functions

The heartbeat pipeline, `pulse_heartbeat`, has three functions after the comment:

1. **Code** works out the sender name. It applies the key spec set for the Cribl source in `PULSE_KEYS`, or `auto` when none is set, and writes the rule to `asset_src`.
2. **Suppress** keeps one event per Cribl source and sender every 60 seconds. The rest are counted, not sent.
3. **Eval** builds the metric-shaped heartbeat from the event that was kept, using the count from Suppress.

The route that feeds the pipeline sits at the top of the table with *final* turned off, so your existing routes still receive every event. Its filter matches the Cribl sources you watch. When you watch them all, it skips the Cribl internal inputs.

## Variables

Set these on the pack, or let the Pulse app set them at deploy time.

| Variable | Default | What it does |
|---|---|---|
| `PULSE_WORKER_GROUP` | `default` | Stamped as `worker_group` on every heartbeat |
| `PULSE_KEYS` | `{}` | Maps a Cribl source to a key spec, such as `syslog`, `csv:2`, `kv:devname` or `kv:devname \| ip`. Cribl sources not listed use `auto` |
| `PULSE_WEAK_HOSTS` | localhost, `unknown`, `-` and similar | Host values that identify nothing; the resolver skips them |
| `PULSE_ASSET_CASE` | `keep` | `keep` as received, `lower`, or `short` (lowercase, domain removed) |
| `PULSE_SOURCE_LABEL` | `(source)` | Name used when no rule identifies a sender; the Cribl source is then one entity |

Key specs include `host`, `field:<path>`, `json:<path>`, `syslog`, `csv:<n>`, `kv:<key>`, `ip`, `source`, `regex:<pattern>` and `none`. With `auto`, the pack tries the host field, common host fields, the syslog header, `kv:devname`, `kv:dvchost`, the source IP, and finally the source-level entity.

## Samples and live capture

Version 1.4.0 does not attach raw samples to the heartbeat. The Key Advisor in the Pulse app uses a **live capture** from the Cribl group instead: a short, on-demand sample of raw events that you start from the app.

### Groups still on 1.3.0

If a worker group has not been upgraded, its pack is still 1.3.0. That version adds a second suppress, controlled by the `PULSE_SAMPLE` setting, which marks the first 3 heartbeats of each Cribl source's 15-minute window and adds `raw_sample`, `fields_json` and `src_ip` to those events only. The other heartbeats are the same as in 1.4.0. Upgrade the group to stop the extra fields.
