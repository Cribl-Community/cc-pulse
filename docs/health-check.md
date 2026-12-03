# Health check

The Health check card sits under **Settings → Setup**. It reads only (GET requests) and never starts a search job. Its rows are grouped into five lanes, in this order:

| Lane | What it checks |
|---|---|
| **Stream** | On each deployed worker group: the Pulse pack version, the `pulse_observer` route (present, enabled, first and not final) and the Lake destination. |
| **Lake** | The heartbeat dataset (`pulse_metrics`) and its 5-minute rollup, and how old the newest heartbeat is. |
| **Search** | The saved searches and lookups: are they deployed by this Pulse version, enabled and on the expected schedule, did the last run finish on time, and is the rollup up to date. |
| **Alerts** | Whether an alert channel other than in-product notifications is set, whether every notification target in use still exists in Cribl, and whether alerts can fire now. For example, *Alerts are paused until &lt;time&gt; UTC* while the rollup is not yet 24 h old. |
| **Sender names** | Whether each Cribl source has real sender names, or only *Unreliable* or *One per source* verdicts. See [Sender names](sender-names.md). |

Each row has a status: **OK**, **Warning**, **Problem** or **Not checked**. The header says how many problems and warnings there are. A row with a **Fix** button links to the page where you can make the change.

Use **Download diagnostics…** in the card header to save a zip for support. See [Diagnostics](diagnostics.md).
