# Pulse

Pulse tells you which sender stopped sending to your Cribl sources, and why — even when the events carry no usable host field.

*Full documentation: open Pulse → **Documentation**, or read [docs/](docs/README.md).*

## Summary

Pulse is a Cribl app for data-completeness monitoring. It learns which senders (hosts, firewalls, pods, sensors) send to each Cribl Stream source and how often. It alerts through Cribl Search when one goes silent, arrives late or drops in volume, and explains the most likely cause.

## What This App Does

| Capability | What you get |
|---|---|
| Heartbeat per sender | The bundled Stream pack emits one small metric per (worker group, source, `asset`) per minute |
| Sender names | Works when `host` is missing or useless; a Key Advisor suggests a rule per Cribl source |
| Learned cadence | No host list to maintain: new senders are learned, silent ones age out |
| Root-cause hints | One host, a shared cause, a whole source or a whole worker group, with one alert per collective silence |
| Signals beyond silence | Delayed data, a clock running ahead, low volume against the usual hour |
| Policies and history | Maintenance windows, acknowledgements, HA clusters, rules; incidents and availability % |
| Ask Pulse | Questions in plain language; changes come back as a plan you approve |

Works with Stream, Search, Lake, Cribl.Cloud and hybrid worker groups.

## When To Use This App

* "One of my 40 syslog senders stopped and nobody noticed for two days."
* Sources whose events say `host=localhost`, or have no host at all (datagen, raw TCP, REST collectors, PAN-OS CSV).
* Proving data completeness during a proof of value, or before a SIEM migration.

## Before You Install

* Cribl.Cloud or hybrid, with Cribl Search and Cribl Lake. Cribl 4.20.0 or later.
* An admin who can install packs, change routes, commit and deploy on the worker groups you want to watch.
* No external system is required. Ask Pulse uses Cribl AI by default; Anthropic or OpenAI are optional and need your own API key.

## Installation

* **Cribl Marketplace:** open **Apps → Cribl Marketplace**, find **Pulse**, review its permissions, then install.
* **Git:** **Apps → View All → Add App → Import from Git**, with `https://github.com/Cribl-Community/cc-pulse` and branch `main` (or a tag such as `latest`).
* **File:** download the `.tgz` from the [latest release](https://github.com/Cribl-Community/cc-pulse/releases/latest), then **Add App → Import from File**.

## How To Use

### Getting started
1. Open **Settings → Setup**.
2. Tick the worker groups you want Pulse on.
3. Choose sources for each group: **All**, or pick sources.
4. Click **Deploy everything** and confirm. Stream, the Lake dataset and the Cribl Search saved searches and notifications are applied in the same run.
5. Wait about 15 minutes for the first heartbeats. Then open **Sender names**, check that each Cribl source shows the number of senders you expect, and fix the ones that do not. Do not skip this step: a source that merges its senders hides the ones that die.

### Typical Workflow
1. **Deploy** from **Settings → Setup** with **Deploy everything**: the pack, route, destination, dataset and the scheduled searches and notifications.
2. **Sender names.** Check the sender count of each Cribl source, and fix wrong ones with the Key Advisor.
3. **Overview.** Start your day here.

### First run
The first step is to deploy Pulse from **Settings → Setup** with **Deploy everything**. Heartbeats take about 15 minutes to arrive, and incident alerts wait until the rollup holds 24 h, unless Rollup is off.

### First-Run Checklist
* Open **Settings → Setup**, tick one worker group, click **Deploy everything**, and wait about 15 minutes.
* Open **Sender names**. Check that every Cribl source shows the number of senders you expect, with real names, run **Check all sources**, and fix each source that does not match.

### Incident lifecycle and alert rules by criticality

Pulse opens an incident when a sender goes missing, and resolves it when the data returns. Each sender has one of four criticality classes, and each class has its own rules in **Settings → Alerts → Alert rules by criticality**:

| Class | Alert | Wait before alerting | Quiet period | Remind every |
|---|---|---|---|---|
| P1 | on or off | 0 to 6 days | minutes, 0 = off | hours, 0 = off |
| P2 | on or off | 0 to 6 days | minutes, 0 = off | hours, 0 = off |
| P3 | on or off | 0 to 6 days | minutes, 0 = off | hours, 0 = off |
| P4 (and unclassified) | on or off | 0 to 6 days | minutes, 0 = off | hours, 0 = off |

* A wait of 24 hours or more is a long wait. Long silence is checked hourly over a 7-day horizon, so the longest wait is 6 days. Waits between 23 and 24 hours are refused.
* **Unclassified senders are P4.** Their messages say P4, and the PagerDuty severity is `info`.
* `source_down` (a whole Cribl source going silent) is unchanged, whatever the class of its senders.
* Where alerts go is set in Routing. Details: [Incident lifecycle](docs/incidents.md).

**30-day memory.** Pulse remembers every sender for 30 days. A daily `pulse_seen` search writes one row per sender to the `<dataset>_seen` dataset (`pulse_metrics_seen`, and `pulse_metrics_pq_seen` for the parquet copy), on every refresh period. The dataset needs Search grants for `pulse_metrics_seen` and `pulse_metrics_pq_seen`, which the app already declares in `config/policies.yml`.

* A sender that is missing but was seen within 30 days is in the **not_seen** state: it is listed as **not seen since** its last heartbeat, on the Overview and Senders pages.
* An incident stays open while its sender is known. It is not closed just because the data stopped. Once the sender has been forgotten (not seen for 30 days), its incident closes with the **expired** event, which now reads "forgotten after 30 days".
* On **Once a day**, the roll call's status reads **Seen today or not** (the "seen today" roll call), instead of a live missing count.

**Refresh period** (Settings → Setup → Search) sets how often Cribl Search runs Pulse's saved searches. Pulse recommends a period from the senders it found while listening; volume doesn't change cost, and Once a day is never recommended. Once a day sends no incident alerts: it sends one daily brief listing the senders not seen in the last 24 hours, with no reminders and no resolved message ([details](docs/incidents.md#once-a-day-a-daily-brief-not-alerts)). Picking a period writes nothing to Cribl until you deploy from Setup. Searches that a load does not use are disabled, never deleted.

## Permissions

The app runs in Strict mode (`policiesOnly`): it can call only the Cribl API paths listed in `config/policies.yml`. Pulse never sends a DELETE request, and every configuration change is shown as a plan you confirm.

The Key Advisor uses `POST /m/*/system/capture` for a short live capture of raw events from a source (the sample is shown in the UI only; the app does not store it).

Full list of endpoints and external access: [docs/permissions.md](docs/permissions.md).

## Support

* **Support model:** community, best effort. Pulse is not covered by Cribl Support.
* **Questions and bugs:** [GitHub Issues](https://github.com/Cribl-Community/cc-pulse/issues).
* **Maintainer:** Simon Duchene.

## Known Limitations

* The heartbeat dataset and its `_5m` rollup must be named in `config/policies.yml`, because Search grants datasets by name.
* Hybrid groups write to Lake. The Search metrics store (PromQL monitors) waits on the hybrid → Search destination.
* A maintenance lookup holds one row per scope, so only one window per scope is active at a time.

More in [docs/common-problems.md](docs/common-problems.md).

## Versioning And Releases

Semantic versioning. Each version is a [GitHub Release](https://github.com/Cribl-Community/cc-pulse/releases) with its `.tgz` and release notes. The change history is in [CHANGELOG.md](CHANGELOG.md).

## License

Apache License 2.0. See [LICENSE](./LICENSE).

## App Metadata

| Field | Value |
|---|---|
| App Name | Pulse |
| App ID | cc-pulse |
| Version | 0.2.42 |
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
| Requires External Access | yes: an anonymous Cribl Marketplace update check; Anthropic or OpenAI only if chosen for Ask Pulse |
| Repository | https://github.com/Cribl-Community/cc-pulse |
| Documentation | [docs/](docs/README.md) |
| README Schema Version | 1.0 |
