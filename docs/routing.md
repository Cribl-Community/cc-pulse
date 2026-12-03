# Alert routing

By default every alert goes to the targets under *Everything else*. Routes let you send some alerts elsewhere. Configure them in *Settings → Setup → Search → Routing*. The targets themselves are set up under [Notification channels](channels.md).

## Routes

- **Routes are ordered.** Pulse checks them top to bottom. You can have up to 5 routes. Use the up and down arrows to reorder them.
- **Matchers** decide whether a route applies. A route can match on:
  - **Alert kinds:** *Missing sender* (`missing`, a sender went silent), *Source down* (`source_down`, a whole Cribl source stopped sending) and *Digest* (`digest`, a grouped summary). Empty means all kinds.
  - **Max criticality:** the route applies to senders at this criticality or more critical (*P1 only* to *P1–P4*). *Any criticality* matches every alert.
  - **Team:** the sender's owning team, as set on the sender page or by a classification rule.
  - **Source:** a single Cribl source. *Any source* matches every one.

  All matchers on a route must match (they are AND-ed). A route with no matchers matches every alert.
- **Final routes.** When a route is marked *Final* and matches an alert, no later route sees that alert. Alerts that match no final route fall through to the next route and, if nothing else matches, to *Everything else*. Non-final routes do not stop later routes, so one alert can reach several routes. The count and the *(+N more: …)* list in a route's message cover only the alerts that route received.
- **Everything else** is the default route. It receives every alert that no final route matched. It uses the targets you set under *Channels*. It is always last and cannot be removed.
- **Notification IDs.** Each saved search keeps its `pulse_` prefix. Every notification has one target. The first default target gets `<search>_notification`, and each further default target gets `<search>_notification__<targetId>`. A route is `<search>_route_<rid>`, where `<rid>` is `r1` to `r5` and stays the same when you edit or reorder the route. Each target of a route gets its own notification, `<search>_route_<rid>__<targetId>`. When a search writes result slots, `_s1` to `_s4` copies such as `<search>_notification_s1` hold the extra result slots of the same notification. The roll call uses `pulse_roll_call_notification`, or `pulse_roll_call_notification__<targetId>` per target. The older IDs from before this scheme, which end in `_slack` or `_json`, are disabled, never deleted. Pulse cannot delete notifications, so you can remove a disabled one yourself in Cribl Search.
- **Message format per target type:**

  | Target type | Format | What it sends |
  |---|---|---|
  | Slack | Slack message (`slack`) | One line in Slack mrkdwn with a link to the incident view |
  | Email, bulletin, SNS, PagerDuty | Text (`text`) | The alert sentence, counts and links. PagerDuty gets the summary line, up to 1,000 characters, with severity from the route |
  | Generic webhook, Teams | JSON (`json`) | The Pulse alert event v1 described in [Pulse alert event v1](alert-payload.md), as a JSON string |

- **Removed routes are disabled, not deleted.** When you delete a route, change it so it no longer matches its saved search, or switch a channel off under *Channels*, Pulse disables the notification that belonged to it the next time you apply the plan. A disabled notification stays visible in Cribl and sends nothing. Pulse cannot delete notifications, so you can remove a disabled one yourself in Cribl Search if you no longer need it.

## Settings

The **Notify** card in *Settings → Setup → Search* has three options. They decide which incident events are sent, and how often. The incident events themselves are described in [Incident lifecycle](incidents.md).

- **Send recovery notifications** (default on). When off, every route sends only `opened` and `reminder` events, and no `resolved` or `expired` events.
- **Remind every (hours)** (default 0). When above 0, an open incident sends a `reminder` every that many hours. 0 turns reminders off.
- **Quiet period per sender (minutes)** (0 to 1440, default 0 = off). It stops a flapping sender from alerting on every flap. After a sender's `opened` is sent, a new incident for the same sender within that many minutes is written as `held` and not sent. When the quiet period is up and the sender is still missing, Pulse sends that incident's `opened`. If the sender is back first, the held incident is dropped with no message and no `resolved`, because nothing was announced. Only `opened` starts a quiet period: `resolved`, `expired` and `reminder` events are always sent as before, so PagerDuty Events v2 still auto-resolves. The sender stays on the board as missing the whole time; unlike *Mute*, only the repeated messages stop.

  The quiet period applies to sender incidents only, not to source incidents. It is checked once per Search load cycle: every 5 minutes, every 15 minutes or every hour, so on *Every hour* a quiet period under 60 minutes does nothing. *Economy · once a day* sends no incident alerts, so the field is disabled there. If one Pulse run is skipped or finds no fresh data, a flapping sender can alert one extra time. A new quiet period takes effect when you deploy Search; until then, Setup shows it as a change not deployed yet.
