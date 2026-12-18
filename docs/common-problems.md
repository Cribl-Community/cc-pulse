# Common problems

## Known Limitations

* The heartbeat dataset must be named in `config/policies.yml`, because Search grants datasets by name. So must its `_5m` rollup dataset. A custom dataset name therefore needs both grants added and the app re-packaged.
* Hybrid groups write to Lake. The Search metrics store (PromQL monitors) waits on the hybrid → Search destination.
* A maintenance lookup holds one row per scope, so only one window per scope is active at a time.

## Troubleshooting

### The App Opens But Some Features Do Not Work

* Overview says "Pulse needs its lookups": open **Set up now** and apply the lookups plan shown there. Schedules and saved searches change only when you deploy from Setup.
* A 403 error names the `policies.yml` entry to add.
* The health check says *Alerts are paused until &lt;time&gt; UTC*: the rollup is not 24 h old and the searches are reading it. Set **Settings → Rollup: Off** and deploy Search to alert now, or wait until the rollup is ready.

### Sender Names Look Wrong

* Open Sender names, then **Choose key**. The Key Advisor listens to the Cribl source for live samples (pack 1.4+), or reads pack samples from the dataset on older packs.

### No Data After Deploy

Open **Settings → Setup → Health check** first. It shows which lane (Stream, Lake, Search, Alerts or Sender names) is failing and why.

* Heartbeats take about 15 minutes to arrive. If Overview still shows *No senders yet* after that, check that the worker group deployed successfully and that the watched sources receive events.
* If the lanes look fine but the first alert is late, remember that a new install learns for a day before incident alerts run. The Alerts page shows *Learning* until then. On *Every hour* an alert comes about 2 hours after a sender goes silent, so wait for that before you assume the alert is broken.

### QuickConnect sources

[QuickConnect](https://docs.cribl.io/stream/quickconnect/) connects a Cribl source straight to its Destinations, so its events skip Routes. Pulse watches sources through the `pulse_observer` route, so it cannot see the senders of a QuickConnect source until that source is on Routes.

* **Setup and Deploy.** A QuickConnect source is locked in the sources drawer and is left out of the count. When the other sources of a group are watched, the row reads *Watches every source except N on QuickConnect*.
* **Was watched, now QuickConnect.** A source you chose earlier that is now QuickConnect shows *was watched, now QuickConnect* in the drawer. It stays ticked until you untick it.
* **Health check.** Each deployed worker group has a `stream.quickconnect.<group>` row. It warns when the group has QuickConnect sources, with an *Open sources* fix. It is never a failure.
* **New sources.** A new QuickConnect source is listed with its Destinations, not with a *Watch it* button.

**The safe order of the fix:**

1. **Add a Route first.** In Stream, add a Route that sends the source to the same Destinations.
2. **Switch the source to Routes.** Open the source, go to *Connected Destinations*, and choose *Send to Routes*.
3. **Commit and deploy** the worker group.

> **Warning:** switching the source before you add the Route drops its QuickConnect connections, and its events stop reaching Destinations until the Route is in place.

Pulse never changes the source itself. Every change is made by you in Stream.

### Download diagnostics

*Download diagnostics…* (Setup → the Cribl Search alerts card's ⋯ menu, the Health check header, and the error page) builds one zip to send for support. It only reads. It does not include secrets or notification-target configs. *Copy summary* puts the one-page summary on the clipboard. See [Diagnostics](diagnostics.md).
