# Diagnostics

*Download diagnostics…* builds one zip to send for support. It only reads: it starts no search job and writes nothing. You can open it from three places:

* **Settings → Setup**, the **Cribl Search alerts** card's ⋯ menu;
* the **Health check** header;
* the error page.

Before you download, you can leave out any section, and choose two privacy options:

* **Hide email addresses** (on by default): each address becomes its first letter, `…` and the domain.
* **Hide sender and host names** (off by default): each name becomes a short hash, the same hash in every file.

The zip does not include secrets or notification-target settings. *Copy summary* puts the one-page summary on the clipboard, which is useful for pasting into a ticket.

## What the zip contains

| File | What it holds |
|---|---|
| `README.md` | When the bundle was made, the file map and the privacy options used |
| `AI-TRIAGE.md` | A triage playbook, for an AI or a person |
| `summary.md` | Versions and refresh period, the health table, outdated objects, failed or late jobs, the last 10 Pulse notifications, the snapshot counts |
| `env.json` | Pulse and Cribl versions, the host, the browser and theme, live or demo |
| `health.json` | The [Health check](health-check.md) rows and what they were built from |
| `search/saved.json`, `search/notifications.json` | Every `pulse_*` saved search and notification, in full |
| `search/targets.json` | Notification targets: id and type only (no URL, token or routing key) |
| `search/lookups.json` | The four Pulse lookups: header, row count and the first 20 rows |
| `search/jobs.json` | `pulse_*` scheduled jobs of the last 24 h: status, times, CPU and error (no results) |
| `search/drift.json` | Each Pulse search object compared with what this version writes |
| `search/notifications-log.json` | The last 24 h of Pulse notification delivery |
| `search/state.json` | The latest `pulse_state` run: counts by state and by Cribl source, up to 500 rows |
| `stream/<group>.json` | For each watched worker group: the deployment record, pack version, route, destination and Cribl sources |
| `kv/*.json` | App settings and records: settings (the AI provider and model, never a key), deployments, owners, overrides, maintenance windows, sender keys, the backup index and the last two deploy runs. Keys under `secrets/` and the backup slots are never read |
| `client/errors.json` | The last 50 errors the app saw in the browser |

A file that holds `{ "forbidden": "<path>" }` means the app lacks that grant (see [Permissions](permissions.md)).

## AI triage

The zip includes `AI-TRIAGE.md`, a playbook that tells an AI (or a person) which files to read first for each kind of problem. If you want help reading the zip:

1. Download the diagnostics zip. Choose **Hide sender and host names** if your organization requires it.
2. Check `summary.md` first. Note each lane that shows a problem or a warning in the [Health check](health-check.md).
3. Send the zip only to an AI provider your organization has approved, and ask it to follow `AI-TRIAGE.md`.
4. Ask for the most likely cause of each problem, and for the Cribl screen that confirms it.
5. Check each suggested fix yourself in Cribl before you change anything. Do not paste secrets or notification-target settings into a chat.
