# Notification channels

Pulse sends alerts to **Cribl notification targets**, the same targets Stream, Edge, Search, Monitors and Insights use. Each Cribl notification has exactly one target, so one failing channel can't silence the others. The targets you switch on in *Settings → Setup → Search → Channels* are set on separate notifications, one per target.

## Presets

Add a channel from *Settings → Setup → Search → Channels → Add channel*. Pulse offers five presets:

| Preset | Cribl type | What you enter |
|---|---|---|
| **Slack** | `slack` | An incoming webhook URL. The channel is fixed by the webhook. |
| **Microsoft Teams** | `webhook` (custom format) | A Workflows webhook URL. Pulse wraps the message in an Adaptive Card. |
| **PagerDuty** | `pager_duty` | A routing (integration) key and a default severity. |
| **PagerDuty (Events v2, auto-resolve)** | `webhook` (custom format) | A routing key. Resolved and expired incidents close the PagerDuty incident on their own. See [PagerDuty auto-resolve](alert-payload.md#pagerduty-auto-resolve). |
| **Webhook** | `webhook` (NDJSON, `POST`) | A URL and an auth method: none, bearer token or basic (username and password). |

**Email** is not a target Pulse creates. When the org has Cribl's `system_email` target, **Email** is the first choice in *Add a channel*, and Setup's *Before you deploy* card has *Email me…*. Enter recipients and save. Alerts then also go out through `system_email`. An org without that target sees Email disabled, with a link to Cribl's notification targets.

**AWS SNS** is listed in the create menu but is not created by Pulse. It needs AWS authentication choices (role, region, FIFO group), so the menu links to Cribl. See [AWS SNS](#aws-sns).

## Create only, with `pulse_` IDs

Pulse can only create targets. Every target it creates has an ID that starts with `pulse_`, for example `pulse_slack_ops`. Pulse never edits or deletes a target, so it cannot change a PagerDuty service or the built-in `system_email` target.

To edit or delete a channel, go to **Cribl → Settings → Notification targets**. Each row in the Channels table links there.

## Secrets

Pulse sends the URL, routing key or token once, when you click Create, and the request goes straight to Cribl. Cribl stores and encrypts it. Pulse does not store secrets: they are not written to app settings or to the app KV store, and they are cleared when the modal closes.

## Send test

*Send test* checks that a channel delivers:

1. Pulse creates or updates one saved search, `pulse_notify_test`, that prints a test message and is scheduled for the next whole minute (UTC). It sends to the chosen target through `pulse_notify_test_notification`.
2. Pulse watches the target's sent and error counts for up to 3 minutes.
3. Pulse shows the result: **Delivered**, **Failed (n errors)**, or **No answer yet, check the channel**.
4. Afterwards, Pulse disables `pulse_notify_test`, so it does not fire again.

Send test uses only the saved search and notification permissions that Pulse already has.

## AWS SNS

Create AWS SNS targets in Cribl, under **Settings → Notification targets**. Pulse does not create them, and you can then switch them on for alerts in Pulse like any other target.

Next: [Alert routing](routing.md) decides which channels get which alerts, and [Pulse alert event v1](alert-payload.md) describes what a webhook receives.
