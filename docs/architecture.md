# Architecture

Pulse watches your data without changing where it goes. It has three parts that work together: a Stream pack that counts events, a Lake dataset that keeps the counts, and Cribl Search jobs that decide whether a sender is still reporting. The Pulse app reads the results and shows them to you.

![The Pulse data cycle: Stream, Lake, Search and the app](images/data-cycle.svg)

## The parts

* **Cribl Stream (the pack).** The `cribl-pulse` Stream pack runs on each worker group you watch. It takes a copy of every event, keeps one heartbeat per sender per minute, and sends that heartbeat to the Lake. Your original event continues to your SIEM unchanged. See [Stream pack](stream-pack.md).
* **Cribl Lake.** The heartbeats are stored in the `pulse_metrics` dataset, and a 5-minute rollup is kept in `pulse_metrics_5m`. Each sender adds one heartbeat per minute, so the dataset stays small.
* **Cribl Search.** Pulse installs a chain of scheduled searches named `pulse_*`. They read the heartbeats, work out each sender's usual cadence, open and resolve incidents, and send alerts. How often they run is your choice; see [Search chain](search-chain.md).
* **The Pulse app.** The app shows the latest snapshot in Overview, Senders and Incidents, and stores its settings, mutes, acknowledgements and inventory in the app's own KV store. Pages read the snapshot, so opening Pulse costs Cribl Search almost nothing.

## The data cycle

1. **Copy.** Each watched Cribl source sends events through the route `pulse_observer`, which is at the top of the table and does not stop the event from continuing. The pack's pipeline finds the sender name, keeps one event per Cribl source and sender per minute, and emits the metric `pulse.heartbeat`.
2. **Store.** The heartbeat lands in `pulse_metrics`. Every 5 minutes, `pulse_rollup` writes the 5-minute rows to `pulse_metrics_5m`.
3. **Decide.** `pulse_state` reads the heartbeats and writes a snapshot of every sender. The incident writers open, remind and resolve incidents from that snapshot, and the alert searches send notifications to your targets.
4. **Show.** The app reads the latest snapshot. When you apply settings from Setup, the app publishes the lookups (overrides, the sender inventory, display names and maintenance windows) that the searches use.

## Where your data goes

The heartbeats, incidents and lookups all stay in Cribl Stream, Lake and Search. Only three things leave Cribl: Pulse calls the Cribl Marketplace anonymously to check for app updates, Ask Pulse calls the AI provider you choose, and alerts go to the notification targets you set up. Nothing else leaves Cribl.

## Next

* [Stream pack](stream-pack.md): what the pack does to each event.
* [Search chain](search-chain.md): the scheduled searches and the refresh period you pick.
* [Sender names](sender-names.md): how a sender is named.
