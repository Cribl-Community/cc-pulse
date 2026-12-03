# What Deploy writes

Deploy, from **Settings → Setup**, is the only step that changes your Cribl configuration. It shows a plan first, and nothing is written until you confirm it.

![What Deploy writes](images/08-deploy-writes.svg)

## Stream

On each worker group you tick, Deploy:

* installs the `cribl-pulse` Stream pack at version **1.4.0**;
* creates or updates the `pulse_observer` route and the `pulse_lake` destination;
* commits the change and deploys the group.

Pack 1.4.0 has three functions (Code, Suppress and Eval) and no sample capture.

## Pack variables

Deploy sets the pack variables it needs:

* `PULSE_WORKER_GROUP` names the worker group the pack runs on.
* `PULSE_KEYS` holds the sender keys for that group.

An upgrade resets the pack variables, so Deploy re-applies `PULSE_WORKER_GROUP` and `PULSE_KEYS` on the next run. Check the plan before you confirm it.

## Cribl Search

When Search is included, Deploy installs the scheduled searches and notifications, and publishes these lookups:

* `pulse_overrides.csv`: mutes, thresholds and acknowledgements.
* `pulse_assets.csv`: owners, criticality and HA clusters. Each row carries a `display_name`, so a sender can show a friendly name while its received name stays the key.
* `pulse_names.csv`: the sender names and their display names, read only by the missing-sender alert (`pulse_alert_missing`).
* `pulse_maintenance.csv`: maintenance windows.

Before it overwrites anything in Cribl Search, Deploy saves the Pulse saved searches, notifications and lookups that exist now in a backup (see [Upgrading](upgrading.md#backups)). When the rollup has no data yet, Deploy also primes it from the last hour of heartbeats, as a step you can skip.

Search can take more than 30 s to save a saved search, and the app proxy gives up on a call after 30 s. When that happens, Deploy reads the saved search back for about 80 s more and confirms that it landed, instead of failing the step. The step result names the searches that were confirmed this way.

## Lake

Deploy creates the heartbeat dataset (`pulse_metrics`) and its 5-minute rollup (`pulse_metrics_5m`) if they are missing. It does not edit or delete an existing dataset.

## If a step fails

A failed step shows its error, with **Retry from here** and **Skip**. Steps that already finished stay in place, and Pulse never sends a DELETE request.
