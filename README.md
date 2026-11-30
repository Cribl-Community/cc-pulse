# Pulse

Pulse tells you which sender stopped sending to your Cribl sources, and why — even when the events carry no usable host field.

## Summary

Pulse is a Cribl app for data-completeness monitoring. It learns which senders (hosts, firewalls, pods, sensors) send to each Cribl Stream source and how often. It alerts through Cribl Search when one goes silent, arrives late or drops in volume, and explains the most likely cause.

## What This App Does

* Primary purpose: detect a missing sender per source, which source-level metrics cannot see.
* Key capabilities:
  * **Heartbeat per sender.** The bundled Stream pack emits one small metric per (worker group, source, `asset`) per minute.
  * **Sender identity when `host` is missing or useless.** Pulse tries common host fields, the syslog header, `devname=`/`dvchost=` and the source IP. You can also set a rule per source (CSV column, key=value, JSON path, regex). A Key Advisor suggests the rule from real samples.
  * **Learned cadence and tolerance per sender.** There is no host list to maintain: new senders are learned, and silent ones age out.
  * **Root-cause hints.** Pulse separates one host, a shared cause, a whole source and a whole worker group. A collective silence sends one alert instead of one per sender.
  * **Signals beyond silence:**
    * delayed data (late, not lost);
    * a sender's clock running ahead;
    * low volume against the sender's usual hour.
  * **Policies:**
    * maintenance windows;
    * acknowledgements that end when the sender sends again;
    * HA clusters, where a silent member is covered while its peers send;
    * classification rules that give new senders an owner and a criticality.
  * **History:** incidents, availability % and flapping senders, all recomputed from the heartbeat.
  * **Ask Pulse:** ask questions in plain language. Changes come back as a plan you approve.
* Intended users: Cribl platform owners and admins, SecOps and observability on-call staff, and teams running a proof of value.
* Works with: Stream, Search, Lake, Cribl.Cloud and hybrid worker groups.

## Glossary

* **Sender** — an asset that sends events to a Cribl source.
* **Observed asset** — an asset that only appears inside other senders' events.
* Pulse watches senders only. Data and API field names are unchanged (`asset`, `asset_src`, `pulse_assets`).

## When To Use This App

* "One of my 40 syslog senders stopped and nobody noticed for two days."
* Sources whose events say `host=localhost`, or have no host at all (datagen, raw TCP, REST collectors, PAN-OS CSV).
* Proving data completeness during a proof of value, or before a SIEM migration.

## Before You Install

* Cribl.Cloud or hybrid, with Cribl Search and Cribl Lake. Cribl 4.20.0 or later.
* An admin who can install packs, change routes, commit and deploy on the worker groups you want to watch.
* No external system is required. Ask Pulse uses Cribl AI by default; Anthropic or OpenAI are optional and need your own API key.

## Installation

### Install From The Cribl Marketplace
1. In Cribl, open **Apps → Cribl Marketplace** and find **Pulse**.
2. Review the permissions and external access it declares (see [Permissions](#permissions) and [External API Access](#external-api-access)), then install.

### Install From Git
1. Log in to Cribl and then click on **Apps → View All**.
2. Click **Add App → Import from Git**.
3. Paste `https://github.com/Cribl-Community/cc-pulse` as the repo URL. Leave the branch as `main`, or enter a release tag such as `latest` to pin the last production release.
4. Click **Import**.

### Install From File
Download the `.tgz` from the [latest release](https://github.com/Cribl-Community/cc-pulse/releases/latest), then click **Add App → Import from File**.

## Configuration

| Setting | Required | Description | Example | Scope |
|---|---|---|---|---|
| Lake dataset | Yes | Where heartbeats are stored | `pulse_metrics` | per-app |
| Stream destination | Yes | Lake destination created on each group | `pulse_lake` | per-app |
| Learning rule | No | tolerance = clamp(K × learned gap, min, max) | K 3, 5 min to 4 h | per-app |
| Grace, lag, volume, collective silence | No | Alert tuning (Setup → Search) | grace 0 s, delayed after 15 min | per-app |
| Sender key per source | No | Where the sender name lives (Identity page) | `csv:2 \| ip` | per worker group |
| AI provider | No | Cribl AI (default), Anthropic or OpenAI | Cribl AI | per-app |

Every setting has a safe default, so Deploy works with no configuration.

**Search load** (Settings → Setup → Search) sets how often Cribl Search runs Pulse's saved searches. Four loads exist, lightest first. **Economy · once a day** runs one roll call a day at the time and in the time zone you choose (who is reporting, who is missing), with no incident alerts; it carries its result forward between runs, and the history charts read raw data on demand instead of running on every tick. **Every hour** runs 145 searches a day and alerts about 90 minutes after a sender goes silent. **Every 15 minutes (recommended)** runs 600 searches a day and alerts about 27 minutes after. **Every 5 minutes (experimental)** runs 1,752 searches a day, about 3× every 15 minutes, and alerts about 11 minutes after; it sits under *Advanced*, you tick *I understand every 5 minutes is experimental* to choose it, and an install already on it sees a switch prompt in Settings → Setup → Search. Cribl Search is shared by everyone on the org: when it is busy, Pulse's searches start late and alerts arrive later than the schedule says, so 5 minutes is for short tests on a small fleet, not for production. The heartbeat stays at 60 seconds on purpose: a slower heartbeat changes no worker CPU or memory and only saves a little Lake storage, while the Search runs are where the cost is, so the load is what changes. Picking a load writes nothing to Cribl until you deploy from Setup; until then Cribl Search keeps the schedule it has. Searches that a load does not use are disabled, never deleted.

## How To Use

The [Pulse guide](https://github.com/Cribl-Community/cc-pulse/blob/main/docs/README.md) shows the setup steps and the data cycle through Stream, Lake and Search as diagrams, with annotated screens.

### Getting started
Open **Settings → Setup**, tick the worker groups you want Pulse on, choose **All** or pick sources for each group, then click **Deploy everything**. One confirmation applies Stream (pack, route, destination and commit on each ticked group), the Lake dataset, and — when Search is included — the Cribl Search saved searches and notifications in the same run.

### Settings → Setup
Setup is one page that shows the worker groups, the Cribl Search alerts and the deploy controls.

* **Worker groups table.** Each row is a worker group. Ticking a row *selects* the group (include). The **All / Pick** cell opens the sources Drawer: **All** covers every source in the group, and **Pick** lets you tick individual sources (Apply saves the choice, Cancel leaves the row as it was). A filter box narrows the table, **New groups default** sets whether newly created groups are included, and **Refresh** reloads the fleet.
* **Cribl Search alerts.** **Deploy Search** installs the saved searches and notifications; **Deploy everything** on Overview installs them with the groups. The card's title row holds the **Schedules enabled** switch. The line under it shows what the searches read, where they notify, how many saved searches and lookups there are, and the Search load. A warning appears when some searches are outdated. The ⋯ menu holds **Backups…** and **Download diagnostics…**.
* **Summary bar.** Shows what the current selection will do: the ticked groups, their sources and, when Search is ticked, the alerts. After a deploy it also shows *Last deploy &lt;time&gt; UTC* and **Show the past run**.
* **Show the plan** opens the run view: a table per lane with the step, its status, how long it took and its result. Before a deploy every step is waiting. The button shows how many steps there are.
* **Deploy everything** asks for confirmation, then opens that same view and applies the plan. While the steps run the view says *Do not close this tab yet*, and the browser asks before the tab is closed. A failed row shows the error, with *Copy the error*, *Retry from here* and *Skip*. When the run finishes, Setup keeps it: **Show the past run** opens the last one.

**Demo data.** Pulse decides between demo and API data with `hostMode()` (in `src/lib/host.ts`). `loadFleet()` (in `src/lib/setupFleet.ts`) returns the demo fleet when `hostMode()` is demo, and the live fleet from the Cribl API otherwise. Under `npm run dev` the page therefore shows the five-group demo fleet from `setupFleet()` in `src/lib/demo.ts`: `prod-eu`, `prod-us`, `edge-paris`, `04-2025` and `lab`. Demo data is read-only, so **Deploy is disabled on demo data**, and the page shows *Demo data — open Pulse in Cribl to deploy.* Nothing is sent to Cribl.

### Typical Workflow
1. **Deploy.** Open **Settings → Setup**, tick the worker groups and the sources to watch, then click **Deploy everything**. One confirmation installs the pack, the route, the destination and the dataset, commits and deploys each ticked group, and — when Search is included — installs the scheduled searches and notifications in Cribl Search. Schedules change only on that deploy.
2. **Identity.** Fix any source marked *Unreliable* or *Source only* with the Key Advisor.
3. **Overview.** Start your day here. The Incidents page shows history, and Policies holds maintenance windows, HA clusters and rules.

### First run
The first step is to deploy Pulse: open **Settings → Setup**, tick the worker groups, choose sources, and click **Deploy everything**. Heartbeats take about 15 minutes to arrive after that, so the first results are not instant.

Pulse shows one of three setup states:
* **Not deployed.** Overview shows a *Set up Pulse* screen, and the pages that need data show a *Set up Pulse* button.
* **Waiting.** Pulse is deployed, but no heartbeats have arrived yet. Overview shows *Waiting for the first heartbeats* with a *Refresh* button.
* **Ready.** Heartbeats are arriving and the pages show live data.

On the first visit in the *Not deployed* state, Pulse opens a short setup guide. To show it again, open Settings → General and click *Show the setup guide*.

### First day

After the first deploy that creates or repopulates an empty rollup, Pulse **learns for a day** before incident alerts run. Sender states and the UI are live right away. That first install reads the rollup, and Cribl Search opens no incidents until the rollup's oldest bucket is at least 24 h old (the default lookback). Setup and the Alerts page show *Learning* until that time.

A later deploy does not pause alerts that are already running. If Pulse is alerting from raw heartbeats, a Search deploy keeps that raw mode while the rollup is younger than 24 h, and switches only once the rollup is ready. Setup then offers *The rollup is ready … Deploy Search to switch*.

If alerts are paused because the deployed mode is the rollup and it is not 24 h old yet, the health check shows a Problem, *Alerts are paused until &lt;time&gt; UTC*, and the Overview shows the same line. The deploy confirmation says so before it happens. To alert during the warm-up, set **Settings → Rollup: Off** and deploy Search.

During a first-install warm-up, accept three limits:

* A sender that went quiet **before** the deploy, while the pack was already running, is **never reported**. The prime step does not read older raw data.
* A sender that dies **during** the warm-up gets **no alert of its own**. The ledger seeds it silently; it appears as missing in the UI and in the first digest after the warm-up.
* **No incident alerts** fire during the first day. A reinstall or load switch keeps an existing rollup, so the warm-up does not restart unless the rollup is lost.

Economy · once a day, and Rollup off, have no rollup gate and no first-day wait.

### First-Run Checklist
* Open **Settings → Setup**, tick one worker group, leave Cribl Search included, click **Deploy everything**, and wait about 15 minutes for the first heartbeats. Incident alerts wait until the rollup holds 24 h, unless Rollup is off.
* Open Identity and check that every source has real sender names.

## Permissions

The app runs in Strict mode (`policiesOnly`): it can call only the Cribl API paths listed in `config/policies.yml`, whatever the signed-in user's own role allows. A missing grant returns 403, and the UI names the path to add.

### Cribl API Endpoints Used

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/master/groups`, `/m/*/system/inputs` | List worker groups and sources |
| GET, POST, PUT, PATCH | `/m/*/packs`, `/m/*/packs/*`, `/m/*/p/*` | Install and upgrade the pack; set pack variables (worker group, sender keys) |
| GET, POST, PATCH | `/m/*/system/outputs`, `/m/*/routes/*` | Lake destination and the observer route |
| POST, PATCH | `/version/commit`, `/master/groups/*` | Commit and deploy |
| GET, POST | `/products/lake/lakes/default/datasets` | Create the heartbeat dataset |
| POST, GET | `/m/default_search/search/jobs`, `/jobs/*` | Run the detection queries |
| GET | `/m/default_search/search/datasets/pulse_metrics*` | Read the heartbeat datasets (granted by name) |
| GET, POST, PATCH | `/m/default_search/search/saved`, `/notifications` | Scheduled searches and notifications |
| GET, POST, PUT, PATCH | `/m/default_search/system/lookups` | `pulse_overrides`, `pulse_assets`, `pulse_maintenance` lookups |
| GET | `/notification-targets` | Notification targets |
| GET | `/system/logs/notifications.log` | Diagnostics bundle: the last 24 h of notification delivery |
| POST | `/ai/q/agents/open_investigator` | Cribl AI for Ask Pulse |

Pulse never sends a DELETE request and never edits or deletes a Lake dataset. Changes to your Cribl configuration (pack, route, destination, dataset, scheduled searches, notifications) are shown as a plan and run only after you confirm it.

## External API Access

### Default Configuration
* `config/policies.yml`: the Cribl API grants above.
* `config/proxies.yml`: two optional AI providers, used only if you choose them for Ask Pulse.

### External Endpoints

| Host | Path | Method | Used when | Credentials |
|---|---|---|---|---|
| `api.anthropic.com` | `/v1/messages` | POST | AI provider is set to Anthropic | `x-api-key` header, injected by the platform proxy from encrypted app KV |
| `api.openai.com` | `/v1/chat/completions` | POST | AI provider is set to OpenAI | `Authorization: Bearer` header, injected by the platform proxy from encrypted app KV |

With the default (Cribl AI), Pulse makes no external calls. No other host is reachable: the platform proxy blocks any host or path not listed in `config/proxies.yml`.

When you choose Anthropic or OpenAI, Ask Pulse sends that provider your question and a short status summary: counts per state, source and worker group names, up to 60 sender names with their owner and criticality, and the names of suspicious and unowned senders. Query results and raw events are not sent.

## Notification channels

Pulse sends alerts to **Cribl notification targets**, the same targets Stream, Edge, Search, Monitors and Insights use. Each Cribl notification has exactly one target, so one failing channel can't silence the others. The targets you switch on in *Settings → Setup → Search → Channels* are set on separate notifications, one per target.

### Presets

Add a channel from *Settings → Setup → Search → Channels → Add channel*. Pulse offers four presets:

| Preset | Cribl type | What you enter |
|---|---|---|
| **Slack** | `slack` | An incoming webhook URL. The channel is fixed by the webhook. |
| **Microsoft Teams** | `webhook` (custom format) | A Workflows webhook URL. Pulse wraps the message in an Adaptive Card. |
| **PagerDuty** | `pager_duty` | A routing (integration) key and a default severity. |
| **Webhook** | `webhook` (NDJSON, `POST`) | A URL and an auth method: none, bearer token or basic (username and password). |

**Email** is not a target Pulse creates. When the org has Cribl's `system_email` target, **Email** is the first choice in *Add a channel*, and Setup's *Before you deploy* card has *Email me…*. Enter recipients and save. Alerts then also go out through `system_email`. An org without that target sees Email disabled, with a link to Cribl's notification targets.

**AWS SNS** is listed in the create menu but is not created by Pulse. It needs AWS authentication choices (role, region, FIFO group), so the menu links to Cribl. See [AWS SNS](#aws-sns).

### Create only, with `pulse_` IDs

Pulse can only create targets. Every target it creates has an ID that starts with `pulse_`, for example `pulse_slack_ops`. Pulse never edits or deletes a target, so it cannot change a PagerDuty service or the built-in `system_email` target.

To edit or delete a channel, go to **Cribl → Settings → Notification targets**. Each row in the Channels table links there.

### Secrets

Pulse sends the URL, routing key or token once, when you click Create, and the request goes straight to Cribl. Cribl stores and encrypts it. Pulse does not store secrets: they are not written to app settings or to the app KV store, and they are cleared when the modal closes.

### Send test

*Send test* checks that a channel delivers:

1. Pulse creates or updates one saved search, `pulse_notify_test`, that prints a test message and is scheduled for the next whole minute (UTC). It sends to the chosen target through `pulse_notify_test_notification`.
2. Pulse watches the target's sent and error counts for up to 3 minutes.
3. Pulse shows the result: **Delivered**, **Failed (n errors)**, or **No answer yet, check the channel**.
4. Afterwards, Pulse disables `pulse_notify_test`, so it does not fire again.

Send test uses only the saved search and notification permissions that Pulse already has.

### AWS SNS

Create AWS SNS targets in Cribl, under **Settings → Notification targets**. Pulse does not create them, and you can then switch them on for alerts in Pulse like any other target.

### Alert routing

By default every alert goes to the targets under *Everything else*. Routes let you send some alerts elsewhere. Configure them in *Settings → Setup → Search → Routing*.

- **Routes are ordered.** Pulse checks them top to bottom. You can have up to 5 routes. Use the up and down arrows to reorder them.
- **Matchers** decide whether a route applies. A route can match on:
  - **Kinds:** `missing` (a sender went silent), `source_down` (a whole input stopped sending) and `digest` (a grouped summary). Empty means all kinds.
  - **Max criticality:** the route applies to senders at this criticality or more critical (P1 to P4).
  - **Team:** the sender's team from the inventory.
  - **Input:** a single input name.

  All matchers on a route must match (they are AND-ed). A route with no matchers matches every alert.
- **Final routes.** When a route is marked *Final* and matches an alert, no later route sees that alert. Alerts that match no final route fall through to the next route and, if nothing else matches, to *Everything else*. Non-final routes do not stop later routes, so one alert can reach several routes. The count and the *(+N more: …)* list in a route's message cover only the alerts that route received.
- **Everything else** is the default route. It receives every alert that no final route matched. It uses the targets you set under *Channels*. It is always last and cannot be removed.
- **Notification IDs.** Each saved search keeps its `pulse_` prefix. Every notification has one target. The first default target gets `<search>_notification`, and each further default target gets `<search>_notification__<targetId>`. A route is `<search>_route_<rid>`, where `<rid>` is `r1` to `r5` and stays the same when you edit or reorder the route. Each target of a route gets its own notification, `<search>_route_<rid>__<targetId>`. When a search writes result slots, `_s1` to `_s4` copies such as `<search>_notification_s1` hold the extra result slots of the same notification. The roll call uses `pulse_roll_call_notification`, or `pulse_roll_call_notification__<targetId>` per target. The older IDs from before this scheme, which end in `_slack` or `_json`, are disabled, never deleted. Pulse cannot delete notifications, so you can remove a disabled one yourself in Cribl Search.
- **Message format per target type:**

  | Target type | Format | What it sends |
  |---|---|---|
  | Slack | Slack message (`slack`) | One line in Slack mrkdwn with a link to the incident view |
  | Email, bulletin, SNS, PagerDuty | Text (`text`) | The alert sentence, counts and links. PagerDuty gets the summary line, up to 1,000 characters, with severity from the route |
  | Generic webhook, Teams | JSON (`json`) | The Pulse alert event v1 described below, as a JSON string |

- **Removed routes are disabled, not deleted.** When you delete a route, change it so it no longer matches its saved search, or switch a channel off under *Channels*, Pulse disables the notification that belonged to it the next time you apply the plan. A disabled notification stays visible in Cribl and sends nothing. Pulse cannot delete notifications, so you can remove a disabled one yourself in Cribl Search if you no longer need it.

### Pulse alert event v1 (webhook payload)

Webhook targets receive a JSON object as the message body. Map these keys in your receiver. The message is at most 1,000 characters.

```json
{"source":"pulse","v":1,"kind":"missing","state":"firing","severity":"critical",
 "asset":"fw01","input":"in_syslog","worker_group":"wg-prod","criticality":1,"team":"network",
 "silent_min":12,"tolerance_s":300,"n_alerts":3,"others":"web02,web03",
 "summary":"P1 network: fw01 stopped sending to in_syslog (wg-prod)","url":"https://example.cribl.cloud/search/jobs","at":"2026-11-18T10:00:00Z"}
```

| Field | Type | Description |
|---|---|---|
| `source` | string | Always `"pulse"`. |
| `v` | number | Contract version. `1` in this release. |
| `kind` | string | `missing`, `source_down` or `digest`. |
| `state` | string | Always `"firing"` in v1. Resolved events are not sent yet. |
| `severity` | string | `critical`, `error`, `warning` or `info`, from criticality (P1 to P4). A route's *Severity* setting applies to PagerDuty only. |
| `asset` | string | The sender name. Empty for `source_down` and `digest`. |
| `input` | string | The input the alert is about. |
| `worker_group` | string | The worker group that the input belongs to. |
| `criticality` | number or null | Criticality from 1 (highest) to 4. `null` when unknown. |
| `team` | string | The owning team. |
| `silent_min` | number or null | Minutes since the sender last reported. `null` for grouped kinds. |
| `tolerance_s` | number or null | The silence tolerance in seconds. `null` for grouped kinds. |
| `n_alerts` | number | How many alerts this run produced. |
| `others` | string | Up to 10 other senders, comma-separated, trimmed to 300 characters. Empty when there are none. |
| `summary` | string | The one-line human summary. |
| `url` | string | Link to the Search results for this run. |
| `at` | string | Time of the event, in ISO 8601 UTC. |

## Incident lifecycle

Pulse opens an incident when a sender or source goes missing and closes it when the data comes back. Incidents are stored in the search results of two saved searches, not in lookups.

### The writers

| Saved search | Kind | Columns |
|---|---|---|
| `pulse_ledger_asset` | Sender incidents | The ledger keeps one row per incident, with `incident_id`, `opened_at`, `last_seen_at_open`, `notified_at`, `event`, `criticality`, `state` and the entity columns (`worker_group`, `input`, `asset`). |
| `pulse_ledger_source` | Source incidents | The same columns, with `asset` empty. |

Each writer reads its own previous run from `$vt_results` (`keepLastN: 2`), so the ledger survives between runs without a lookup file. The alert searches `pulse_alert_missing` and `pulse_alert_source_down` read the writers' output from `$vt_results`. Writers run every five minutes, offset from the alert searches so the alert searches read a finished ledger.

### Events

| Event | Meaning |
|---|---|
| `opened` | The entity is missing and eligible, and has no open incident. It is sent once. |
| `open` | An incident that was already notified and is still open. It is kept in the ledger and not sent again. |
| `reminder` | Still open after `remindH` hours since `notified_at`. Only when *Remind every* is above 0. |
| `held` | Not sent: a new incident inside the sender's quiet period. Only when *Quiet period per sender* is above 0. |
| `resolved` | The entity is sending again (`ok` or `late`). It keeps the opener's `incident_id`. |
| `expired` | The entity left the lookback window (retired or renamed). It is closed so it does not stay open forever. |

Opening is based on state, not on a time window. A run that starts late or is skipped still opens the incident on its next run.

### Incident ID

`incident_id` is `pulse:<kind>:<worker_group>:<input>:<asset>:<opened_at>`. For sources the sender part is empty. The ID is stable from `opened` to `resolved` and is unique per incident. Receivers use it to thread or dedupe events.

### Suppressions

Suppressions (acknowledged, muted, or a maintenance window) only gate **opening**. A suppression that starts after an incident is open does not close it. The incident stays open quietly, with no reminders while the state is `acked` or `muted`, and it resolves normally when the data returns.

### First run

When the writer has never run, it has no previous rows. It seeds the ledger with the currently missing, eligible entities as `open` and sends nothing. Installing Pulse on a site that already has missing entities does not cause an alert storm. No separate seed step is needed. If the writer's saved search is deleted, the next run seeds again.

A late, skipped or lagging state snapshot does not close anything. If a writer run finds no fresh `pulse_state` rows (the state search queued in Search, or the rollup is behind), it keeps every open incident as it was. It only retries events that were not delivered yet: no new `expired`, no `resolved`, and a new `incident_id` is never opened for an outage that is still going on. The writer also writes a placeholder row, so a run of late snapshots is never taken for a first run that seeds again. Only a snapshot that has rows can expire an entity that is missing from it.

### Delivery

Delivery is confirmed against the alert search's own results. The writer compares its ledger with the `(incident_id, event)` pairs that the alert search has delivered. An `opened` or `reminder` that was not delivered is sent again with the same `incident_id`. A `resolved` or `expired` that was not delivered is sent again on the next run. Delivery is at least once, so a receiver may get the same event twice. Use `incident_id` and `event` to dedupe.

### Settings

Settings → Setup → Search controls three options:

- **Send recovery notifications** (default on). When off, the default route sends only `opened` and `reminder` events. Routes that have no `when.events` of their own follow the same default. Resolved and expired rows are not sent.
- **Remind every (hours)** (`notify.remindH`, default 0). When above 0, an open incident sends a `reminder` every that many hours. 0 turns reminders off.
- **Quiet period per sender (minutes)** (`notify.quietM`, 0 to 1440, default 0 = off). It stops a flapping sender from alerting on every flap. After a sender's `opened` is sent, a new incident for the same sender within that many minutes is written as `held` and not sent. When the quiet period is up and the sender is still missing, Pulse sends that incident's `opened`, with its own `opened_at` and `incident_id`; if the sender is back first, the held incident is dropped with no message and no `resolved`, because nothing was announced. Only `opened` starts a quiet period: `resolved`, `expired` and `reminder` events are always sent as before, so PagerDuty Events v2 still auto-resolves. The sender stays on the board as missing the whole time; unlike *Mute*, only the repeated messages stop.

  The quiet period applies to sender incidents only (`pulse_ledger_asset`), not to source incidents. It is checked once per Search load cycle: every 5 minutes, every 15 minutes or every hour, so on *Every hour* a quiet period under 60 minutes does nothing. *Once a day* has no incident ledger, so the setting does nothing there. Known limit: the writer remembers each sender's last `opened` in its own previous run, so after a run that finds no fresh `pulse_state` snapshot that memory is lost, and a flapping sender can alert one extra time. Changing the quiet period changes only `pulse_ledger_asset`; Setup shows it as a pending change until you deploy. With 0, every saved search is unchanged.

### PagerDuty auto-resolve

The **PagerDuty (Events v2, auto-resolve)** preset sends events to `https://events.pagerduty.com/v2/enqueue`. It sends `event_action: trigger` for `opened` and `reminder` events and `event_action: resolve` for `resolved` and `expired` events. It uses `dedup_key = incident_id`, so PagerDuty closes the incident it opened without anyone closing it by hand. Use this preset in place of the plain PagerDuty preset if you want incidents to close themselves.

The plain PagerDuty preset (`pager_duty`) cannot resolve an incident, so it only receives `opened` and `reminder` events. Pulse never sends it `resolved` or `expired` events, even when *Send recovery notifications* is on, because PagerDuty would open each one as a new incident. The other targets on the same route still receive recoveries.

## Search impact

Pulse runs scheduled searches in your Cribl environment. Each one is named `pulse_*` and has `keepLastN: 2`, so only the two latest job records are kept. The exception is the routing searches (`pulse_route_*`) on Every 15 minutes and Every hour. They keep 4 and 3, because each one checks its own past results so it never sends an alert twice. The load you pick sets how many runs there are:

| Load | Searches a day | Alert delay | Notes |
|---|---|---|---|
| Economy · once a day | 1 | none (no incident alerts) | One roll call, `pulse_roll_call`, at the time and in the time zone you choose |
| Every hour | 145 | about 90 min | About one twelfth of Every 5 minutes |
| Every 15 minutes (recommended) | 600 | about 27 min | The same chain on a 15-minute cadence, 4 minutes between steps |
| Every 5 minutes (experimental) | 1,752 | about 11 min | Under *Advanced*; about 3× every 15 minutes. Installs on it are shown a switch to Every 15 minutes |

The heartbeat stays at 60 seconds on every load, so the worker cost does not change with the load.

The table below lists the seven searches of the 5-minute chain (the Every 5 minutes load). Their crons are the 5-minute ones; the other loads use the same names with the crons described under *Other loads*.

| Search | Reads | Cron (UTC) | Offset |
|---|---|---|---|
| `pulse_state` | Heartbeats (`pulse_metrics`, `pulse_metrics_5m`) and the Pulse lookups | `*/5 * * * *` | 0 |
| `pulse_ledger_asset` | `$vt_results` of `pulse_state`, its own previous run and `pulse_alert_missing` | `2-59/5 * * * *` | 2 |
| `pulse_ledger_source` | `$vt_results` of `pulse_state`, its own previous run and `pulse_alert_source_down` | `2-59/5 * * * *` | 2 |
| `pulse_rollup` | Heartbeats (`pulse_metrics`) | `3-59/5 * * * *` | 3 |
| `pulse_alert_missing` | `$vt_results` of `pulse_ledger_asset` | `4-59/5 * * * *` | 4 |
| `pulse_alert_source_down` | `$vt_results` of `pulse_ledger_source` | `4-59/5 * * * *` | 4 |
| `pulse_source_digest` | `$vt_results` of `pulse_state` | `7 * * * *` (hourly) | 7 |

* **The 5-minute cycle.** The searches run as a chain, each a couple of minutes after the one it reads, so it reads a finished run. `pulse_state` runs at minute 0, 5, 10, and so on. The two ledger writers run 2 minutes later and open, remind and resolve incidents from the `pulse_state` snapshot. The two alert searches run 2 minutes after the writers and send the ledger events they have not sent yet. `pulse_rollup` runs at minute 3 and writes the 5-minute rollup (`pulse_metrics_5m`); it never reads `$vt_results`. `pulse_source_digest` runs once an hour and reads the `pulse_state` snapshot.
* **Other loads.** **Every hour** runs the six searches once an hour instead (`pulse_rollup` at :03, `pulse_state` at :05, the ledger writers at :15, the alert searches at :25, and the digest at minute 15 of the roll-call hour): 145 searches a day. **Every 15 minutes** runs the chain with `pulse_state` on `*/15`, the writers on `4-59/15`, `pulse_rollup` on `3-59/15`, the alert searches on `8-59/15`, and the digest at :07: 600 searches a day. **Economy · once a day** disables all seven and runs one search, `pulse_roll_call`, once a day at the time and in the time zone you choose. It reads the heartbeats and its own previous run.
* **What scans the dataset.** Only `pulse_state` and `pulse_rollup` scan the heartbeat dataset. The ledger writers, the alert searches and the digest read earlier results in `$vt_results`.
* **Compute now.** The app no longer recomputes the state on its own. When the snapshot is missing or too old, the Overview shows a *Snapshot not used* warning. Use **Compute now** there to run the state computation once. The app does not run it on page load or on a timer, so Search only does this work when you ask for it.

## Upgrading Pulse

**The popup.** When a newer Pulse is listed in the Cribl Marketplace, a small popup appears in the bottom-right corner with **Open Apps to update** and **What's new**. Pulse checks the Marketplace listing about 5 seconds after it loads and then every 6 hours. Click **Later** to hide it for this visit. Until Pulse is listed in the Marketplace, the popup stays silent.

**Who upgrades.** An Organization administrator upgrades Pulse in Cribl: **Apps → Installed → ⋯ → Upgrade**. Pulse does not upgrade itself.

**Nothing in Cribl changes until you deploy.** An upgrade replaces the app code only. Saved searches, notifications, lookups and Stream packs keep their current state. The version line in Setup shows the installed Pulse version. When the release changes something in Cribl, an upgrade banner appears on Overview and Setup and says what will change. Click **Review changes** to see those changes, then deploy from Setup.

### Review changes

**Review changes** opens the *What this deploy changes* drawer. It has up to four sections, and empty sections are hidden:

* **Your setting changes:** settings you changed that differ from what is deployed now (for example, a load or a route).
* **Upgrade changes:** the release summary, and the saved searches, notifications, lookups and Stream pack changes that come with the new version.
* **Edited in Cribl:** objects that were changed in Cribl Search since Pulse deployed them. For each one, choose **Overwrite (backup kept)**, the default, or **Keep mine**. **Keep mine** leaves that object as it is and marks its row *kept, not upgraded*. The choice lasts for this visit only.
* **Edited packs on worker groups:** if you edited the Pulse pack on a Stream worker group, Pulse keeps that edited pack and does not upgrade it. The group row shows `edited on the group` and `pack kept (edited)`. To replace your edits with the shipped pack, open the group's ⋯ menu and choose **Replace edits and upgrade the pack…**. The confirmation lists the edits that will be lost. Before the pack is replaced, Pulse saves the group's current pack export as a backup.

The deploy confirmation repeats these changes in its *What changes* column before anything is written.

### Backups

Before Pulse overwrites anything in Cribl Search, it saves what it is about to change. Backups are kept in **5 rotating slots**. When all 5 slots are full, the oldest one is overwritten. Pulse never deletes a backup.

To see the slots, open Setup, choose ⋯ on the Search card, and choose **Backups…**. Each row shows when it was saved, the Pulse version, the load and what it holds. **Restore…** writes the slot back after a confirmation that names the saved searches, notifications and lookups it will overwrite. Restoring affects Search only. It does not touch Stream.

Stream keeps its own commit history, so each Stream group's previous commit is still available in Stream. The confirmation shows the commit before the deploy.

### Safe load switches

Changing the search load (for example, Every 15 minutes to Economy) is make-before-break:

* Pulse writes the new load's searches first, then turns off the old load's searches. If a step fails in between, both loads stay on, and Setup says so with a **Retry** button. Pulse never leaves you with no schedule running.
* **Prime the rollup** is a separate, announced step when the rollup has no buckets yet. It runs after the new schedules are on and reads the last hour of raw heartbeats (one-off). **Skip** is allowed: the rollup then fills itself over the lookback, and alerts start once its history is 24 h old; until then, history reads that need an older window may use raw data. A failed or skipped prime does not fail the switch.
* **Resuming alerting** (Economy to Every 15 minutes, Every hour, or Every 5 minutes): senders missing now and seen in the last 24 hours are alerted once. Incidents that were still open before Economy resolve or expire.
* **Pausing alerting** (switching to Economy): open incidents are paused. No resolved notification is sent while in Economy, and PagerDuty incidents stay open until you switch back or resolve them there. The confirmation shows how many incidents are open.

## Data And Storage

* **Lake dataset** (`pulse_metrics`, plus its 5-minute rollup `pulse_metrics_5m`): one heartbeat per sender per minute. With samples on, it also holds 3 truncated raw events per source every 15 minutes for the Key Advisor; set `PULSE_SAMPLE=false` on the pack to stop them.
* **App KV:** settings, overrides (mutes, thresholds, acknowledgements), inventory, HA clusters, classification rules, maintenance windows, sender keys per group, deployment log, and UI state. AI API keys are written encrypted and cannot be read back by the browser.
* **Search lookups** (published from KV): `pulse_overrides.csv`, `pulse_assets.csv`, `pulse_maintenance.csv`, plus `pulse_state` (written by a scheduled search).
* **Data stays in your Cribl environment.** Pulse sends nothing outside it, except Ask Pulse requests to an AI provider you choose (see [External API Access](#external-api-access)).

### Removing Pulse
Uninstalling the app does not remove what a deploy from Setup created in your environment, so the heartbeat history is kept. To remove it, delete:
* the `pulse_observer` route, the `cribl-pulse` pack and the `pulse_lake` destination on each worker group, then commit and deploy;
* the `pulse_*` scheduled searches, their notifications and the `pulse_*` lookups in Cribl Search;
* the `pulse_metrics` and `pulse_metrics_5m` Lake datasets, if you do not want to keep the history.

## Security

* **Access:** Strict mode — the app can reach only the Cribl API paths in `config/policies.yml`, for whoever an admin shares it with. Policies are app-wide, so anyone the app is shared with can read the heartbeat datasets through Pulse.
* **Least privilege:** read-only grants wherever the app only reads; writes are limited to what a deploy from Setup creates; no DELETE anywhere.
* **Secrets:** none are held in the browser or in the package. API keys you type go to encrypted, write-only app KV and are injected by the platform proxy.
* **Known vulnerabilities:** none open. `npm audit --omit=dev` reports 0 for the shipped dependencies.
* **Report a vulnerability** privately through [Security → Report a vulnerability](https://github.com/Cribl-Community/cc-pulse/security/advisories/new). Please do not open a public issue for it.
* **Fix targets:** Critical within 10 days, High within 4 weeks.

## Support

* **Support model:** community, best effort. Pulse is not covered by Cribl Support.
* **Questions and bugs:** [GitHub Issues](https://github.com/Cribl-Community/cc-pulse/issues). Answers come as time allows; security reports follow the fix targets in [Security](#security).
* **Maintainer:** Simon Duchene.

## Known Limitations

* The heartbeat dataset must be named in `config/policies.yml`, because Search grants datasets by name. So must its `_5m` rollup dataset. A custom dataset name therefore needs both grants added and the app re-packaged.
* Hybrid groups write to Lake. The Search metrics store (PromQL monitors) waits on the hybrid → Search destination.
* A maintenance lookup holds one row per scope, so only one window per scope is active at a time.

## Troubleshooting

### The App Opens But Some Features Do Not Work
* Overview says "Pulse needs its lookups": open **Set up now** and apply the lookups plan shown there. Schedules and saved searches change only when you deploy from Setup.
* A 403 error names the `policies.yml` entry to add.
* The health check says *Alerts are paused until &lt;time&gt; UTC*: the rollup is not 24 h old and the searches are reading it. Set **Settings → Rollup: Off** and deploy Search to alert now, or wait until the rollup is ready.

### Download diagnostics
*Download diagnostics…* (Setup → the Cribl Search alerts card's ⋯ menu, the Health check header, and the error page) builds one zip to send for support. It only reads. It does not include secrets or notification-target configs. *Copy summary* puts the one-page summary on the clipboard.

### Sender Names Look Wrong
* Open Identity, then **Choose key**. The Key Advisor needs pack 1.2 or later for samples.

### No Data After Deploy
Open **Settings → Setup → Health check** first. It shows which lane (stream, lake, search, alerts or identity) is failing and why.

* Heartbeats take about 15 minutes to arrive. If Overview still shows *Waiting for the first heartbeats* after that, check that the worker group deployed successfully and that the watched sources receive events.

## Versioning And Releases

Semantic versioning. Each version is a [GitHub Release](https://github.com/Cribl-Community/cc-pulse/releases) with its `.tgz` and release notes. The durable change history is in [CHANGELOG.md](CHANGELOG.md). The bundled pack's version and changelog are in `bundle/stream-pack`.

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). This repository is generated from the maintainer's development repository, so an accepted change is ported there and ships in the next release.

## License

Apache License 2.0. See [LICENSE](./LICENSE).

## App Metadata

| Field | Value |
|---|---|
| App Name | Pulse |
| App ID | cc-pulse |
| Version | 0.2.23 |
| Author | Simon Duchene - sduchene@cribl.io |
| Support Model | community |
| Support Label | Community, best effort |
| Support Contact | https://github.com/Cribl-Community/cc-pulse/issues |
| License | Apache-2.0 |
| License File | [LICENSE](./LICENSE) |
| Product Tags | stream, search, lake |
| Category | monitoring |
| Audience | admin, platform-owner |
| Availability | preview |
| Requires External Access | optional (Anthropic or OpenAI, only if chosen for Ask Pulse) |
| Repository | https://github.com/Cribl-Community/cc-pulse |
| Documentation | https://github.com/Cribl-Community/cc-pulse#readme |
| README Schema Version | 1.0 |
