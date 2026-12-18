# Pulse documentation

Pulse tells you which sender stopped sending to your Cribl sources, and why, even when the events carry no usable host field.

## What Pulse does

Pulse is a Cribl app for data-completeness monitoring. It learns which senders (hosts, firewalls, pods, sensors) send to each Cribl source and how often. It alerts through Cribl Search when one goes silent, arrives late or drops in volume, and explains the most likely cause.

* **Heartbeat per sender.** The bundled Stream pack emits one small metric per worker group, Cribl source and sender every minute.
* **Sender names when `host` is missing or useless.** Pulse tries common host fields, the syslog header, `devname=` and `dvchost=`, and the sender IP. You can also set a rule per Cribl source. A Key Advisor suggests the rule from real samples.
* **Learned cadence and tolerance per sender.** There is no host list to maintain. New senders are learned, and silent ones age out.
* **Root-cause hints.** Pulse separates one host, a shared cause, a whole Cribl source and a whole worker group. A collective silence sends one alert instead of one per sender.
* **Policies.** Maintenance windows, acknowledgements that end when the sender sends again, HA clusters, and classification rules that give new senders an owner and a criticality.
* **History.** Incidents, availability and flapping senders, all recomputed from the heartbeat.
* **Ask Pulse.** Ask questions in plain language. Changes come back as a plan you approve.

Pulse works with Stream, Search, Lake, and Cribl.Cloud and hybrid worker groups.

## When to use Pulse

* One of your 40 syslog senders stopped, and nobody noticed for two days.
* Cribl sources whose events say `host=localhost`, or have no host at all (datagen, raw TCP, REST collectors, PAN-OS CSV).
* Proving data completeness during a proof of value, or before a SIEM migration.

**Sender** means a device or host that sends events to a Cribl source. See the [glossary](glossary.md) for the other terms Pulse uses.

## Read the docs

### Getting started

* [Pulse documentation](README.md): this page.
* [Install Pulse](install.md): requirements, the three install methods and configuration.
* [First run and first day](first-run.md): deploy, the first heartbeats, and the first-day warm-up.

### Using Pulse

* [The screens](screens.md): Setup, Overview, Incidents and the sender page.
* [Policies](policies.md): maintenance windows, acknowledgements, mutes, HA clusters and classification rules.
* [Thresholds](thresholds.md): learned cadence and tolerance, and overrides.
* [Retire a sender](retire-a-sender.md): Retire… for a sender that is gone for good, and what happens if it sends again.
* [Ask Pulse](ask-pulse.md): asking questions, and the AI providers.

### Alerts

* [Notification channels](channels.md): presets, create-only `pulse_` IDs and Send test.
* [Alert routing and notify settings](routing.md): routes, Final routes, and the notify settings.
* [Alert payload and PagerDuty](alert-payload.md): the webhook payload and PagerDuty auto-resolve.

### How Pulse works

* [Architecture](architecture.md): how the data moves between Stream, Lake and Search.
* [The Stream pack](stream-pack.md): what the pack does on each worker group.
* [Sender names](sender-names.md): the rule chain, the verdicts and the Key Advisor.
* [The Search chain and refresh period](search-chain.md): the saved searches and the refresh period you choose.
* [Incident lifecycle](incidents.md): how incidents open, remind and resolve.

### Administration

* [What Deploy writes](deploy.md): what a deploy creates in Stream, Lake and Search.
* [Upgrading, backups and load switches](upgrading.md): reviewing changes, backups and switching loads.
* [Permissions and security](permissions.md): the Cribl API grants and external access.
* [Data and storage](data-storage.md): the datasets, the app's storage and removing Pulse.
* [Removing Pulse](remove-pulse.md): where Remove Pulse is, what it removes and what is left in place, and how to undo it.

### Troubleshooting

* [Health check](health-check.md): what each lane checks.
* [Health and Search runs](health-and-runs.md): the Health tab, the run Drawer, findings, Ask AI and Download for support.
* [Diagnostics bundle](diagnostics.md): building a bundle to send for support.
* [Common problems and known limits](common-problems.md): the usual fixes and the known limits.

### Reference

* [Glossary](glossary.md): the terms Pulse uses.
* [Saved searches](saved-searches.md): the `pulse_*` searches and their schedules.
* [Pack variables and heartbeat fields](pack-variables.md): the pack's variables and the fields of a heartbeat.
