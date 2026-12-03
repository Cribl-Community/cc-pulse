# Data and storage

* **Lake dataset** (`pulse_metrics`, plus its 5-minute rollup `pulse_metrics_5m`): one heartbeat per sender per minute. From pack 1.4.0 the dataset holds heartbeats only. Raw samples are no longer written to it.
* **App KV:** settings, overrides (mutes, thresholds, acknowledgements), inventory, HA clusters, classification rules, maintenance windows, sender keys per group, deployment records and the last two deploy runs, Search backups (5 rotating slots), and setup guidance state. AI API keys are written encrypted and cannot be read back by the browser.
* **Search lookups** (published from KV): there are four.
  * `pulse_overrides.csv`: mutes, thresholds and acknowledgements.
  * `pulse_assets.csv`: owners, criticality and HA clusters. Each row carries a `display_name`.
  * `pulse_maintenance.csv`: maintenance windows.
  * `pulse_names.csv`: sender names and their display names.
  * `pulse_state`, the scheduled search, reads three of these lookups: `pulse_maintenance.csv`, `pulse_overrides.csv` and `pulse_assets.csv`. Only `pulse_alert_missing` reads `pulse_names.csv`.
* **Data stays in your Cribl environment.** Pulse calls the Cribl Marketplace anonymously to check for app updates. Ask Pulse calls the AI provider you choose. Alerts go to the notification targets you set up. Nothing else leaves Cribl (see [Permissions](permissions.md) for the external hosts).

## Removing Pulse

Uninstalling the app does not remove what a deploy from Setup created in your environment, so the heartbeat history is kept. To remove it, delete:

* the `pulse_observer` route, the `cribl-pulse` pack and the `pulse_lake` destination on each worker group, then commit and deploy;
* the `pulse_*` scheduled searches, their notifications and the `pulse_*` lookups in Cribl Search;
* the `pulse_metrics` and `pulse_metrics_5m` Lake datasets (and `pulse_metrics_pq`, `pulse_metrics_pq_5m` if they exist), if you do not want to keep the history;
* any notification targets you created from Pulse, if nothing else uses them.
