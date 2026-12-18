# Sender names

Sender names shows how Pulse names each sender in every Cribl source it watches, even when the host field is missing or useless. It is the page under **Sender names** in the app; the route is `/sender-names`.

![Sender names: how the pack names the sender](images/03-sender-names.svg)

## The rule chain

For each event on a Cribl source, Pulse first checks whether a key rule is set for that source in `PULSE_KEYS`. If one is, Pulse uses that rule chain, for example `kv:devname | ip` or `csv:2` (PAN-OS serial). If none is set, Pulse runs the automatic chain and the first usable value wins:

1. **host**: the host field, unless it is a placeholder.
2. **Common host fields**: hostname, host.name, Computer, device_name and similar.
3. **Syslog header**: the hostname in an RFC 3164 or RFC 5424 header.
4. **kv:devname**: `devname=` in the raw event (Fortinet).
5. **kv:dvchost**: `dvchost=` in the raw event (CEF).
6. **Sender IP**: the port is stripped, and IPv6 is handled. Shown as *the sender IP*.
7. **Cribl source**: nothing found, so the whole Cribl source is one entity.

Rules every step follows:

- Placeholder values are skipped: `localhost`, `127.0.0.1`, `::1`, `unknown`, `-`, `none`, `null` and similar values listed in `PULSE_WEAK_HOSTS`.
- The rule that matched is kept in `asset_src`, so the page can show how each sender was found.
- An optional case rule (`PULSE_ASSET_CASE`) can keep, lower or shorten names: `WEB01.corp.local` becomes `web01` with `short`.

## Key rule syntax

A key rule tells Pulse where to read the sender name in each event. Set it in the **Key rule** field of the Key Advisor. Chain several rules with `" | "`, for example `json:deviceName | ip`: Pulse uses the first one that returns a usable value.

| Rule | What it does |
|---|---|
| `host` | Uses the host field of the event. |
| `field:hostname` | Uses the parsed field `hostname`. |
| `field:host.name` | Uses the parsed field `host.name`. |
| `json:deviceName` | Reads `deviceName` from the raw event, when the event is a JSON object. |
| `json:observer.hostname` | Reads the nested path `observer.hostname` from the raw event, when it is a JSON object. |
| `kv:devname` | Reads `devname=` from the raw event (Fortinet). |
| `csv:2` | Uses the second comma-separated value of the raw event (PAN-OS serial). |
| `syslog` | Uses the hostname in the syslog header (RFC 3164 or RFC 5424). |
| `ip` | Uses the sender IP, with the port stripped. |
| `regex:dvc=(\S+)` | Uses the first capture group of the pattern on the raw event. |
| `none` | Uses no sender name: the whole Cribl source is one sender. |
| `json:deviceName \| ip` | Reads `deviceName` from the raw JSON. When it is missing, uses the sender IP. |

`json:` reads the raw event when it is a JSON object. When Cribl has already parsed the JSON into fields, use `field:` with the same path.

## The four verdicts

Sender names gives each Cribl source one of four verdicts. The labels are the ones shown in the **Name quality** column and the metric cards.

| Verdict | Meaning |
|---|---|
| **Identified** | Names come from the host, a host field, syslog or a key rule. |
| **By sender IP** | Works, but relays, NAT and load balancers merge senders behind one IP. |
| **Unreliable** | Placeholder or free-text names. Pick a key. |
| **One per source** | No sender name: the whole Cribl source is one entity. |

Only **Identified** and **By sender IP** are healthy. **Unreliable** and **One per source** raise a check in Health with a link to Sender names.

## Check all sources

**Check all sources**, above the table, scores the sender key of every Cribl source at once. It captures each source live (10 seconds, two sources at a time, never stored) and changes no key. Each row's **Check** column then shows the result:

| Result | Meaning |
|---|---|
| **OK** | The saved key, or the automatic chain, is the right one for this source. |
| **Better key** | Another rule finds more senders on the same events. The cell shows the rule and how many senders it finds. |
| **Looks like a relay** | Many devices arrive from one sender IP. Pick a key that is inside the event. |
| **No events** | Nothing arrived during the capture. |
| **Capture failed** | The capture did not run, for example because a worker has `remote_capture` disabled. |

*N names would change* under a result counts the senders that a new key would rename. Click a result to open the Key Advisor on that source. On a first run, follow [Check the sender names](first-run.md#check-the-sender-names).

## The Key Advisor (Choose key)

Use the **Choose key** button on a Cribl source (**Change** when it is already identified) to open the Key Advisor. It works on a live capture:

1. Opening the drawer captures the Cribl source live: 10 seconds, up to 100 events, never stored.
2. It ranks every candidate key on those events. Or select a name in an event and choose **Which rule finds it?** to list the rules that return it.
3. Pick one and choose **Apply plan**. Pulse sets `PULSE_KEYS` on the worker group, then commits and deploys. New heartbeats use the key within a minute of the deploy.

If the capture returns no events or fails (for example, a worker has `remote_capture` disabled), the advisor reads raw samples from the dataset instead. Only groups still on pack 1.3.0 write those. **Capture 25 s** tries again with a longer capture. If the saved keys do not load, the **Key rule** column shows *Keys did not load* and the button is disabled until they do.

Every heartbeat records the rule that matched in `asset_src`. The **Found by** column shows it, and the **Key rule** column shows the rule saved in `PULSE_KEYS`.

## After you change a key

When you change the key of a Cribl source, its senders get new names. The source then shows a notice:

- **Waiting**: the count has not yet had time to see the new names. It shows when the count updates.
- **Late**: the count should have updated by now, but has not. Check the source, or use **Count now**.
- **Counted**: the senders have been counted under the new key.

**Count now** counts the senders of the changed key on demand. It is read-only: it shows a summary sentence and changes nothing in the app or in Search.

**Retire old names** retires the old sender names of the changed key. They leave at once, on every refresh period: a retired name is not counted, not listed and never alerted. Pulse asks you to confirm first, because this rewrites the Search lookup `pulse_overrides.csv`, and each retired name gets a note that says why. Clearing a tick in the list only leaves that name out of the retire. If an old name sends again, for example when you revert the key, it comes back as new on its own: there is nothing to undo. See [Retire a sender](retire-a-sender.md).

Earlier versions of Pulse muted the old names instead. Such a mute stays until it ends, and clearing a tick does not unmute a name that is already muted. To unmute one early, open its sender page and choose **Unmute**.

## During a gap

When the daily count is missing or failed, **Sender names** shows a notice with a **See why** link to [Health and Search runs](health-and-runs.md). Below it, a census table lists, for each Cribl source, the senders the last census found.

| Column | Meaning |
|---|---|
| **Source** | The Cribl source. |
| **Senders** | How many senders the census saw. |
| **Sample names** | Opens a Drawer with a few example sender names. |

Key hints in the Sample names Drawer:

- **ip**: the names are IP addresses. Choose a key that carries a host name.
- **host**: the names are host names. Check that they are the ones you expect.
- **custom rule**: a rule you wrote found the names. Check the rule if they look wrong.

In the load picker, the **senders** count shows how many senders the last census found, and a recommendation suggests the load that fits that count.

## Display names and received names

A **received name** is the name Pulse gets from the event. It stays the key for incidents, acks and links. A **display name** is a label you set to replace an unreadable received name. Only the label changes, not the Stream pack.

For example, `192.0.2.10` can show as `fw-paris-01`. Alerts then read `fw-paris-01 (192.0.2.10)`. Add display names in **Sender names → Display names**, or in the drawer.

Display names are stored in the app's KV store. Each save, and each deploy, republishes two Search lookups: `pulse_assets.csv` (its `display_name` column, read by `pulse_state`) and `pulse_names.csv` (read only by `pulse_alert_missing`, for the alert label). Paste `received,name` lines to add many at once; a header row is ignored. A name you remove from the app is removed from both lookups the next time they are published.
