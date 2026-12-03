# Permissions

The app runs in Strict mode (`policiesOnly`): it can call only the Cribl API paths listed in `config/policies.yml`, whatever the signed-in user's own role allows. A missing grant returns 403, and the UI names the path to add.

## Cribl API Endpoints Used

This table lists every grant in `config/policies.yml`.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/system/info` | The Cribl version |
| GET | `/system/logs/notifications.log` | Diagnostics bundle: the last 24 h of notification delivery |
| GET | `/master/groups` | List worker groups |
| GET, PATCH | `/master/groups/*` | Read a group; deploy its committed config |
| POST | `/version/commit` | Commit a change |
| GET | `/m/*/system/inputs`, `/m/*/system/inputs/*` | List the Cribl sources of a group |
| POST | `/m/*/system/capture` | Key Advisor: a short live capture of raw events from a Cribl source (the sample is shown in the UI only; the app does not store it) |
| GET, POST | `/m/*/system/outputs` | List destinations; create the Lake destination |
| GET, PATCH | `/m/*/system/outputs/*` | Read and update the Lake destination |
| GET, PATCH | `/m/*/routes/*` | Read and update the `pulse_observer` route |
| GET, POST, PUT | `/m/*/packs` | List, install and upgrade the pack |
| GET, PATCH | `/m/*/packs/*` | Read and update the installed pack |
| GET, PATCH | `/m/*/p/*` | Pack variables (worker group, sender keys) |
| GET | `/m/*/p/*/system/inputs`, `/m/*/p/*/system/inputs/*`, `/m/*/p/*/routes`, `/m/*/p/*/routes/*` | Read the pack's inputs and routes (edits made on the group) |
| GET, POST | `/products/lake/lakes/default/datasets` | List datasets; create the heartbeat dataset and its rollup |
| GET | `/products/lake/lakes/default/datasets/*` | Read a dataset (it is never edited or deleted) |
| GET | `/m/default_search/search/datasets/pulse_metrics`, `.../pulse_metrics_5m`, `.../pulse_metrics_pq`, `.../pulse_metrics_pq_5m` | Read the heartbeat datasets. Search grants datasets by name, with no wildcard |
| GET | `/m/default_search/search/datasets/$vt_results` | Read the results of earlier Pulse searches |
| GET | `/m/default_search/search/srr/exportToLake` | Lets the rollup search write its 5-minute rollup to Lake |
| GET, POST | `/m/default_search/search/jobs`, `/m/default_search/search/jobs/*` | Run the detection queries and read their results; the measured search cost |
| GET, POST | `/m/default_search/search/saved` | List and create the scheduled searches |
| GET, PATCH | `/m/default_search/search/saved/*` | Read and update a scheduled search |
| GET, POST | `/m/default_search/notifications` | List and create notifications |
| GET, PATCH | `/m/default_search/notifications/*` | Read and update a notification |
| GET, POST, PUT | `/m/default_search/system/lookups` | List and publish the Pulse lookups |
| GET, PATCH | `/m/default_search/system/lookups/*` | Read and update a Pulse lookup |
| GET, POST | `/notification-targets` | List notification targets; create one (Pulse never edits or deletes a target) |
| GET | `/notification-targets/*` | Read a notification target |
| POST | `/ai/q/agents/open_investigator` | Cribl AI for Ask Pulse |

## Live capture

Key Advisor takes a short live capture of raw events from one Cribl source, so it can show a sample and suggest a sender rule. The grant is `POST /m/*/system/capture`. It allows the app to start a capture on any Cribl source of any worker group, whatever the signed-in user's own role allows. Captured events are shown in the UI only. Pulse does not store them in KV, in the pack or in Lake.

Because the grant applies to every group, share the app only with people who may see raw events from those Cribl sources.

## Changes need your confirmation

Pulse never sends a DELETE request and never edits or deletes a Lake dataset. Changes to your Cribl configuration (pack, route, destination, dataset, scheduled searches, notifications, lookups) are shown as a plan and run only after you confirm it.

## External API Access

### Default Configuration

* `config/policies.yml`: the Cribl API grants above.
* `config/proxies.yml`: the Cribl Marketplace catalog, for the update check, and two optional AI providers, used only if you choose them for Ask Pulse.

### External Endpoints

| Host | Path | Method | Used when | Credentials |
|---|---|---|---|---|
| `marketplace.cribl.io` | `/api/v1/apps/dispensary` | GET | Always: the update check, about 5 seconds after Pulse loads and then every 6 hours | None. The call is anonymous and sends nothing about your environment |
| `api.anthropic.com` | `/v1/messages` | POST | AI provider is set to Anthropic | `x-api-key` header, injected by the platform proxy from encrypted app KV |
| `api.openai.com` | `/v1/chat/completions` | POST | AI provider is set to OpenAI | `Authorization: Bearer` header, injected by the platform proxy from encrypted app KV |

Pulse calls the Cribl Marketplace anonymously to check for app updates. Ask Pulse calls the AI provider you choose. Alerts go to the notification targets you set up. Nothing else leaves Cribl: the platform proxy blocks any host or path not listed in `config/proxies.yml`.

When you choose Anthropic or OpenAI, Ask Pulse sends that provider your question and a short status summary: counts per state, Cribl source and worker group names, up to 60 sender names with their owner and criticality, and the names of suspicious and unowned senders. Query results and raw events are not sent.

## Security

Pulse runs inside your Cribl environment. Keys for AI providers are written encrypted and cannot be read back by the browser. Review the grants in `config/policies.yml` and the hosts in `config/proxies.yml` at install time.
