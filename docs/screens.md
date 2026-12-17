# The screens

This page describes the main screens in Pulse: Setup, Overview, Incidents, Worker groups, the sender page and Sender names. The sidebar lists Overview, Incidents, Senders, Worker groups and Sender names. Setup lives under *Settings*.

## Setup

*Settings → Setup* is where you deploy Pulse to your worker groups. It shows one plan for the whole fleet, in three views:

* **Overview.** A summary of the Stream and Search parts, the Health check once Pulse is deployed, and **Deploy everything**, which deploys both.
* **Stream.** The worker groups. Tick a worker group to include it. A group with no workers cannot be ticked. In **Sources to watch**, *All* watches every Cribl source in the group, and *Pick* opens a drawer where you tick individual sources. **What the deploy does** shows, for each ticked group, that Pulse installs or upgrades the pack, the destination and the route, then commits and deploys. An unticked group shows *not in this deploy*. **Deploy Stream** deploys only the worker groups.
* **Search.** The *Before you deploy* card (how often Pulse checks, the Refresh period, and where alerts go), the **Cribl Search alerts** card, the channels, the routes and the notify settings. Nothing here is written until you deploy. **Deploy Search** deploys only the saved searches, notifications and lookups.
* **Show the plan** opens the run view, with one row per step. Each Deploy button asks for one confirmation, then runs the plan in that view. Do not close the tab while it runs.

## Overview

Overview answers one question: who stopped sending, and why.

* **Summary.** One sentence on what is wrong right now. **Ask Pulse** opens a box that answers questions in plain language. See [Ask Pulse](ask-pulse.md).
* **Health tiles.** The share of senders reporting now, how many are missing (and how many of those are critical), and availability compared with the previous period.
* **Fleet heartbeat.** Events across every watched Cribl source. The dashed line is the number of senders reporting. A red band marks when fewer senders reported than usual.
* **Needs attention.** Missing senders first, then by criticality, then by how far past their tolerance. *Ack* acknowledges a sender until it sends again. See [Policies](policies.md).
* **Time range.** One range for every chart on the page.
* **New since last acknowledged.** New sources and senders, shown until acknowledged. The Sender names nav item and the Overview title count them.

### New sources and senders

A **new source** is a Cribl source in a watched worker group, from its config listing or heartbeats, that Pulse has not seen before. A **new sender** is a sender that sends to a source Pulse already knows. Only watched groups are checked. The first load records what it sees as known, so an existing install does not list its whole fleet as new. A key change renames senders on a source: the new names replace the old and are not reported as new. Many new senders on one source in one refresh show as a single **burst** row, and items beyond the list's limit show as one **over-cap** row.

* **Acknowledge** clears one item, and a Toast with **Undo** lasts 10 seconds. **Acknowledge all** asks for confirmation and shows the count. Acknowledgements are shared by all users. Applying a sender key on a source acknowledges that source.
* **Measure keys** on one source's row sends extra rows for that source only, for 5 minutes. Nothing else changes.

## Incidents

The Incidents page lists every silence that went past its tolerance in the range you pick. Silences that started together on one Cribl source are merged into one entry.

* The tiles at the top count incidents in the range and how many are still open, shared causes (several senders that stopped within 2 minutes), flapping senders, and availability.
* The **Timeline** tab shows incidents per hour, stacked by reason, and a feed of each incident with its sender and its Cribl source, newest first.
* The **Least available** tab ranks senders by availability, least available first.
* The **Flapping** tab lists the senders with three or more incidents in the range, which often means their tolerance is too tight.

How an incident opens, reminds and resolves is described in [Incident lifecycle](incidents.md).

## Worker groups

The Worker groups page shows each worker group and the Cribl sources on it.

* For each worker group: its health, the number of senders, the number of Cribl sources, and how many senders are missing and late.
* For each Cribl source: its health, how many senders report now out of the total, the number missing, and the mix of states.
* Select a group or a source to see its senders, their state, criticality and owner.

## The sender page

Select any sender name to open its page. It answers: why is this one missing?

* **Actions.** *Acknowledge* (it ends when the sender sends again, or after a day), *Mute 4 h*, *Tune threshold* and *Edit sender info*.
* **The numbers behind the alert.** How long the sender has been silent, how often it normally sends, the tolerance that gives, and its availability.
* **Why it is missing.** How Pulse identifies this sender, and the most likely cause. When several senders stopped together on the same Cribl source, Pulse points at a shared cause, such as a deploy, a network segment or a common forwarder.
* **Activity.** Events per 5 minutes over 6 hours, or per 10 minutes over 24 hours. Shaded areas are silences, red when longer than the tolerance. Sender info (owner, criticality, runbook) sits beside the chart.
* **Checks.** The reasoning, one line per check: past tolerance or not, whether the Cribl source still receives from other senders, and whether the worker group is still sending.
* **Alerting for this sender.** The tolerance the learning rule gives, and an override if you want a different one. See [Thresholds](thresholds.md).

## Sender names

The Sender names page shows how Pulse finds each sender's name in every Cribl source, and how to fix it when the `host` field is missing or useless. The full rule chain is in [Sender names](sender-names.md).

### The Cribl sources table

The table has one row per Cribl source, worst first. Its columns are:

* **Cribl source** and its worker group.
* **Name quality**: the verdict for the source. It is one of four:
  * **Identified**: the senders have real names, not only IP addresses.
  * **By sender IP**: Pulse uses the sender IP address as the name. This is common behind relays and NAT, which can hide the real senders.
  * **Unreliable**: the names are placeholders, such as `localhost`, so senders cannot be told apart.
  * **One per source**: the whole Cribl source is one entity. Pulse still alerts when it goes quiet, but it cannot name the senders.
* **Senders**: the number of senders on the source.
* **Found by**: the rule that matched each sender, such as the host field or the sender IP.
* **Sender names**: the first few names. A received name that a display name replaces is shown in grey beside it.
* **Key rule** and **Check**: the saved rule, and the result of a check of the source against its samples.

For a source marked *Unreliable* or *One per source*, select **Choose key** to open the Key Advisor. It listens to the Cribl source for a few seconds, suggests rules from real events, and shows which sender each rule would give. Apply the rule to the worker group from the drawer. Use **Check all sources** to score every source at once, without changing any key.

### Display names

The **Display names** card overrides a received name that is hard to read. Alerts and the app then show the display name.

* **Add** creates a display name for one received name.
* **Paste CSV** takes lines of `received,name` from a spreadsheet. Preview them first, then save the valid rows. A header row `received,name` is ignored.
* Each row shows the received name, the Cribl sources it appears on, the display name, and when it was last seen. A name not seen for 24 hours is marked as such.
* Saving a change replaces the Search lookups `pulse_names.csv` and `pulse_assets.csv` after you confirm.

The received name is the key Pulse receives in heartbeats. It does not change in searches or links.

## See also

* [Ask Pulse](ask-pulse.md)
* [Policies](policies.md)
* [Thresholds](thresholds.md)
* [Glossary](glossary.md)
