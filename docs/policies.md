# Policies

Policies decide when silence is expected, which senders cover for each other, and how new senders are classified. Open them from *Settings → Policies*, which has three tabs: **Maintenance**, **HA clusters** and **Classification**.

## Maintenance windows

A maintenance window says that silence is expected. Inside a window, a silent sender is not alerted and shows as *Maintenance*.

To schedule a window:

1. Choose **Applies to**: *Everything*, a worker group, or one Cribl source on a worker group. The helper text shows how many senders the scope covers today.
2. Choose **Starts**: *Now*, *In 1 hour*, *Tonight at 22:00* or *In a day*.
3. Enter **Lasts (hours)**, and an optional **Reason**.
4. Select **Schedule window**.

The most specific window wins: a Cribl source first, then a worker group, then everything. One window per scope is active at a time.

The **Windows** list shows each window as *Active*, *Scheduled* or *Ended*, with its time range and reason. Select **End now** on an active window, or **Cancel** on a scheduled one, to remove it. Pulse asks you to confirm first. The affected senders alert normally again.

Saving a window publishes it to the Search lookup `pulse_maintenance.csv`. The senders it covers change state at once.

## Acknowledgements and mutes

Two actions quiet a sender without changing its configuration:

* **Acknowledge** tells Pulse you know about a silence. Pulse asks you to confirm first. The acknowledgement ends by itself when the sender sends again, or after a day at most, so a new silence alerts normally. **Remove acknowledgement** on the sender page ends it early.
* **Mute 4 h** stops alerts for a sender for four hours. Use it for a sender you expect to stay quiet for a while. **Unmute** ends it early. Ask Pulse can propose a mute of a different length.

Both are on the sender page. You can also acknowledge a missing sender with **Ack** in the **Needs attention** list on Overview. Acknowledged and muted senders show their own state, *Acknowledged* or *Muted*, on the screens.

## HA clusters

An HA cluster groups senders that back each other up, such as a firewall pair, domain controllers or a load-balanced pool. A silent member stays *Covered by HA* while enough of the other members keep sending. Pulse alerts only when the cluster itself is at risk.

To create a cluster on the **HA clusters** tab:

1. Enter a **Name**.
2. Enter **Members**: at least two sender names, separated by commas. Pulse checks each name against the senders it knows.
3. Select **Create cluster**.

Each cluster section shows how many members are sending, and the **Minimum share up**. The default is 50%. Set your own value on the cluster and Pulse alerts when fewer than that share of its members send.

Cluster membership is stored with each sender. Classification rules can set it too.

## Classification rules

Classification rules give new senders an owner, a criticality, an environment and an HA cluster, the moment they appear. Use them when a name tells you what the sender is.

To add a rule on the **Classification** tab:

1. Enter **Sender name matches**, a regular expression that is not case-sensitive, for example `^fw-|^pa-`.
2. Optionally enter **On sources matching**, to limit the rule to Cribl sources whose name matches.
3. Set **Criticality**, **Owning team**, **Environment** and **HA cluster** as needed.
4. Check the line *Matches N senders today*, then select **Add rule**.

Rules are applied in order, and the first match wins. A value you type for a sender on its own page always wins over a rule. Each saved rule lists how many senders it matches, and **Remove** deletes it.

Saving a rule publishes it to the Search lookup `pulse_assets.csv`.
