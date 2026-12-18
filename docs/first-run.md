# First run and first day

This page takes you from a fresh install to the first live data, and explains the warm-up that Pulse runs before it sends incident alerts.

## Getting started

Open **Settings → Setup**. In the **Stream** view, tick the worker groups you want Pulse on and choose **All** or pick sources for each group. Then, in the **Overview** view, click **Deploy everything**. One confirmation applies Stream (pack, route, destination and commit on each ticked group), the Lake dataset, and the Cribl Search saved searches, notifications and lookups in the same run.

Before you start, check the [install requirements](install.md#before-you-install).

## Settings → Setup

Setup is one page with three views: **Overview** (the summary, the Health check and **Deploy everything**), **Stream** (the worker groups and **Deploy Stream**) and **Search** (the Refresh period, the Cribl Search alerts, channels, routes and **Deploy Search**). Until the first deploy, Setup shows these as three guided steps (Choose worker groups, Set up alerts, Deploy), with *Skip the guide* to see the views directly.

* **Worker groups table** (Stream view). Each row is a worker group. Ticking a row selects the group. The **All / Pick** cell opens the Cribl source drawer: **All** covers every Cribl source in the group, and **Pick** lets you tick individual sources. Apply saves the choice, and Cancel leaves the row as it was. A filter box narrows the table, **New groups: All / Pick** sets how newly created groups are handled, and **Refresh** reloads the fleet.
* **Cribl Search alerts** (Search view). **Deploy Search** installs the saved searches, notifications and lookups. **Deploy everything** in Setup's Overview view installs them with the worker groups. The card's title row holds the **Schedules enabled** switch. A warning appears when some searches are outdated. The ⋯ menu holds **Backups…** and **Download diagnostics…**.
* **Summary bar.** Shows what the current selection will do: the ticked groups, their Cribl sources and, for Deploy everything and Deploy Search, the alerts. After a deploy it also shows *Last deploy <time> UTC* and **Show the past run**.
* **Show the plan** opens the run view: a table per lane with the step, its status, how long it took and its result. Before a deploy every step is waiting.
* **Deploy everything** (or **Deploy Stream** / **Deploy Search**) asks for confirmation, then opens that same view and applies the plan. While the steps run, the view says *Do not close this tab yet*, and the browser asks before the tab is closed. A failed row shows the error, with *Copy the error*, *Retry from here* and *Skip*. When the run finishes, **Show the past run** opens the last one.

**Demo data.** When Pulse runs in demo mode (`npm run dev`), Setup shows a five-group demo fleet and nothing is sent to Cribl. Deploy is disabled on demo data, and the page shows *Demo data — open Pulse in Cribl to deploy.*

### Typical Workflow

1. **Deploy.** Open **Settings → Setup**, tick the worker groups and the Cribl sources to watch in the **Stream** view, then click **Deploy everything** in the **Overview** view. One confirmation installs the pack, the route, the destination and the dataset, commits and deploys each ticked group, and installs the scheduled searches and notifications in Cribl Search. Schedules change only on that deploy.
2. **Sender names.** Once the first heartbeats are in, check that each Cribl source shows the number of senders you expect, and fix the ones that do not. Do not skip this step. See [Check the sender names](#check-the-sender-names).
3. **Overview.** Start your day here. The Incidents page shows history, and Policies holds maintenance windows, HA clusters and rules. See [The screens](screens.md).

### First run

Deploy Pulse from Setup: tick the worker groups, choose the Cribl sources, and click **Deploy everything**. Heartbeats take about 15 minutes to arrive after that, so the first results are not instant. Each new sender needs about 10 minutes of activity before Pulse knows its normal cadence, and until then it shows as *learning*.

Pulse shows one of three setup states:

| State | What Overview shows | What to do |
|---|---|---|
| Not deployed | *Pulse isn't watching anything yet*, with a **Set up Pulse** button | Run the deploy from Setup |
| Waiting | *No senders yet*. Setup's Overview view shows *Heartbeats take about 15 minutes* | Wait about 15 minutes, then click *Refresh* |
| Ready | Live data | Nothing. New senders are learned on their own. |

On the first visit in the *Not deployed* state, Pulse opens a short setup guide. To show it again, open **Settings → General** and click *Show the setup guide*.

### Run the setup guide again

On a deployed install, the Setup overview has a **Run the setup guide again** button. It appears on the Setup overview only, not on the Stream or Search views. Use it to change the worker groups, sources, sender keys, refresh period or channels with the same guide you saw on the first run.

The guide starts from what runs today: the groups and sources Pulse watches, its sender keys, refresh period and channels. Nothing is changed until you confirm a step:

* **Choose worker groups.** The groups that Pulse already runs on are ticked, with their watched sources. Each unticked deployed group stays as it is: the guide never removes Pulse from a group, and it leaves unticked deployed groups exactly as they are. Groups that have no Pulse yet start unticked.
* **Listen.** A new group gets the full Listen step: it installs the pack and route, then listens for senders. **Listen on a deployed group is probe-only.** It only sets the probe on that group to find its senders and changes no pack, destination or route.
* **Sender keys.** Each source starts on the key Pulse uses today. When the recommended key differs, the row says *Today Pulse uses `<key>`* and you can pick the recommended key to switch.
* **Set up alerts.** Shows the same settings as the Search tab, including the quiet period. Opening it writes nothing.
* **Deploy.** Before anything is applied, the confirmation lists each key change as `group/input: old → new`, and shows the steps that will run. Nothing is applied until you confirm. If nothing has changed, the button reads **Nothing to deploy** and is disabled.

The re-run ends when you click **Skip the guide** or **Cancel** on the Listen step, when a Deploy succeeds, or when you choose **Finish** after *Nothing to deploy*. A failed Deploy keeps the re-run open, so you can **Retry** from the guide. After the re-run ends, Setup returns to the overview.

**Is Pulse working?** Open **Settings → Setup → Health check**. It groups its checks into lanes (stream, lake, search, alerts and Sender names) and shows each one as passing, a warning or a problem. **Check again** re-runs the checks on demand. The health check only reads Cribl's state. It starts no search job.

**Nothing to maintain.** There is no host list. Pulse learns which senders send to each Cribl source and how often. New senders are added automatically.

**Pulse remembers every sender for 30 days.** The deploy creates a `<dataset>_seen` Lake dataset, and a daily `pulse_seen` search writes one row per sender to it. A sender that stops sending stays on the Overview and Senders pages as *not seen since* its last heartbeat, and its incident stays open. After 30 days without a heartbeat, Pulse forgets the sender and closes its incident as *forgotten after 30 days*. See [Incident lifecycle](incidents.md).

## Check the sender names

Do this on every first run, once the first heartbeats are in (about 15 minutes after the deploy). Pulse watches **senders**, and it can only miss a dead sender it does not see. If a Cribl source names its senders wrongly, Pulse watches the wrong things, and nothing in Overview looks wrong:

* **Too few senders.** 40 firewalls sending through one syslog relay show as **one** sender (*By sender IP*). A whole Cribl source shows as one entity (*One per source*). Placeholder names such as `localhost` merge many devices (*Unreliable*). When one of those devices dies, the others keep the merged sender alive, so Pulse never reports it.
* **Too many senders.** A key that changes from event to event, such as a free-text field or a name with a process ID, splits one device into many. The same host seen as `web01` and `web01.corp.local` counts twice. These senders come and go, and each one that stops looks missing.

**1. Count the senders.** Open **Sender names**. For each Cribl source, compare the **Senders** column with the number of devices you know send to it: your CMDB, the syslog or firewall configuration, or the team that owns the devices. Read the examples in the **Sender names** column: they should be host names or addresses you recognise.

**2. Check the keys.** Click **Check all sources**. Pulse captures each Cribl source for 10 seconds and scores its sender key on those events. It changes nothing. See [Check all sources](sender-names.md#check-all-sources) for the results.

**3. Fix each source that does not match.**

| What you see | Fix |
|---|---|
| Fewer senders than devices: *One per source*, *Unreliable*, *By sender IP* behind a relay or load balancer, or *Better key* | **Choose key** opens the Key Advisor. Pick the rule that returns the real device name, often `kv:devname`, the syslog header or a host field, and choose **Apply plan**. |
| More senders than devices, or the same host under two spellings | Pick a stable key with **Choose key**. For a short name next to its FQDN, set the pack variable `PULSE_ASSET_CASE` to `short` on the worker group in Cribl. It applies to every Cribl source in the group, and a pack upgrade resets it (see [Pack variables](pack-variables.md)). |
| Names that are right but unreadable, such as IP addresses | Add [display names](sender-names.md#display-names-and-received-names). Only the label changes. |
| *No events* | The source sent nothing during the capture. Check again later, or check the source in Stream. |

**4. Count again.** New heartbeats use a new key within a minute of the deploy. Wait a few minutes, refresh Sender names, and check the **Senders** column again. Each new sender then needs about 10 minutes to learn its cadence.

**Fix the keys early, and cover the old names.** After a key change, the senders under the old names stop sending and turn missing. Pulse keeps tracking a silent sender for 24 h. Renaming many senders on one Cribl source at once can then open a Cribl source incident for the old names. On the first day, with Rollup on, Pulse sends no incident alerts, so fix the keys in the first hours after the deploy. Whenever you change the key of a source that is already alerting, first open a maintenance window of 24 hours on that Cribl source in [Policies](policies.md#maintenance-windows).

## First day

After your first deploy (or any deploy that leaves the rollup empty), Pulse **learns for a day** before it sends incident alerts. The states in the UI are live right away. That first install reads the rollup, and Cribl Search opens no incidents until the rollup's oldest bucket is at least 24 h old. Until then, Setup's health check and *Settings → Setup → Search* show when alerting begins.

A later deploy does not pause alerts that are already running. If Pulse is alerting from raw heartbeats, the deploy keeps that mode until the rollup is 24 h old, then offers *Deploy Search to switch*. If alerts are paused, the health check shows *Alerts are paused until <time> UTC*. To alert during the warm-up, set **Settings → General → Advanced → Rollup** to *Off* and deploy Search.

During a first-install warm-up, accept three limits:

* A sender that went quiet **before** the deploy is **never reported**. The first install does not read older raw data.
* A sender that dies **during** the warm-up gets **no alert of its own**. It shows as missing in the UI and in the first digest after the warm-up.
* **No incident alerts** fire during the first day. A reinstall or load switch keeps an existing rollup, so the warm-up does not restart unless the rollup is lost.

Once a day has no rollup gate and no first-day wait. It also sends no incident alerts: from its first roll call after the deploy, it sends one **daily brief of missing senders**, listing the known senders with no heartbeat in the last 24 hours. A brief is not an alert. It has no reminders and no resolved message, and it never reports a sender that was down for a few hours and came back before the brief. See [Once a day: a daily brief, not alerts](incidents.md#once-a-day-a-daily-brief-not-alerts). Until the first roll call has run, the pages are empty after a reload, and *Compute now* on the Overview loads the senders.

### First-run checklist

* Open **Settings → Setup**, tick one worker group in the **Stream** view, click **Deploy everything** in the **Overview** view (**Deploy Stream** alone skips Cribl Search), and wait about 15 minutes for the first heartbeats. Incident alerts wait until the rollup holds 24 h, unless Rollup is off.
* Open **Sender names**. Check that every Cribl source shows the number of senders you expect, with real names, run **Check all sources**, and fix each source that does not match. See [Check the sender names](#check-the-sender-names).

## Next Steps

* Learn how the data moves between Stream, Lake and Search: [Architecture](architecture.md).
* Set up alert channels: [Notification channels](channels.md).
