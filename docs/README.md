# Pulse guide

Pulse tells you which sender stopped sending to your Cribl sources, and why. This guide covers three things:

1. [How to set Pulse up](#1-set-up-pulse), from install to the first alert.
2. [How the data moves](#2-the-data-cycle) between Cribl Stream, Cribl Lake and Cribl Search.
3. [The three screens you use most](#3-the-screens): Setup, Overview and the sender page.

For permissions, notification payloads, the incident lifecycle and troubleshooting, see the [reference in the main README](../README.md).

---

## 1. Set up Pulse

Setup takes one deploy. Choose how often Pulse checks and where it alerts first, because the deploy installs both. Pulse shows you every change before it makes it, and you confirm once.

1. **Install the app.** In Cribl, open **Apps → Cribl Marketplace**, or use **Add App → Import from Git** or **Import from File**.
2. **Settings → Setup → Search: check the Search load.** *Economy · once a day* runs one roll call a day at the time and in the time zone you choose and sends no incident alerts. *Every hour* uses 145 searches a day and alerts about 90 minutes after a sender goes silent. *Every 15 minutes (recommended)* checks four times an hour (600 searches a day) and alerts about 27 minutes after. *Every 5 minutes (experimental)*, under *Advanced*, runs about 3× the searches of every 15 minutes and alerts about 11 minutes after; it is for short tests on a small fleet. See [Search impact](../README.md#search-impact) for the cost of each.
3. **Settings → Setup → Search: set up notifications.** By default alerts go only to Cribl's in-product notifications. Under **Channels**, add Email (when the org has Cribl's `system_email` target), Slack, Teams, PagerDuty or a webhook, and click **Send test**. Setup's *Before you deploy* card also has *Email me…*. Under **Routing**, send some alerts to another team if you need to.
4. **Settings → Setup: choose what to watch.** Tick the worker groups, and choose **All** or **Pick** sources for each one. Leave **Cribl Search alerts** ticked.
5. **Show the plan.** It lists every step in the order it runs.
6. **Deploy everything** and confirm. On each ticked worker group Pulse installs the `cribl-pulse` pack, the `pulse_lake` destination and the `pulse_observer` route, then commits and deploys. It creates the `pulse_metrics` Lake dataset and its `pulse_metrics_5m` rollup, then the `pulse_*` scheduled searches, their notifications and 3 lookups in Cribl Search.
7. **Wait about 15 minutes.** The first heartbeats arrive, then each new sender learns its normal cadence. The **Next steps** card on Setup tracks this: it suggests adding a channel and checking identity while you wait.
8. **Identity: check the sender names.** Every source should show real sender names. Fix any source marked *Unreliable* or *Source only* with **Choose key** (the Key Advisor).

Picking a Search load or a channel writes nothing to your scheduled searches until you deploy from Setup. If you change either one later, deploy again from Setup. The **Before you deploy** card on Setup shows these two choices (Search load and channels) before you click Deploy.

**Is Pulse working?** Open **Settings → Setup → Health check**. It groups its checks into lanes (stream, lake, search, alerts and identity) and shows each one as passing, a warning or a problem. **Check again** re-runs the checks on demand. The health check only reads Cribl's state; it starts no search job.

**Before you start**

* Cribl.Cloud or hybrid, with Cribl Search and Cribl Lake, on Cribl 4.20.0 or later.
* An admin who can install packs, change routes, commit and deploy on the worker groups you want to watch.

**What you see while you wait.** Pulse has three setup states:

| State | What Overview shows | What to do |
|---|---|---|
| Not deployed | A *Set up Pulse* screen | Run steps 2 to 6 |
| Waiting | *Waiting for the first heartbeats* | Wait about 15 minutes, then click *Refresh* |
| Ready | Live data | Nothing. New senders are learned on their own. |

A new sender needs about 10 minutes of activity before Pulse knows its normal cadence. Until then it shows as *learning*.

**Nothing to maintain.** There is no host list. Pulse learns which senders send to each source and how often. New senders are added automatically, and silent ones age out.

### First day

After your first deploy (or any deploy that leaves the rollup empty), Pulse **learns for a day** before it sends incident alerts. States in the UI are live immediately. That first install reads the rollup, and alerts start once its history is **24 h** old. Until then, Setup's health check and the Alerts page show when alerting begins.

A later deploy does not pause alerts that are already running. If Pulse is alerting from raw heartbeats, the deploy keeps that mode until the rollup is 24 h old, then offers *Deploy Search to switch*. If alerts are paused, the health check shows *Alerts are paused until &lt;time&gt; UTC*. Set **Settings → Rollup: Off** and deploy Search to alert during the warm-up.

During a first-install warm-up:

* A sender that went quiet **before** the deploy is **never reported**.
* A sender that dies **during** the warm-up gets **no alert of its own**. It shows as missing in the UI and in the first digest after the warm-up.
* **No incident alerts** fire during the first day.

Upgrades and load switches keep the rollup you already have, so you do not repeat the warm-up unless the rollup dataset is gone. Economy · once a day never uses this gate.

---

## 2. The data cycle

Pulse adds a small heartbeat beside your data. It never changes the events your other routes send to your SIEM.

![Pulse data cycle: the pulse_observer route copies events into the cribl-pulse pack, which writes one heartbeat per sender per minute to the pulse_metrics Lake dataset; scheduled Cribl Search jobs learn each sender's cadence, open incidents and send alerts; the Pulse app reads the latest snapshot](images/data-cycle.svg)

**Step by step**

1. **Stream: copy.** The `pulse_observer` route sits at the top of each watched worker group's routing table. Because it is not final, the original event carries on to your other routes, and Pulse works on a copy.
2. **Stream: one heartbeat per minute.** The `pulse_heartbeat` pipeline finds the sender name, even when `host` is missing or useless. It tries the host fields, the syslog header, `devname=` and `dvchost=`, then the source IP, unless you set a rule on the Identity page. It then keeps one event per source and `asset` per minute and turns it into the metric `pulse.heartbeat`. The metric carries the event count, bytes and event lag, with the worker group, input, `asset` and worker as dimensions.
3. **Lake: store.** The `pulse_lake` destination writes the heartbeats to the `pulse_metrics` dataset. With samples on, it also stores 3 short raw events per source every 15 minutes, which the Key Advisor uses.
4. **Search: decide.** On the recommended load, every 15 minutes `pulse_state` reads the heartbeats and works out each sender's learned cadence and tolerance (tolerance = K × the learned gap, kept between a minimum and a maximum; by default 3 ×, between 5 minutes and 4 hours). It gives each sender a state: *ok*, *late*, *missing*, *learning*, *muted* or *acked*. It applies your mutes, acknowledgements, maintenance windows and sender owners from the lookups.
5. **Search: alert.** Four minutes later the ledger searches open, remind and resolve incidents. Four minutes after that, the alert searches send what is new to your notification targets. When several senders go silent together, you get one alert for the shared cause, not one per sender. A sender that keeps flapping can be held to one alert per *Quiet period per sender* (Settings → Setup → Search → Notify): a new incident inside the quiet period waits, and alerts only if the sender is still missing when the quiet period is up.
6. **App: show.** The Pulse app reads the latest `pulse_state` snapshot, so opening a page costs Cribl Search almost nothing. Charts read the heartbeat dataset only when you open them. Mutes, acknowledgements and other settings you change are saved in the app's KV store and published to the Search lookups.

**Search load.** The schedule above is *Every 15 minutes (recommended)*. *Every hour* runs the same chain once an hour and alerts about 90 minutes after a sender goes silent. *Every 5 minutes (experimental)* runs it every 5 minutes and alerts about 11 minutes after. *Economy · once a day* runs one roll call a day and sends no incident alerts. Choose it in Settings → Setup → Search; it takes effect on the next deploy from Setup.

**Data stays in your Cribl environment.** Pulse calls no external system. The exception is Ask Pulse, and only if you choose Anthropic or OpenAI instead of the default Cribl AI.

---

## 3. The screens

The screenshots below use Pulse's built-in demo data. The numbers match the callouts.

### Setup: deploy Pulse to your worker groups

*Settings → Setup.* One page, one plan for the whole fleet. In this demo the load is not chosen yet, so the card recommends every 15 minutes. The facts line still shows the load the demo is storing, Every 5 minutes.

![Setup page with numbered callouts](images/screen-setup.png)

1. **Before you deploy.** Choose how often Pulse checks and where alerts go. *Email me…* sends through Cribl's email target. *Use every 15 minutes* takes the recommended load. Nothing here is written until you deploy.
2. **Tick a worker group** to include it. A group with no workers cannot be ticked.
3. **All or Pick.** *All* watches every source in the group. *Pick* opens a drawer where you tick individual sources.
4. **What the deploy does** for this group: install or upgrade the pack, the destination, the route, then commit and deploy. An unticked group shows *not in this deploy*.
5. **Cribl Search alerts.** Leave this ticked. **Schedules enabled** sits in the card's title row. The line under it shows what the searches read, where they notify and the Search load.
6. **Show the plan** opens the run view, one row per step. **Deploy everything** asks for one confirmation, then runs the plan in that view. Do not close the tab while it runs.

### Overview: start your day here

*Overview* answers one question: who stopped sending, and why.

![Overview page with numbered callouts](images/screen-overview.png)

1. **Summary.** One sentence on what is wrong right now. **Ask Pulse** answers questions in plain language, for example *which senders are missing on syslog?*
2. **Health tiles.** The share of senders reporting now, how many are missing (and how many of those are P1), and availability compared with the previous period.
3. **Fleet heartbeat.** Events across every watched source. The dashed line is the number of senders reporting; a red band marks when fewer senders reported than usual.
4. **Three questions.** Who stopped sending, which source is losing senders, and which team owns the gaps. *View* opens the list.
5. **Needs attention.** Missing senders first, then by criticality, then by how far past their tolerance. *Ack* acknowledges a sender until it sends again.
6. **Time range** for every chart on the page.

### Sender page: why is this one missing?

Click any sender name to open its page.

![Sender page with numbered callouts](images/screen-asset.png)

1. **Actions.** *Acknowledge* (ends when the sender sends again), *Mute 4 h*, *Tune threshold* and *Edit sender info*.
2. **The numbers behind the alert.** How long the sender has been silent, how often it normally sends, the tolerance that gives, and its availability.
3. **Why it is missing.** How Pulse identifies this sender, and the most likely cause. Here two senders stopped together on the same source, so Pulse points at a shared cause such as a deploy, a network segment or a common forwarder.
4. **Activity.** Events per 10 minutes. Shaded areas are silences, red when longer than the tolerance. **Sender info** (owner, criticality, runbook) sits beside the chart.
5. **Checks.** The reasoning, one line per check: past tolerance or not, whether the source still receives from other senders, whether the worker group is still sending.
6. **Alerting for this sender.** The tolerance the learning rule gives, and an override if you want a different one. **Same source** lists the other senders on this input.

---

## Where to go next

| You want to | Go to |
|---|---|
| Fix sender names that look wrong | **Identity** page, then **Choose key** (Key Advisor) |
| Add or test a notification channel | Settings → Setup → Search → Channels, then [Notification channels](../README.md#notification-channels) |
| Send some alerts to a different team | Settings → Setup → Search → Routing, then [Alert routing](../README.md#alert-routing) |
| Plan maintenance or set up HA clusters | Settings → Policies |
| See past incidents and flapping senders | **Incidents** page, then [Incident lifecycle](../README.md#incident-lifecycle) |
| Check which Cribl APIs Pulse calls | [Permissions](../README.md#permissions) |
| Remove Pulse | [Removing Pulse](../README.md#removing-pulse) |