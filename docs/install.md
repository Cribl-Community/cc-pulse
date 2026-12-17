# Install Pulse

Pulse is a Cribl app. You install it in your Cribl organization like any other app, then deploy it from its Setup page. This page covers what you need before you install, the three ways to install, and the settings that Pulse uses.

## Before You Install

* Cribl.Cloud or hybrid, with Cribl Search and Cribl Lake. Cribl 4.20.0 or later.
* An admin who can install packs, change routes, commit and deploy on the worker groups you want to watch.
* No external system is required. Pulse calls the Cribl Marketplace anonymously to check for app updates, Ask Pulse calls the AI provider you choose, and alerts go to the notification targets you set up. Nothing else leaves Cribl. Ask Pulse uses Cribl AI by default. Anthropic or OpenAI are optional and need your own API key. See [Ask Pulse](ask-pulse.md).

Installing the app changes nothing in your worker groups, Search or Lake. Those changes happen only when you deploy from Setup, as described in [First run](first-run.md).

## Installation

There are three ways to install Pulse. Choose the one that fits how your organization gets apps.

### Install From The Cribl Marketplace

1. In Cribl, open **Apps → Cribl Marketplace** and find **Pulse**.
2. Review the permissions and external access it declares (see [Permissions and security](permissions.md)), then install.

### Install From Git

1. Log in to Cribl and then click **Apps → View All**.
2. Click **Add App → Import from Git**.
3. Paste `https://github.com/Cribl-Community/cc-pulse` as the repo URL. Leave the branch as `main`, or enter a release tag such as `latest` to pin the last production release.
4. Click **Import**.

### Install From File

Download the `.tgz` from the [latest release](https://github.com/Cribl-Community/cc-pulse/releases/latest), then click **Add App → Import from File**.

## Configuration

Every setting has a safe default, so Pulse deploys with no configuration. The settings below are the ones you may want to review.

| Setting | Required | Description | Example | Scope |
|---|---|---|---|---|
| Lake dataset | Yes | Where heartbeats are stored (Settings → General) | `pulse_metrics` | per-app |
| Stream destination | Yes | Lake destination created on each group (Settings → General) | `pulse_lake` | per-app |
| Learning rule | No | tolerance = clamp(K × learned gap, min, max) (Settings → Thresholds) | K 3, 5 min to 4 h | per-app |
| Grace, lag, volume, collective silence | No | Alert tuning (Settings → Setup → Search, *Notify* card) | grace 0 s, delayed after 15 min | per-app |
| Sender key per source | No | Where the sender name lives (Sender names page) | `csv:2 \| ip` | per worker group |
| AI provider | No | Cribl AI (default), Anthropic or OpenAI (Settings → General) | Cribl AI | per-app |

**Refresh period** (Settings → Setup → Search) sets how often Cribl Search runs Pulse's saved searches. Five periods exist, shortest first. Pulse recommends one from the senders it found while listening. Volume doesn't change cost, and Once a day is never recommended:

* **Every 6 hours** runs at 00:00, 06:00, 12:00 and 18:00 UTC with an hourly rollup: 45 searches a day.
* **Once a day** runs one roll call a day, at the time and in the time zone you choose. It sends no incident alerts, only a daily brief of missing senders: see [Once a day: a daily brief, not alerts](incidents.md#once-a-day-a-daily-brief-not-alerts). It suits fleets of up to 5,000 to 10,000 senders: its one search reads a day of heartbeats at once, and on a larger fleet it can run out of Search time and fail. Use Every hour or Every 15 minutes there.
* **Every hour** runs 145 searches a day and alerts about 2 hours after a sender goes silent.
* **Every 15 minutes (recommended)** runs 600 searches a day and alerts about 27 min after.
* **Every 5 minutes (experimental)** runs about 3× the searches of every 15 minutes and alerts about 11 min after. It sits under *Advanced*, and it is meant for short tests on a small fleet.

Picking a period writes nothing to Cribl until you deploy from Setup. Until then, Cribl Search keeps the schedule it has. See [The Search chain and refresh period](search-chain.md) for the details.

## Next Steps

* Deploy Pulse and watch the first heartbeats arrive: [First run and first day](first-run.md).
* Learn what each screen shows: [The screens](screens.md).
