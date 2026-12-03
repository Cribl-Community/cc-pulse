# Alert payload and PagerDuty

This page describes the JSON that Pulse sends to generic webhook and Teams targets, and how the PagerDuty Events v2 preset closes its own incidents. Channel setup is on the [Notification channels](channels.md) page, and which alerts reach which channel is on [Alert routing](routing.md).

## Pulse alert event v1 (webhook payload)

Webhook targets receive a JSON object as the message body. Map these keys in your receiver. The message is at most 1,000 characters.

```json
{"source":"pulse","v":1,"kind":"missing","state":"firing","event":"opened",
 "incident_id":"pulse:asset:wg-prod:in_syslog:fw01:1763459280","severity":"critical",
 "asset":"Paris edge firewall (fw01)","input":"in_syslog","worker_group":"wg-prod","criticality":1,"team":"network",
 "silent_min":12,"tolerance_s":300,"n_alerts":3,"others":"web02,web03",
 "summary":"P1 network: Paris edge firewall (fw01) stopped sending to in_syslog (wg-prod)","url":"https://example.cribl.cloud/search/jobs","at":"2026-11-18T10:00:00Z"}
```

| Field | Type | Description |
|---|---|---|
| `source` | string | Always `"pulse"`. |
| `v` | number | Contract version. `1` in this release. |
| `kind` | string | `missing`, `source_down` or `digest`. |
| `state` | string | `firing` for `opened` and `reminder` events, `resolved` for `resolved` and `expired` events. Not sent for `digest`. |
| `event` | string | `opened`, `reminder`, `resolved` or `expired`. See [Incident lifecycle](incidents.md). Not sent for `digest`. |
| `incident_id` | string | The incident this event belongs to. It stays the same from `opened` to `resolved`, so a receiver can use it to deduplicate. Not sent for `digest`. |
| `severity` | string | `critical`, `error`, `warning` or `info`, from criticality (P1 to P4). A route's *Severity* setting applies to PagerDuty only. |
| `asset` | string | The sender, as Pulse shows it: the received name, or `<display> (<received>)` when the sender has a display name. Empty for `source_down` and `digest`. |
| `input` | string | The Cribl source the alert is about. |
| `worker_group` | string | The worker group that the Cribl source belongs to. |
| `criticality` | number or null | Criticality from 1 (highest) to 4. `null` when unknown. |
| `team` | string | The owning team. |
| `silent_min` | number or null | Minutes since the sender last reported. `null` for grouped kinds. |
| `tolerance_s` | number or null | The silence tolerance in seconds. `null` for grouped kinds. |
| `n_alerts` | number | How many alerts this run produced. |
| `others` | string | Other senders in the same alert, comma-separated and cut to 160 characters. For `missing`, up to 9 other silent senders. Empty when there are none. |
| `summary` | string | The one-line human summary. |
| `url` | string | Link to the Search results for this run. |
| `at` | string | Time of the event, in ISO 8601 UTC. |

## PagerDuty auto-resolve

The **PagerDuty (Events v2, auto-resolve)** preset sends events to `https://events.pagerduty.com/v2/enqueue`. It sends `event_action: trigger` for `opened` and `reminder` events and `event_action: resolve` for `resolved` and `expired` events. It uses `dedup_key = incident_id`, so PagerDuty closes the incident it opened without anyone closing it by hand. Use this preset in place of the plain PagerDuty preset if you want incidents to close themselves.

The plain PagerDuty preset (`pager_duty`) cannot resolve an incident, so it only receives `opened` and `reminder` events. Pulse never sends it `resolved` or `expired` events, even when *Send recovery notifications* is on, because PagerDuty would open each one as a new incident. The other targets on the same route still receive recoveries.
