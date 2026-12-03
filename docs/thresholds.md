# Thresholds

Pulse does not ask you for a host list or a fixed timeout. It learns how often each sender normally sends, and sets a tolerance from that. This page explains the rule, how to preview a change on the **Thresholds** page (*Settings → Thresholds*), and how to override one sender.

## Learned cadence and tolerance

For each sender, Pulse learns its **learned gap**: the normal time between its events. A sender is *late* when it has been silent for 60% of its tolerance, and *missing* when it has been silent for longer than its tolerance.

The tolerance comes from one formula:

```
tolerance = clamp(K × learned gap, minimum, maximum)
```

* **K** is the multiplier, by default 3 ×.
* **Minimum tolerance** is the floor, by default 5 minutes.
* **Maximum tolerance** is the ceiling, by default 4 hours.

A sender that sends every 10 seconds gets the minimum. A sender that sends once an hour gets three hours, which is inside the ceiling. A sender that sends once a day is held to the maximum.

New senders stay in *learning* until Pulse knows their normal cadence, which takes about 10 minutes of activity. Learning senders do not alert.

## Preview a rule

The **Thresholds** page lets you test a rule before it goes live.

1. Move the **K × learned gap**, **Minimum tolerance** or **Maximum tolerance** slider. The minimum and maximum use a log scale.
2. Read the **Every sender against the rule** chart. Each dot is a sender. A dot above the red line is missing, and a dot in the late band is late. The live rule is drawn for comparison.
3. Read **Impact vs live**: how many senders would be missing and late now, and how many alerts the rule would have sent over the range.
4. Read **Changes state** to see which senders change state.
5. Select a dot to replay that sender's silences over the range. Its learned gap and tolerance are shown beneath the replay.

The **Show** list limits the chart to all senders, critical (P1) senders only, or one worker group.

Nothing changes while you preview. Use **Reset to live** to go back to the current rule. Select **Save rule** to apply it.

## Save a rule

When you save a rule, the Pulse pages use it at once. The scheduled alert searches in Cribl Search keep running the previous rule until you re-apply alerting from *Settings → Setup*. The **Rule saved** message links to that step.

## Overrides

Some senders need a different tolerance from the rule. You can set an override for one sender:

1. Open the sender's page.
2. In the **Alerting for this sender** card, enter a **Tolerance override (seconds)**.
3. Select **Save override**.

A sender with an override keeps that tolerance, and the rule does not apply to it. The Thresholds page marks such a sender as *per-sender override* in its replay. To go back to the rule, select **Use the rule** in the same card.

The **Tune threshold** button on the sender page opens the Thresholds page for that sender, so you can preview the rule against it.
