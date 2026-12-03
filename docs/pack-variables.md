# Pack variables

These are the variables of the `cribl-pulse` Stream pack, version 1.4.0. Set them on the pack in Cribl. An upgrade resets them, and Deploy re-applies `PULSE_WORKER_GROUP` and `PULSE_KEYS`.

## Variables

| Variable | Values | Default | Purpose |
|---|---|---|---|
| `PULSE_WORKER_GROUP` | a worker group name | `default` | The group the heartbeat is labelled with. Deploy sets it to the group's name. |
| `PULSE_KEYS` | a JSON object, `{ "<input id>": "<key spec>" }` | `{}` | Maps a Cribl source (its input id, `type:id` or just `id`) to the way its sender name is read. Cribl sources not listed use `auto`. Set from **Sender names**. |
| `PULSE_WEAK_HOSTS` | a list of placeholder hosts, in lowercase | `localhost`, `localhost.localdomain`, `127.0.0.1`, `::1`, `unknown`, `-`, `none`, `null`, `undefined` | Host values that are skipped when reading `host`. |
| `PULSE_ASSET_CASE` | `keep`, `lower` or `short` | `keep` | `keep` as received, `lower` lowercase, `short` lowercase with the domain removed. |
| `PULSE_SOURCE_LABEL` | text | `(source)` | The name used when no rule finds a sender name: the Cribl source is then watched as one entity. This is the case for a `none` spec and for the last step of `auto`. |

## Key specs

The key specs for `PULSE_KEYS` are the ones in the pack README:

| Spec | Takes the sender name (`asset`) from |
|---|---|
| `host` | the `host` field |
| `field:<path>` | an event field, e.g. `field:host.name` |
| `json:<path>` | a path in `_raw` parsed as JSON |
| `syslog` | the hostname in an RFC 3164 / 5424 header |
| `csv:<n>` | column n (0-based) of `_raw` |
| `kv:<key>` | `key=value` or `key="value"` in `_raw` |
| `ip` | the source IP, port stripped, IPv6-safe |
| `source` | the `source` field |
| `regex:<pattern>` | the first capture group |
| `none` | no sender name: the source is one entity labelled `PULSE_SOURCE_LABEL` |

Chain fallbacks with ` | `, for example `kv:devname | ip`. `auto` tries host, common host fields, the syslog header, `kv:devname`, `kv:dvchost`, `ip`, then the source-level entity. The rule that matched is written to `asset_src`.

## Heartbeat fields

The heartbeat, `pulse.heartbeat`, is emitted once per (worker group, input, `asset`) every 60 s.

| Kind | Names |
|---|---|
| Fields | `_metric`, `_value` (events in the minute), `bytes`, `event_lag_s` |
| Dimensions | `worker_group`, `input`, `asset`, `asset_src`, `worker` |
