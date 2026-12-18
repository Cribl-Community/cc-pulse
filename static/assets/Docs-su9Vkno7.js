import{r as e}from"./rolldown-runtime-XKyaHtl9.js";import{r as t,t as n}from"./factory-BwOdyf22.js";import{E as r,J as i,L as a,dt as o,ft as s,gt as c,nt as l,pt as u,st as d,t as f,v as ee,z as te}from"./jsx-runtime-DO9FJtO7.js";import{t as ne}from"./marked.esm-CO-iEzLN.js";var p=e(t(),1),m=n(`Copy`,(0,p.forwardRef)((e,t)=>p.createElement(`svg`,{xmlns:`http://www.w3.org/2000/svg`,width:`1em`,height:`1em`,fill:`none`,viewBox:`0 0 20 20`,ref:t,...e},p.createElement(`path`,{fill:`currentColor`,d:`M16.364 1H5.704a.16.16 0 0 0-.159.16v1.126c0 .088.072.16.16.16h9.863v13.822c0 .088.072.16.16.16h1.113a.16.16 0 0 0 .159-.16V1.643A.64.64 0 0 0 16.364 1m-2.546 2.571H3.636A.64.64 0 0 0 3 4.214v10.662c0 .17.068.333.187.454l3.446 3.481a.7.7 0 0 0 .147.11v.039h.084q.105.04.219.04h6.735a.64.64 0 0 0 .636-.643V4.214a.64.64 0 0 0-.636-.643m-7.04 13.344-1.712-1.732h1.712zm6.245.639H8.05V14.7a.8.8 0 0 0-.795-.804H4.432v-8.88h8.59z`})))),re=e(c(),1),h=[{key:`getting-started`,title:`Getting started`,pages:[{slug:`index`,title:`Pulse documentation`,file:`README.md`},{slug:`install`,title:`Install Pulse`,file:`install.md`},{slug:`first-run`,title:`First run`,file:`first-run.md`}]},{key:`using-pulse`,title:`Using Pulse`,pages:[{slug:`screens`,title:`The screens`,file:`screens.md`},{slug:`policies`,title:`Policies`,file:`policies.md`},{slug:`thresholds`,title:`Thresholds`,file:`thresholds.md`},{slug:`retire-a-sender`,title:`Retire a sender`,file:`retire-a-sender.md`},{slug:`ask-pulse`,title:`Ask Pulse`,file:`ask-pulse.md`}]},{key:`alerts`,title:`Alerts`,pages:[{slug:`channels`,title:`Notification channels`,file:`channels.md`},{slug:`routing`,title:`Alert routing`,file:`routing.md`},{slug:`alert-payload`,title:`Alert payload`,file:`alert-payload.md`}]},{key:`how-pulse-works`,title:`How Pulse works`,pages:[{slug:`architecture`,title:`Architecture`,file:`architecture.md`},{slug:`stream-pack`,title:`The Stream pack`,file:`stream-pack.md`},{slug:`sender-names`,title:`Sender names`,file:`sender-names.md`},{slug:`sender-keys`,title:`Choosing sender keys`,file:`sender-keys.md`},{slug:`search-chain`,title:`Search chain`,file:`search-chain.md`},{slug:`incidents`,title:`Incident lifecycle`,file:`incidents.md`}]},{key:`administration`,title:`Administration`,pages:[{slug:`deploy`,title:`What Deploy writes`,file:`deploy.md`},{slug:`upgrading`,title:`Upgrading`,file:`upgrading.md`},{slug:`permissions`,title:`Permissions`,file:`permissions.md`},{slug:`data-storage`,title:`Data and storage`,file:`data-storage.md`},{slug:`remove-pulse`,title:`Removing Pulse`,file:`remove-pulse.md`}]},{key:`troubleshooting`,title:`Troubleshooting`,pages:[{slug:`health-check`,title:`Health check`,file:`health-check.md`},{slug:`health-and-runs`,title:`Health and Search runs`,file:`health-and-runs.md`},{slug:`diagnostics`,title:`Diagnostics bundle`,file:`diagnostics.md`},{slug:`common-problems`,title:`Common problems`,file:`common-problems.md`}]},{key:`reference`,title:`Reference`,pages:[{slug:`glossary`,title:`Glossary`,file:`glossary.md`},{slug:`saved-searches`,title:`Saved searches`,file:`saved-searches.md`},{slug:`pack-variables`,title:`Pack variables`,file:`pack-variables.md`}]}];function ie(){return h.flatMap(e=>e.pages)}function g(e){return ie().find(t=>t.slug===e)}var _=e=>e.replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`),v=e=>e.replace(/&lt;/g,`<`).replace(/&gt;/g,`>`).replace(/&quot;/g,`"`).replace(/&#39;/g,`'`).replace(/&amp;/g,`&`),y=e=>/^https?:\/\//i.test(e);function b(e){if(y(e)||e.startsWith(`/`))return e;let t=/^(?:\.\/)?([A-Za-z0-9_-]+)\.md(#.*)?$/.exec(e);if(t){let e=t[1]===`README`?`index`:t[1];if(g(e))return(e===`index`?`/docs`:`/docs/${e}`)+(t[2]??``)}return e}function x(e){return(e??[]).map(e=>{let t=e;return t.type===`image`?t.text??``:t.tokens?.length?x(t.tokens):v(t.text??t.raw??``)}).join(``).trim()}function S(e,t){let n=``,r=new Map;return{html:new ne({gfm:!0,walkTokens(e){if(e.type===`heading`){let t=e,i=x(t.tokens);t.depth===1&&!n&&(n=i);let a=i.toLowerCase().replace(/[^\w\s-]/g,``).trim().replace(/\s+/g,`-`)||`section`,o=r.get(a)??0;r.set(a,o+1),o&&(a=`${a}-${o}`),t.id=a}else if(e.type===`link`){let t=e;t.href=b(t.href)}else if(e.type===`image`){let n=e,r=/^(?:\.\/)?(?:docs\/)?images\/(.+)$/.exec(n.href);r&&(n.href=t.images[r[1]]??n.href)}},renderer:{heading(e){let t=e;return`<h${t.depth} id="${_(t.id??``)}">${this.parser.parseInline(t.tokens)}</h${t.depth}>\n`},link({href:e,tokens:t}){let n=y(e)?` target="_blank" rel="noopener noreferrer"`:``;return`<a href="${_(e)}"${n}>${this.parser.parseInline(t)}</a>`},image({href:e,text:t}){return`<img src="${_(e)}" alt="${_(t)}">`},code({text:e,lang:t}){let n=(t??``).trim().split(/\s+/)[0];return`<div class="pulse-code" data-lang="${_(n)}"><pre><code>${_(e)}</code></pre></div>\n`},html({text:e}){return _(e)},list({ordered:e,start:t,items:n}){let r=e?`ol`:`ul`;return`<${r}${e&&t!==``&&t!==1?` start="${t}"`:``}>${n.map(e=>this.listitem(e)).join(``)}</${r}>\n`},listitem(e){return`<li>${e.tokens.map(e=>this.parser.parse([e])).join(`
`).replace(/\n$/,``)}</li>`}}}).parse(e.replace(/\r\n?/g,`
`),{async:!1}).trim(),title:n}}var C=`# Pulse documentation

Pulse tells you which sender stopped sending to your Cribl sources, and why, even when the events carry no usable host field.

## What Pulse does

Pulse is a Cribl app for data-completeness monitoring. It learns which senders (hosts, firewalls, pods, sensors) send to each Cribl source and how often. It alerts through Cribl Search when one goes silent, arrives late or drops in volume, and explains the most likely cause.

* **Heartbeat per sender.** The bundled Stream pack emits one small metric per worker group, Cribl source and sender every minute.
* **Sender names when \`host\` is missing or useless.** Pulse tries common host fields, the syslog header, \`devname=\` and \`dvchost=\`, and the sender IP. You can also set a rule per Cribl source. A Key Advisor suggests the rule from real samples.
* **Learned cadence and tolerance per sender.** There is no host list to maintain. New senders are learned, and silent ones age out.
* **Root-cause hints.** Pulse separates one host, a shared cause, a whole Cribl source and a whole worker group. A collective silence sends one alert instead of one per sender.
* **Policies.** Maintenance windows, acknowledgements that end when the sender sends again, HA clusters, and classification rules that give new senders an owner and a criticality.
* **History.** Incidents, availability and flapping senders, all recomputed from the heartbeat.
* **Ask Pulse.** Ask questions in plain language. Changes come back as a plan you approve.

Pulse works with Stream, Search, Lake, and Cribl.Cloud and hybrid worker groups.

## When to use Pulse

* One of your 40 syslog senders stopped, and nobody noticed for two days.
* Cribl sources whose events say \`host=localhost\`, or have no host at all (datagen, raw TCP, REST collectors, PAN-OS CSV).
* Proving data completeness during a proof of value, or before a SIEM migration.

**Sender** means a device or host that sends events to a Cribl source. See the [glossary](glossary.md) for the other terms Pulse uses.

## Read the docs

### Getting started

* [Pulse documentation](README.md): this page.
* [Install Pulse](install.md): requirements, the three install methods and configuration.
* [First run and first day](first-run.md): deploy, the first heartbeats, and the first-day warm-up.

### Using Pulse

* [The screens](screens.md): Setup, Overview, Incidents and the sender page.
* [Policies](policies.md): maintenance windows, acknowledgements, mutes, HA clusters and classification rules.
* [Thresholds](thresholds.md): learned cadence and tolerance, and overrides.
* [Retire a sender](retire-a-sender.md): Retire… for a sender that is gone for good, and what happens if it sends again.
* [Ask Pulse](ask-pulse.md): asking questions, and the AI providers.

### Alerts

* [Notification channels](channels.md): presets, create-only \`pulse_\` IDs and Send test.
* [Alert routing and notify settings](routing.md): routes, Final routes, and the notify settings.
* [Alert payload and PagerDuty](alert-payload.md): the webhook payload and PagerDuty auto-resolve.

### How Pulse works

* [Architecture](architecture.md): how the data moves between Stream, Lake and Search.
* [The Stream pack](stream-pack.md): what the pack does on each worker group.
* [Sender names](sender-names.md): the rule chain, the verdicts and the Key Advisor.
* [The Search chain and refresh period](search-chain.md): the saved searches and the refresh period you choose.
* [Incident lifecycle](incidents.md): how incidents open, remind and resolve.

### Administration

* [What Deploy writes](deploy.md): what a deploy creates in Stream, Lake and Search.
* [Upgrading, backups and load switches](upgrading.md): reviewing changes, backups and switching loads.
* [Permissions and security](permissions.md): the Cribl API grants and external access.
* [Data and storage](data-storage.md): the datasets, the app's storage and removing Pulse.
* [Removing Pulse](remove-pulse.md): where Remove Pulse is, what it removes and what is left in place, and how to undo it.

### Troubleshooting

* [Health check](health-check.md): what each lane checks.
* [Health and Search runs](health-and-runs.md): the Health tab, the run Drawer, findings, Ask AI and Download for support.
* [Diagnostics bundle](diagnostics.md): building a bundle to send for support.
* [Common problems and known limits](common-problems.md): the usual fixes and the known limits.

### Reference

* [Glossary](glossary.md): the terms Pulse uses.
* [Saved searches](saved-searches.md): the \`pulse_*\` searches and their schedules.
* [Pack variables and heartbeat fields](pack-variables.md): the pack's variables and the fields of a heartbeat.
`,w='# Alert payload and PagerDuty\n\nThis page describes the JSON that Pulse sends to generic webhook and Teams targets, and how the PagerDuty Events v2 preset closes its own incidents. Channel setup is on the [Notification channels](channels.md) page, and which alerts reach which channel is on [Alert routing](routing.md).\n\n## Pulse alert event v1 (webhook payload)\n\nWebhook targets receive a JSON object as the message body. Map these keys in your receiver. The message is at most 1,000 characters.\n\n```json\n{"source":"pulse","v":1,"kind":"missing","state":"firing","event":"opened",\n "incident_id":"pulse:asset:wg-prod:in_syslog:fw01:1763459280","severity":"critical",\n "asset":"Paris edge firewall (fw01)","input":"in_syslog","worker_group":"wg-prod","criticality":1,"team":"network",\n "silent_min":12,"tolerance_s":300,"n_alerts":3,"others":"web02,web03",\n "summary":"P1 network: Paris edge firewall (fw01) stopped sending to in_syslog (wg-prod)","url":"https://example.cribl.cloud/search/jobs","at":"2026-11-18T10:00:00Z"}\n```\n\n| Field | Type | Description |\n|---|---|---|\n| `source` | string | Always `"pulse"`. |\n| `v` | number | Contract version. `1` in this release. |\n| `kind` | string | `missing`, `source_down` or `digest`. |\n| `state` | string | `firing` for `opened` and `reminder` events, `resolved` for `resolved` and `expired` events. Not sent for `digest`. |\n| `event` | string | `opened`, `reminder`, `resolved` or `expired`. See [Incident lifecycle](incidents.md). Not sent for `digest`. |\n| `incident_id` | string | The incident this event belongs to. It stays the same from `opened` to `resolved`, so a receiver can use it to deduplicate. Not sent for `digest`. |\n| `severity` | string | `critical`, `error`, `warning` or `info`, from criticality (P1 to P4). A route\'s *Severity* setting applies to PagerDuty only. |\n| `asset` | string | The sender, as Pulse shows it: the received name, or `<display> (<received>)` when the sender has a display name. Empty for `source_down` and `digest`. |\n| `input` | string | The Cribl source the alert is about. |\n| `worker_group` | string | The worker group that the Cribl source belongs to. |\n| `criticality` | number or null | Criticality from 1 (highest) to 4. `null` when unknown. |\n| `team` | string | The owning team. |\n| `silent_min` | number or null | Minutes since the sender last reported. `null` for grouped kinds. |\n| `tolerance_s` | number or null | The silence tolerance in seconds. `null` for grouped kinds. |\n| `n_alerts` | number | How many alerts this run produced. |\n| `others` | string | Other senders in the same alert, comma-separated and cut to 160 characters. For `missing`, up to 9 other silent senders. Empty when there are none. |\n| `summary` | string | The one-line human summary. |\n| `url` | string | Link to the Search results for this run. |\n| `at` | string | Time of the event, in ISO 8601 UTC. |\n\n## PagerDuty auto-resolve\n\nThe **PagerDuty (Events v2, auto-resolve)** preset sends events to `https://events.pagerduty.com/v2/enqueue`. It sends `event_action: trigger` for `opened` and `reminder` events and `event_action: resolve` for `resolved` and `expired` events. It uses `dedup_key = incident_id`, so PagerDuty closes the incident it opened without anyone closing it by hand. Use this preset in place of the plain PagerDuty preset if you want incidents to close themselves.\n\nThe plain PagerDuty preset (`pager_duty`) cannot resolve an incident, so it only receives `opened` and `reminder` events. Pulse never sends it `resolved` or `expired` events, even when *Send recovery notifications* is on, because PagerDuty would open each one as a new incident. The other targets on the same route still receive recoveries.\n',T=`# Architecture

Pulse watches your data without changing where it goes. It has three parts that work together: a Stream pack that counts events, a Lake dataset that keeps the counts, and Cribl Search jobs that decide whether a sender is still reporting. The Pulse app reads the results and shows them to you.

![The Pulse data cycle: Stream, Lake, Search and the app](images/data-cycle.svg)

## The parts

* **Cribl Stream (the pack).** The \`cribl-pulse\` Stream pack runs on each worker group you watch. It takes a copy of every event, keeps one heartbeat per sender per minute, and sends that heartbeat to the Lake. Your original event continues to your SIEM unchanged. See [Stream pack](stream-pack.md).
* **Cribl Lake.** The heartbeats are stored in the \`pulse_metrics\` dataset, and a 5-minute rollup is kept in \`pulse_metrics_5m\`. Each sender adds one heartbeat per minute, so the dataset stays small.
* **Cribl Search.** Pulse installs a chain of scheduled searches named \`pulse_*\`. They read the heartbeats, work out each sender's usual cadence, open and resolve incidents, and send alerts. How often they run is your choice; see [Search chain](search-chain.md).
* **The Pulse app.** The app shows the latest snapshot in Overview, Senders and Incidents, and stores its settings, mutes, acknowledgements and inventory in the app's own KV store. Pages read the snapshot, so opening Pulse costs Cribl Search almost nothing.

## The data cycle

1. **Copy.** Each watched Cribl source sends events through the route \`pulse_observer\`, which is at the top of the table and does not stop the event from continuing. The pack's pipeline finds the sender name, keeps one event per Cribl source and sender per minute, and emits the metric \`pulse.heartbeat\`.
2. **Store.** The heartbeat lands in \`pulse_metrics\`. Every 5 minutes, \`pulse_rollup\` writes the 5-minute rows to \`pulse_metrics_5m\`.
3. **Decide.** \`pulse_state\` reads the heartbeats and writes a snapshot of every sender. The incident writers open, remind and resolve incidents from that snapshot, and the alert searches send notifications to your targets.
4. **Show.** The app reads the latest snapshot. When you apply settings from Setup, the app publishes the lookups (overrides, the sender inventory, display names and maintenance windows) that the searches use.

## Where your data goes

The heartbeats, incidents and lookups all stay in Cribl Stream, Lake and Search. Only three things leave Cribl: Pulse calls the Cribl Marketplace anonymously to check for app updates, Ask Pulse calls the AI provider you choose, and alerts go to the notification targets you set up. Nothing else leaves Cribl.

## Next

* [Stream pack](stream-pack.md): what the pack does to each event.
* [Search chain](search-chain.md): the scheduled searches and the refresh period you pick.
* [Sender names](sender-names.md): how a sender is named.
`,E=`# Ask Pulse

Ask Pulse answers questions about your senders in plain language. On Overview, select **Ask Pulse** (or **Deeper insights**) in the summary at the top, then type a question, for example *which senders are missing on syslog?* or *watch the paloalto source*.

## What Ask Pulse can do

* **Answer questions about the data.** Ask about missing, late or silent senders, a Cribl source, a worker group, or a time range. Pulse answers from the current state of the fleet, and runs a read-only search when it needs more detail.
* **Propose changes.** Ask it to mute or unmute a sender, acknowledge a silence, set a threshold, start a maintenance window, watch a worker group's sources, or turn alerts on or off. Ask Pulse never makes a change by itself.

Each proposed change comes back as a plan. Read the plan, then approve it to apply it. Changes take effect the same way they do when you make them on a page. Read-only searches run without asking.

Ask Pulse uses names the way the app shows them. A sender with a display name appears under that name, with its received name in brackets when they differ.

## AI providers

Ask Pulse needs an AI provider. Choose it in *Settings → General*, in the **AI** section, under **Provider**:

| Provider | What it uses |
|---|---|
| **Cribl AI** (default) | The AI Settings of your Cribl organization. No separate key is needed, and the question goes through Cribl. |
| **Anthropic** | The Anthropic API, with a model you choose. |
| **OpenAI** | The OpenAI API, with a model you choose. |

Cribl AI is the default, so a new install works without any outside account. Choose Cribl AI if your organization's data must stay with Cribl.

### Using Anthropic or OpenAI

If you choose Anthropic or OpenAI, Pulse sends your question and a summary of the current state of the fleet to that provider. The request goes through the Cribl platform proxy to the provider's public API. Enter the provider's API key in the same **AI** section. Pulse stores it encrypted in the app's key-value store, and the proxy adds it to each request, so the key is never shown in the app again.

Pulse calls the Cribl Marketplace anonymously to check for app updates. Ask Pulse calls the AI provider you choose. Alerts go to the notification targets you set up. Nothing else leaves Cribl. See [Permissions and security](permissions.md) for the external endpoints the app declares.

## Tips for good questions

* Name the Cribl source or the worker group when you can, for example *which senders on syslog stopped?*
* Give a time range for history, for example *which senders were missing last week?*
* Ask for a change in one sentence, and check the plan before you approve it.
`,D=`# Notification channels

Pulse sends alerts to **Cribl notification targets**, the same targets Stream, Edge, Search, Monitors and Insights use. Each Cribl notification has exactly one target, so one failing channel can't silence the others. The targets you switch on in *Settings → Setup → Search → Channels* are set on separate notifications, one per target.

## Presets

Add a channel from *Settings → Setup → Search → Channels → Add channel*. Pulse offers five presets:

| Preset | Cribl type | What you enter |
|---|---|---|
| **Slack** | \`slack\` | An incoming webhook URL. The channel is fixed by the webhook. |
| **Microsoft Teams** | \`webhook\` (custom format) | A Workflows webhook URL. Pulse wraps the message in an Adaptive Card. |
| **PagerDuty** | \`pager_duty\` | A routing (integration) key and a default severity. |
| **PagerDuty (Events v2, auto-resolve)** | \`webhook\` (custom format) | A routing key. Resolved and expired incidents close the PagerDuty incident on their own. See [PagerDuty auto-resolve](alert-payload.md#pagerduty-auto-resolve). |
| **Webhook** | \`webhook\` (NDJSON, \`POST\`) | A URL and an auth method: none, bearer token or basic (username and password). |

**Email** is not a target Pulse creates. When the org has Cribl's \`system_email\` target, **Email** is the first choice in *Add a channel*, and Setup's *Before you deploy* card has *Email me…*. Enter recipients and save. Alerts then also go out through \`system_email\`. An org without that target sees Email disabled, with a link to Cribl's notification targets.

**AWS SNS** is listed in the create menu but is not created by Pulse. It needs AWS authentication choices (role, region, FIFO group), so the menu links to Cribl. See [AWS SNS](#aws-sns).

## Create only, with \`pulse_\` IDs

Pulse can only create targets. Every target it creates has an ID that starts with \`pulse_\`, for example \`pulse_slack_ops\`. Pulse never edits or deletes a target, so it cannot change a PagerDuty service or the built-in \`system_email\` target.

To edit or delete a channel, go to **Cribl → Settings → Notification targets**. Each row in the Channels table links there.

## Secrets

Pulse sends the URL, routing key or token once, when you click Create, and the request goes straight to Cribl. Cribl stores and encrypts it. Pulse does not store secrets: they are not written to app settings or to the app KV store, and they are cleared when the modal closes.

## Send test

*Send test* checks that a channel delivers:

1. Pulse creates or updates one saved search, \`pulse_notify_test\`, that prints a test message and is scheduled for the next whole minute (UTC). It sends to the chosen target through \`pulse_notify_test_notification\`.
2. Pulse watches the target's sent and error counts for up to 3 minutes.
3. Pulse shows the result: **Delivered**, **Failed (n errors)**, or **No answer yet, check the channel**.
4. Afterwards, Pulse disables \`pulse_notify_test\`, so it does not fire again.

Send test uses only the saved search and notification permissions that Pulse already has.

## AWS SNS

Create AWS SNS targets in Cribl, under **Settings → Notification targets**. Pulse does not create them, and you can then switch them on for alerts in Pulse like any other target.

Next: [Alert routing](routing.md) decides which channels get which alerts, and [Pulse alert event v1](alert-payload.md) describes what a webhook receives.
`,O=`# Common problems

## Known Limitations

* The heartbeat dataset must be named in \`config/policies.yml\`, because Search grants datasets by name. So must its \`_5m\` rollup dataset. A custom dataset name therefore needs both grants added and the app re-packaged.
* Hybrid groups write to Lake. The Search metrics store (PromQL monitors) waits on the hybrid → Search destination.
* A maintenance lookup holds one row per scope, so only one window per scope is active at a time.

## Troubleshooting

### The App Opens But Some Features Do Not Work

* Overview says "Pulse needs its lookups": open **Set up now** and apply the lookups plan shown there. Schedules and saved searches change only when you deploy from Setup.
* A 403 error names the \`policies.yml\` entry to add.
* The health check says *Alerts are paused until &lt;time&gt; UTC*: the rollup is not 24 h old and the searches are reading it. Set **Settings → Rollup: Off** and deploy Search to alert now, or wait until the rollup is ready.

### Sender Names Look Wrong

* Open Sender names, then **Choose key**. The Key Advisor listens to the Cribl source for live samples (pack 1.4+), or reads pack samples from the dataset on older packs.

### No Data After Deploy

Open **Settings → Setup → Health check** first. It shows which lane (Stream, Lake, Search, Alerts or Sender names) is failing and why.

* Heartbeats take about 15 minutes to arrive. If Overview still shows *No senders yet* after that, check that the worker group deployed successfully and that the watched sources receive events.
* If the lanes look fine but the first alert is late, remember that a new install learns for a day before incident alerts run. The Alerts page shows *Learning* until then. On *Every hour* an alert comes about 2 hours after a sender goes silent, so wait for that before you assume the alert is broken.

### QuickConnect sources

[QuickConnect](https://docs.cribl.io/stream/quickconnect/) connects a Cribl source straight to its Destinations, so its events skip Routes. Pulse watches sources through the \`pulse_observer\` route, so it cannot see the senders of a QuickConnect source until that source is on Routes.

* **Setup and Deploy.** A QuickConnect source is locked in the sources drawer and is left out of the count. When the other sources of a group are watched, the row reads *Watches every source except N on QuickConnect*.
* **Was watched, now QuickConnect.** A source you chose earlier that is now QuickConnect shows *was watched, now QuickConnect* in the drawer. It stays ticked until you untick it.
* **Health check.** Each deployed worker group has a \`stream.quickconnect.<group>\` row. It warns when the group has QuickConnect sources, with an *Open sources* fix. It is never a failure.
* **New sources.** A new QuickConnect source is listed with its Destinations, not with a *Watch it* button.

**The safe order of the fix:**

1. **Add a Route first.** In Stream, add a Route that sends the source to the same Destinations.
2. **Switch the source to Routes.** Open the source, go to *Connected Destinations*, and choose *Send to Routes*.
3. **Commit and deploy** the worker group.

> **Warning:** switching the source before you add the Route drops its QuickConnect connections, and its events stop reaching Destinations until the Route is in place.

Pulse never changes the source itself. Every change is made by you in Stream.

### Download diagnostics

*Download diagnostics…* (Setup → the Cribl Search alerts card's ⋯ menu, the Health check header, and the error page) builds one zip to send for support. It only reads. It does not include secrets or notification-target configs. *Copy summary* puts the one-page summary on the clipboard. See [Diagnostics](diagnostics.md).
`,k="# Data and storage\n\n* **Lake dataset** (`pulse_metrics`, plus its 5-minute rollup `pulse_metrics_5m`): one heartbeat per sender per minute. From pack 1.4.0 the dataset holds heartbeats only. Raw samples are no longer written to it.\n* **App KV:** settings, overrides (mutes, thresholds, acknowledgements), inventory, HA clusters, classification rules, maintenance windows, sender keys per group, deployment records and the last two deploy runs, Search backups (5 rotating slots), and setup guidance state. AI API keys are written encrypted and cannot be read back by the browser.\n* **Search lookups** (published from KV): there are four.\n  * `pulse_overrides.csv`: mutes, thresholds and acknowledgements.\n  * `pulse_assets.csv`: owners, criticality and HA clusters. Each row carries a `display_name`.\n  * `pulse_maintenance.csv`: maintenance windows.\n  * `pulse_names.csv`: sender names and their display names.\n  * `pulse_state`, the scheduled search, reads three of these lookups: `pulse_maintenance.csv`, `pulse_overrides.csv` and `pulse_assets.csv`. Only `pulse_alert_missing` reads `pulse_names.csv`.\n* **Data stays in your Cribl environment.** Pulse calls the Cribl Marketplace anonymously to check for app updates. Ask Pulse calls the AI provider you choose. Alerts go to the notification targets you set up. Nothing else leaves Cribl (see [Permissions](permissions.md) for the external hosts).\n\n## Removing Pulse\n\nUninstalling the app does not remove what a deploy from Setup created in your environment, so the heartbeat history is kept. To remove it, delete:\n\n* the `pulse_observer` route, the `cribl-pulse` pack and the `pulse_lake` destination on each worker group, then commit and deploy;\n* the `pulse_*` scheduled searches, their notifications and the `pulse_*` lookups in Cribl Search;\n* the `pulse_metrics` and `pulse_metrics_5m` Lake datasets (and `pulse_metrics_pq`, `pulse_metrics_pq_5m` if they exist), if you do not want to keep the history;\n* any notification targets you created from Pulse, if nothing else uses them.\n",A=`# What Deploy writes

Deploy, from **Settings → Setup**, is the only step that changes your Cribl configuration. It shows a plan first, and nothing is written until you confirm it.

![What Deploy writes](images/08-deploy-writes.svg)

## Stream

On each worker group you tick, Deploy:

* installs the \`cribl-pulse\` Stream pack at version **1.4.0**;
* creates or updates the \`pulse_observer\` route and the \`pulse_lake\` destination;
* commits the change and deploys the group.

Pack 1.4.0 has three functions (Code, Suppress and Eval) and no sample capture.

## Pack variables

Deploy sets the pack variables it needs:

* \`PULSE_WORKER_GROUP\` names the worker group the pack runs on.
* \`PULSE_KEYS\` holds the sender keys for that group.

An upgrade resets the pack variables, so Deploy re-applies \`PULSE_WORKER_GROUP\` and \`PULSE_KEYS\` on the next run. Check the plan before you confirm it.

## Cribl Search

When Search is included, Deploy installs the scheduled searches and notifications, and publishes these lookups:

* \`pulse_overrides.csv\`: mutes, thresholds and acknowledgements.
* \`pulse_assets.csv\`: owners, criticality and HA clusters. Each row carries a \`display_name\`, so a sender can show a friendly name while its received name stays the key.
* \`pulse_names.csv\`: the sender names and their display names, read only by the missing-sender alert (\`pulse_alert_missing\`).
* \`pulse_maintenance.csv\`: maintenance windows.

Before it overwrites anything in Cribl Search, Deploy saves the Pulse saved searches, notifications and lookups that exist now in a backup (see [Upgrading](upgrading.md#backups)). When the rollup has no data yet, Deploy also primes it from the last hour of heartbeats, as a step you can skip.

Search can take more than 30 s to save a saved search, and the app proxy gives up on a call after 30 s. When that happens, Deploy reads the saved search back for about 80 s more and confirms that it landed, instead of failing the step. The step result names the searches that were confirmed this way.

## Lake

Deploy creates the heartbeat dataset (\`pulse_metrics\`) and its 5-minute rollup (\`pulse_metrics_5m\`) if they are missing. It does not edit or delete an existing dataset.

## If a step fails

A failed step shows its error, with **Retry from here** and **Skip**. Steps that already finished stay in place, and Pulse never sends a DELETE request.
`,j='# Diagnostics\n\n*Download diagnostics…* builds one zip to send for support. It only reads: it starts no search job and writes nothing. You can open it from three places:\n\n* **Settings → Setup**, the **Cribl Search alerts** card\'s ⋯ menu;\n* the **Health check** header;\n* the error page.\n\nBefore you download, you can leave out any section, and choose two privacy options:\n\n* **Hide email addresses** (on by default): each address becomes its first letter, `…` and the domain.\n* **Hide sender and host names** (off by default): each name becomes a short hash, the same hash in every file.\n\nThe zip does not include secrets or notification-target settings. *Copy summary* puts the one-page summary on the clipboard, which is useful for pasting into a ticket.\n\n## What the zip contains\n\n| File | What it holds |\n|---|---|\n| `README.md` | When the bundle was made, the file map and the privacy options used |\n| `AI-TRIAGE.md` | A triage playbook, for an AI or a person |\n| `summary.md` | Versions and refresh period, the health table, outdated objects, failed or late jobs, the last 10 Pulse notifications, the snapshot counts |\n| `env.json` | Pulse and Cribl versions, the host, the browser and theme, live or demo |\n| `health.json` | The [Health check](health-check.md) rows and what they were built from |\n| `search/saved.json`, `search/notifications.json` | Every `pulse_*` saved search and notification, in full |\n| `search/targets.json` | Notification targets: id and type only (no URL, token or routing key) |\n| `search/lookups.json` | The four Pulse lookups: header, row count and the first 20 rows |\n| `search/jobs.json` | `pulse_*` scheduled jobs of the last 24 h: status, times, CPU and error (no results) |\n| `search/drift.json` | Each Pulse search object compared with what this version writes |\n| `search/notifications-log.json` | The last 24 h of Pulse notification delivery |\n| `search/state.json` | The latest `pulse_state` run: counts by state and by Cribl source, up to 500 rows |\n| `stream/<group>.json` | For each watched worker group: the deployment record, pack version, route, destination and Cribl sources |\n| `kv/*.json` | App settings and records: settings (the AI provider and model, never a key), deployments, owners, overrides, maintenance windows, sender keys, the backup index and the last two deploy runs. Keys under `secrets/` and the backup slots are never read |\n| `client/errors.json` | The last 50 errors the app saw in the browser |\n\nA file that holds `{ "forbidden": "<path>" }` means the app lacks that grant (see [Permissions](permissions.md)).\n\n## AI triage\n\nThe zip includes `AI-TRIAGE.md`, a playbook that tells an AI (or a person) which files to read first for each kind of problem. If you want help reading the zip:\n\n1. Download the diagnostics zip. Choose **Hide sender and host names** if your organization requires it.\n2. Check `summary.md` first. Note each lane that shows a problem or a warning in the [Health check](health-check.md).\n3. Send the zip only to an AI provider your organization has approved, and ask it to follow `AI-TRIAGE.md`.\n4. Ask for the most likely cause of each problem, and for the Cribl screen that confirms it.\n5. Check each suggested fix yourself in Cribl before you change anything. Do not paste secrets or notification-target settings into a chat.\n',M=`# First run and first day

This page takes you from a fresh install to the first live data, and explains the warm-up that Pulse runs before it sends incident alerts.

## Getting started

Open **Settings → Setup**. In the **Stream** view, tick the worker groups you want Pulse on and choose **All** or pick sources for each group. Then, in the **Overview** view, click **Deploy everything**. One confirmation applies Stream (pack, route, destination and commit on each ticked group), the Lake dataset, and the Cribl Search saved searches, notifications and lookups in the same run.

Before you start, check the [install requirements](install.md#before-you-install).

## Settings → Setup

Setup is one page with three views: **Overview** (the summary, the Health check and **Deploy everything**), **Stream** (the worker groups and **Deploy Stream**) and **Search** (the Refresh period, the Cribl Search alerts, channels, routes and **Deploy Search**). Until the first deploy, Setup shows these as three guided steps (Choose worker groups, Set up alerts, Deploy), with *Skip the guide* to see the views directly.

* **Worker groups table** (Stream view). Each row is a worker group. Ticking a row selects the group. The **All / Pick** cell opens the Cribl source drawer: **All** covers every Cribl source in the group, and **Pick** lets you tick individual sources. Apply saves the choice, and Cancel leaves the row as it was. A filter box narrows the table, **New groups: All / Pick** sets how newly created groups are handled, and **Refresh** reloads the fleet.
* **Cribl Search alerts** (Search view). **Deploy Search** installs the saved searches, notifications and lookups. **Deploy everything** in Setup's Overview view installs them with the worker groups. The card's title row holds the **Schedules enabled** switch. A warning appears when some searches are outdated. The ⋯ menu holds **Backups…** and **Download diagnostics…**.
* **Summary bar.** Shows what the current selection will do: the ticked groups, their Cribl sources and, for Deploy everything and Deploy Search, the alerts. After a deploy it also shows *Last deploy <time> UTC* and **Show the past run**.
* **Show the plan** opens the run view: a table per lane with the step, its status, how long it took and its result. Before a deploy every step is waiting.
* **Deploy everything** (or **Deploy Stream** / **Deploy Search**) asks for confirmation, then opens that same view and applies the plan. While the steps run, the view says *Do not close this tab yet*, and the browser asks before the tab is closed. A failed row shows the error, with *Copy the error*, *Retry from here* and *Skip*. When the run finishes, **Show the past run** opens the last one.

**Demo data.** When Pulse runs in demo mode (\`npm run dev\`), Setup shows a five-group demo fleet and nothing is sent to Cribl. Deploy is disabled on demo data, and the page shows *Demo data — open Pulse in Cribl to deploy.*

### Typical Workflow

1. **Deploy.** Open **Settings → Setup**, tick the worker groups and the Cribl sources to watch in the **Stream** view, then click **Deploy everything** in the **Overview** view. One confirmation installs the pack, the route, the destination and the dataset, commits and deploys each ticked group, and installs the scheduled searches and notifications in Cribl Search. Schedules change only on that deploy.
2. **Sender names.** Once the first heartbeats are in, check that each Cribl source shows the number of senders you expect, and fix the ones that do not. Do not skip this step. See [Check the sender names](#check-the-sender-names).
3. **Overview.** Start your day here. The Incidents page shows history, and Policies holds maintenance windows, HA clusters and rules. See [The screens](screens.md).

### First run

Deploy Pulse from Setup: tick the worker groups, choose the Cribl sources, and click **Deploy everything**. Heartbeats take about 15 minutes to arrive after that, so the first results are not instant. Each new sender needs about 10 minutes of activity before Pulse knows its normal cadence, and until then it shows as *learning*.

Pulse shows one of three setup states:

| State | What Overview shows | What to do |
|---|---|---|
| Not deployed | *Pulse isn't watching anything yet*, with a **Set up Pulse** button | Run the deploy from Setup |
| Waiting | *No senders yet*. Setup's Overview view shows *Heartbeats take about 15 minutes* | Wait about 15 minutes, then click *Refresh* |
| Ready | Live data | Nothing. New senders are learned on their own. |

On the first visit in the *Not deployed* state, Pulse opens a short setup guide. To show it again, open **Settings → General** and click *Show the setup guide*.

### Run the setup guide again

On a deployed install, the Setup overview has a **Run the setup guide again** button. It appears on the Setup overview only, not on the Stream or Search views. Use it to change the worker groups, sources, sender keys, refresh period or channels with the same guide you saw on the first run.

The guide starts from what runs today: the groups and sources Pulse watches, its sender keys, refresh period and channels. Nothing is changed until you confirm a step:

* **Choose worker groups.** The groups that Pulse already runs on are ticked, with their watched sources. Each unticked deployed group stays as it is: the guide never removes Pulse from a group, and it leaves unticked deployed groups exactly as they are. Groups that have no Pulse yet start unticked.
* **Listen.** A new group gets the full Listen step: it installs the pack and route, then listens for senders. **Listen on a deployed group is probe-only.** It only sets the probe on that group to find its senders and changes no pack, destination or route.
* **Sender keys.** Each source starts on the key Pulse uses today. When the recommended key differs, the row says *Today Pulse uses \`<key>\`* and you can pick the recommended key to switch.
* **Set up alerts.** Shows the same settings as the Search tab, including the quiet period. Opening it writes nothing.
* **Deploy.** Before anything is applied, the confirmation lists each key change as \`group/input: old → new\`, and shows the steps that will run. Nothing is applied until you confirm. If nothing has changed, the button reads **Nothing to deploy** and is disabled.

The re-run ends when you click **Skip the guide** or **Cancel** on the Listen step, when a Deploy succeeds, or when you choose **Finish** after *Nothing to deploy*. A failed Deploy keeps the re-run open, so you can **Retry** from the guide. After the re-run ends, Setup returns to the overview.

**Is Pulse working?** Open **Settings → Setup → Health check**. It groups its checks into lanes (stream, lake, search, alerts and Sender names) and shows each one as passing, a warning or a problem. **Check again** re-runs the checks on demand. The health check only reads Cribl's state. It starts no search job.

**Nothing to maintain.** There is no host list. Pulse learns which senders send to each Cribl source and how often. New senders are added automatically.

**Pulse remembers every sender for 30 days.** The deploy creates a \`<dataset>_seen\` Lake dataset, and a daily \`pulse_seen\` search writes one row per sender to it. A sender that stops sending stays on the Overview and Senders pages as *not seen since* its last heartbeat, and its incident stays open. After 30 days without a heartbeat, Pulse forgets the sender and closes its incident as *forgotten after 30 days*. See [Incident lifecycle](incidents.md).

## Check the sender names

Do this on every first run, once the first heartbeats are in (about 15 minutes after the deploy). Pulse watches **senders**, and it can only miss a dead sender it does not see. If a Cribl source names its senders wrongly, Pulse watches the wrong things, and nothing in Overview looks wrong:

* **Too few senders.** 40 firewalls sending through one syslog relay show as **one** sender (*By sender IP*). A whole Cribl source shows as one entity (*One per source*). Placeholder names such as \`localhost\` merge many devices (*Unreliable*). When one of those devices dies, the others keep the merged sender alive, so Pulse never reports it.
* **Too many senders.** A key that changes from event to event, such as a free-text field or a name with a process ID, splits one device into many. The same host seen as \`web01\` and \`web01.corp.local\` counts twice. These senders come and go, and each one that stops looks missing.

**1. Count the senders.** Open **Sender names**. For each Cribl source, compare the **Senders** column with the number of devices you know send to it: your CMDB, the syslog or firewall configuration, or the team that owns the devices. Read the examples in the **Sender names** column: they should be host names or addresses you recognise.

**2. Check the keys.** Click **Check all sources**. Pulse captures each Cribl source for 10 seconds and scores its sender key on those events. It changes nothing. See [Check all sources](sender-names.md#check-all-sources) for the results.

**3. Fix each source that does not match.**

| What you see | Fix |
|---|---|
| Fewer senders than devices: *One per source*, *Unreliable*, *By sender IP* behind a relay or load balancer, or *Better key* | **Choose key** opens the Key Advisor. Pick the rule that returns the real device name, often \`kv:devname\`, the syslog header or a host field, and choose **Apply plan**. |
| More senders than devices, or the same host under two spellings | Pick a stable key with **Choose key**. For a short name next to its FQDN, set the pack variable \`PULSE_ASSET_CASE\` to \`short\` on the worker group in Cribl. It applies to every Cribl source in the group, and a pack upgrade resets it (see [Pack variables](pack-variables.md)). |
| Names that are right but unreadable, such as IP addresses | Add [display names](sender-names.md#display-names-and-received-names). Only the label changes. |
| *No events* | The source sent nothing during the capture. Check again later, or check the source in Stream. |

**4. Count again.** New heartbeats use a new key within a minute of the deploy. Wait a few minutes, refresh Sender names, and check the **Senders** column again. Each new sender then needs about 10 minutes to learn its cadence.

**Fix the keys early, and cover the old names.** After a key change, the senders under the old names stop sending and turn missing. Pulse keeps tracking a silent sender for 24 h. Renaming many senders on one Cribl source at once can then open a Cribl source incident for the old names. On the first day, with Rollup on, Pulse sends no incident alerts, so fix the keys in the first hours after the deploy. Whenever you change the key of a source that is already alerting, first open a maintenance window of 24 hours on that Cribl source in [Policies](policies.md#maintenance-windows).

## First day

After your first deploy (or any deploy that leaves the rollup empty), Pulse **learns for a day** before it sends incident alerts. The states in the UI are live right away. That first install reads the rollup, and Cribl Search opens no incidents until the rollup's oldest bucket is at least 24 h old. Until then, Setup's health check and *Settings → Setup → Search* show when alerting begins.

A later deploy does not pause alerts that are already running. If Pulse is alerting from raw heartbeats, the deploy keeps that mode until the rollup is 24 h old, then offers *Deploy Search to switch*. If alerts are paused, the health check shows *Alerts are paused until <time> UTC*. To alert during the warm-up, set **Settings → General → Advanced → Rollup** to *Off* and deploy Search.

During a first-install warm-up, accept three limits:

* A sender that went quiet **before** the deploy is **never reported**. The first install does not read older raw data.
* A sender that dies **during** the warm-up gets **no alert of its own**. It shows as missing in the UI and in the first digest after the warm-up.
* **No incident alerts** fire during the first day. A reinstall or load switch keeps an existing rollup, so the warm-up does not restart unless the rollup is lost.

Once a day has no rollup gate and no first-day wait. It also sends no incident alerts: from its first roll call after the deploy, it sends one **daily brief of missing senders**, listing the known senders with no heartbeat in the last 24 hours. A brief is not an alert. It has no reminders and no resolved message, and it never reports a sender that was down for a few hours and came back before the brief. See [Once a day: a daily brief, not alerts](incidents.md#once-a-day-a-daily-brief-not-alerts). Until the first roll call has run, the pages are empty after a reload, and *Compute now* on the Overview loads the senders.

### First-run checklist

* Open **Settings → Setup**, tick one worker group in the **Stream** view, click **Deploy everything** in the **Overview** view (**Deploy Stream** alone skips Cribl Search), and wait about 15 minutes for the first heartbeats. Incident alerts wait until the rollup holds 24 h, unless Rollup is off.
* Open **Sender names**. Check that every Cribl source shows the number of senders you expect, with real names, run **Check all sources**, and fix each source that does not match. See [Check the sender names](#check-the-sender-names).

## Next Steps

* Learn how the data moves between Stream, Lake and Search: [Architecture](architecture.md).
* Set up alert channels: [Notification channels](channels.md).
`,N=`# Glossary

## Glossary

* **Sender** — an asset that sends events to a Cribl source.
* **Observed asset** — an asset that only appears inside other senders' events.
* **Cribl source** — an input in a Cribl worker group that receives events, such as a syslog or HTTP source. Pulse watches the senders of each Cribl source.

Pulse watches senders only. Data and API field names are unchanged (\`asset\`, \`asset_src\`, \`pulse_assets\`).
`,P=`# Health and Search runs

Open **Settings → Health** (\`/settings/health\`). The page only reads (GET requests). The one search it can start is the sender count over the last hour, described below.

## The Health tab

It shows when the checks last ran, with a **Check again** button, then the lane summaries and the checks table (see [Health check](health-check.md)). Setup keeps a one-line link to this tab.

The *Fleet size* check uses a count of the senders seen in the last hour. Pulse keeps that count for 1 hour. When you open the tab or choose **Check again**, Pulse uses the saved count if it is less than 1 hour old. If it is older, or there is none, Pulse runs a new one-hour count. The check says when the count was made. While a new count is running, or if it fails, the *Fleet size* row is not shown.

## Search runs

The **Search runs** table lists Pulse's scheduled searches with their start time, duration, CPU seconds, rows in and a verdict. Filter it with **Failed and slow** or **All**. A value Cribl does not report shows "—".

## The run Drawer

Choose a search in the table to open the Drawer. Its URL carries \`?job=<id>\`, so you can share it. When the last snapshot search failed, the **See why** fix on its health check (*Last … run* and *Newest heartbeat*) opens the same Drawer. The Drawer shows:

1. A **timeline** of the run.
2. The **findings** catalog entries that match: what went wrong, with quoted evidence, a "Follows from" tag when one finding causes another, and a fix button.
3. The **query** the run used, collapsed.

If Cribl refuses a read, the Drawer names the API path it could not read.

## Findings and what each fix means

Each finding matches a known signature, such as a run that hit its time limit, a failed daily count, or a search that was not deployed. A fix button does what its label says: for example **Deploy Search** redeploys the saved searches, and **Go to Overview** opens the page that shows the sender count. Nothing runs until you choose it. When no signature matches, the finding reads *Not recognised* and **Download for support** becomes the main button.

## Ask AI about this run

**Explain this run** sends a redacted summary of the run to the AI provider you set. Names of senders, hosts and addresses are replaced (redaction) before it leaves the app. You can ask follow-up questions. With an external provider and no saved key, the section shows a note instead.

## Download for support

**Download for support** saves \`<id>.tar.gz\`, the run's diagnostics without results. If it fails, open the run in Cribl Search and use the Cribl Search **Diagnostics → Exclude Results** option, then send that file.
`,F=`# Health check

The Health check card sits under **Settings → Setup**. It reads only (GET requests) and never starts a search job. Its rows are grouped into five lanes, in this order:

| Lane | What it checks |
|---|---|
| **Stream** | On each deployed worker group: the Pulse pack version, the \`pulse_observer\` route (present, enabled, first and not final) and the Lake destination. |
| **Lake** | The heartbeat dataset (\`pulse_metrics\`) and its 5-minute rollup, and how old the newest heartbeat is. |
| **Search** | The saved searches and lookups: are they deployed by this Pulse version, enabled and on the expected schedule, did the last run finish on time, and is the rollup up to date. |
| **Alerts** | Whether an alert channel other than in-product notifications is set, whether every notification target in use still exists in Cribl, and whether alerts can fire now. For example, *Alerts are paused until &lt;time&gt; UTC* while the rollup is not yet 24 h old. |
| **Sender names** | Whether each Cribl source has real sender names, or only *Unreliable* or *One per source* verdicts. See [Sender names](sender-names.md). |

Each row has a status: **OK**, **Warning**, **Problem** or **Not checked**. The header says how many problems and warnings there are. A row with a **Fix** button links to the page where you can make the change.

Use **Download diagnostics…** in the card header to save a zip for support. See [Diagnostics](diagnostics.md).
`,I="# Incident lifecycle\n\nPulse opens an incident when a sender or a whole Cribl source goes missing and closes it when the data comes back. By default, a Cribl source incident means at least 3 watched senders on that Cribl source, and at least half of them, went silent at once: Pulse then sends one alert for the Cribl source instead of one per sender. Incidents are stored in the search results of two saved searches, not in lookups. The history of incidents is on the Incidents page.\n\n![Incident lifecycle](images/06-incident-lifecycle.svg)\n\n## Ledgers\n\n- `pulse_ledger_asset` holds sender incidents. One row per incident, with `incident_id`, `opened_at`, `last_seen_at_open`, `notified_at`, `event`, `criticality`, `state` and the entity columns (`worker_group`, `input`, `asset`).\n- `pulse_ledger_source` holds Cribl source incidents, with `asset` empty, `crit_min` and `teams` instead of `criticality` and `team`, and the counts `s_live` and `s_missing`.\n\n## Events\n\nEach ledger row has an `event`:\n\n| Event | Meaning |\n|---|---|\n| `opened` | The entity is missing and eligible, and has no open incident. It is sent once. |\n| `open` | An incident that was already notified and is still open. It is kept in the ledger and not sent again. |\n| `reminder` | Sent every *Remind every* hours while the incident is still open. |\n| `held` | Not sent: a new incident inside the sender's quiet period. Only when *Quiet period per sender* is above 0. |\n| `resolved` | The entity is sending again (`ok` or `late`). It keeps the opener's `incident_id`. |\n| `expired` | The entity left the 24 h tracking window, so Pulse stopped tracking it. It is sent like a resolve, with the same `incident_id`. |\n| `none` | Nothing happened for this entity on this run. |\n\nOn the first run, senders that are already missing are written as `open` and nothing is sent, so installing Pulse does not set off an alert storm.\n\nOpening is based on state, not on a time window. A run that starts late or is skipped still opens the incident on its next run.\n\n## Incident ID\n\n`incident_id` is `pulse:<kind>:<worker_group>:<input>:<asset>:<opened_at>`. For Cribl source incidents, `<kind>` is `source` and the sender part is empty.\n\n`incident_id` uses the **received name**, not the display name. The received name is the key, so the ID stays the same when you rename a sender with a display name. The ID is stable from `opened` to `resolved` and is unique per incident. Receivers use it to thread or dedupe events.\n\nAlerts show the sender as `<display> (<received>)`, for example `fw-paris-01 (192.0.2.10)`. When no display name is set, the received name is shown alone. The `incident_id` itself always carries the received name.\n\n## Suppressions\n\nSuppressions (acknowledged, muted, or a maintenance window) only gate **opening**. A suppression that starts after an incident is open does not close it. The incident stays open quietly, with no reminders while the sender is acked, muted or in maintenance, and it resolves normally when the data returns.\n\n## Late or missing snapshots\n\nA late, skipped or lagging state snapshot does not close anything. If a writer run finds no fresh `pulse_state` rows, it keeps every open incident as it was. It only retries events that were not delivered yet: no new `expired`, no `resolved`, and a new `incident_id` is never opened for an outage that is still going on.\n\n## Delivery\n\nDelivery is confirmed against the alert search's own results. The writer compares its ledger with the `(incident_id, event)` pairs that the alert search has delivered. An `opened` or `reminder` that was not delivered is sent again with the same `incident_id`. A `resolved` or `expired` that was not delivered is sent again on the next run.\n\nDelivery is at least once, so a receiver may get the same event twice. Use `incident_id` and `event` to dedupe.\n\n## Alert rules by criticality\n\nEvery sender belongs to one of four classes, P1 to P4 (P1 is the most critical). Each class has its own rules, set in **Settings → Alerts → Alert rules by criticality**:\n\n| Class | Alert | Wait before alerting | Quiet period | Remind every |\n|---|---|---|---|---|\n| P1 | on or off | 0 to 6 days | minutes, 0 = off | hours, 0 = off |\n| P2 | on or off | 0 to 6 days | minutes, 0 = off | hours, 0 = off |\n| P3 | on or off | 0 to 6 days | minutes, 0 = off | hours, 0 = off |\n| P4 (and unclassified) | on or off | 0 to 6 days | minutes, 0 = off | hours, 0 = off |\n\n- **Alert** off: the class never opens an incident. The Senders board shows *Not alerted* for its senders.\n- **Wait before alerting** is how long a sender stays past its tolerance before Pulse opens the incident. A wait of 24 hours or more is a *long wait*: the board shows *Alerts after N d*, and the alert is sent by the long silence search (below). Waits between 23 and 24 hours are refused, because a sender could leave the scan before it opens.\n- **Quiet period** and **Remind every** work as described in [Reminders and quiet periods](#reminders-and-quiet-periods), for each class.\n- **Unclassified senders are P4.** A sender with no criticality gets the P4 rules, and its messages say P4.\n- A sender silent for more than 7 days leaves the scan. Long silence is checked hourly over a 7-day horizon, so the longest wait is 6 days.\n- **Where alerts go** is set in Routing, not here. See [Alert routing](routing.md).\n\n**Long silence** (`pulse_alert_long_silence`) is a separate saved search for classes with a long wait. It runs hourly, reads the last 7 days of the 5-minute rollup, and sends `opened`, `reminder` and `back` events only. It is installed while some class has a long wait.\n\n**source_down** is unchanged: a whole Cribl source going silent alerts whatever the class of its senders.\n\n## Reminders and quiet periods\n\n- **Remind every (hours)** sends a `reminder` every that many hours for an open incident of that class. 0 turns reminders off.\n- **Quiet period per sender (minutes)** stops a flapping sender from alerting on every flap. After a sender's `opened` is sent, a new incident for the same sender within that many minutes of its class is written as `held` and not sent. When the quiet period is up and the sender is still missing, Pulse sends that incident's `opened`. Only `opened` starts a quiet period: `resolved`, `expired` and `reminder` events are always sent.\n\nThe quiet period applies to sender incidents only, and it is checked once per refresh period cycle. *Once a day* has no incident ledger, so the setting does nothing there.\n\n## Once a day: a daily brief, not alerts\n\n*Once a day* sends no incident alerts. It sends one **daily brief of missing senders** instead. The brief and an alert are different things:\n\n| | Incident alert (every other refresh period) | Daily brief (Once a day) |\n|---|---|---|\n| What it is | One incident per sender or Cribl source, followed over time | One snapshot of the whole fleet, once a day |\n| When it is sent | When a sender stays silent past its class's wait: about 30 minutes on Every 15 minutes, about 2 hours on Every hour | Once a day, sent by the first hourly `pulse_roll_call_notify` run after the roll call (15 minutes past it). Skipped when no sender is missing, unless all-clear is on |\n| What it says | `opened`, `reminder`, then `resolved` or `expired`, with an `incident_id` ([payload](alert-payload.md)) | `Pulse roll call: 412 of 420 seen today, 8 not seen: fw-paris-01, dc-lyon-03, …`, with no result rows attached. The email subject is *Pulse daily brief: missing senders* |\n| Who counts as missing | A sender silent past its class's wait | A known sender (seen in the last 30 days) with no heartbeat in the last 24 hours. Maintenance windows, mutes and acks still apply |\n| State | Kept in the ledgers: each event is sent once, reminders repeat, the incident closes when the sender is back | None. Nothing is opened, reminded or resolved. A sender that came back is simply not listed the next day |\n| Class rules | Wait, Remind every and quiet period per criticality | None |\n| PagerDuty | An incident that opens and auto-resolves | A plain message that nothing resolves |\n\nWhat this means in practice:\n\n- A sender that goes silent just after the brief is reported in the next one, up to about a day later.\n- A sender that was down for a few hours and came back before the brief counts as seen today. The brief never reports that outage.\n- The brief goes to the same targets as incident alerts, one notification per target.\n\nUse the daily brief to review, each morning, which senders went quiet. To catch outages as they happen, use Every hour or Every 15 minutes.\n\n## Pausing and resuming\n\n- **Pausing alerting** (switching to Once a day): open incidents are paused. No resolved notification is sent while on Once a day.\n- **Resuming alerting** (switching to Every 15 minutes, Every hour, or Every 5 minutes): senders missing now and seen in the last 24 hours are alerted once. Incidents that were still open before Once a day resolve or expire.\n",L=`# Install Pulse

Pulse is a Cribl app. You install it in your Cribl organization like any other app, then deploy it from its Setup page. This page covers what you need before you install, the three ways to install, and the settings that Pulse uses.

## Before You Install

* Cribl.Cloud or hybrid, with Cribl Search and Cribl Lake. Cribl 4.20.0 or later.
* An admin who can install packs, change routes, commit and deploy on the worker groups you want to watch.
* No external system is required. Pulse calls the Cribl Marketplace anonymously to check for app updates, Ask Pulse calls the AI provider you choose, and alerts go to the notification targets you set up. Nothing else leaves Cribl. Ask Pulse uses Cribl AI by default. Anthropic or OpenAI are optional and need your own API key. See [Ask Pulse](ask-pulse.md).

Installing the app changes nothing in your worker groups, Search or Lake. Those changes happen only when you deploy from Setup, as described in [First run](first-run.md).

## Installation

There are three ways to install Pulse. Choose the one that fits how your organization gets apps.

### Install From The Cribl Marketplace

1. In Cribl, open **Apps → Cribl Marketplace** and find **Pulse**.
2. Review the permissions and external access it declares (see [Permissions and security](permissions.md)), then install.

### Install From Git

1. Log in to Cribl and then click **Apps → View All**.
2. Click **Add App → Import from Git**.
3. Paste \`https://github.com/Cribl-Community/cc-pulse\` as the repo URL. Leave the branch as \`main\`, or enter a release tag such as \`latest\` to pin the last production release.
4. Click **Import**.

### Install From File

Download the \`.tgz\` from the [latest release](https://github.com/Cribl-Community/cc-pulse/releases/latest), then click **Add App → Import from File**.

## Configuration

Every setting has a safe default, so Pulse deploys with no configuration. The settings below are the ones you may want to review.

| Setting | Required | Description | Example | Scope |
|---|---|---|---|---|
| Lake dataset | Yes | Where heartbeats are stored (Settings → General) | \`pulse_metrics\` | per-app |
| Stream destination | Yes | Lake destination created on each group (Settings → General) | \`pulse_lake\` | per-app |
| Learning rule | No | tolerance = clamp(K × learned gap, min, max) (Settings → Thresholds) | K 3, 5 min to 4 h | per-app |
| Grace, lag, volume, collective silence | No | Alert tuning (Settings → Setup → Search, *Notify* card) | grace 0 s, delayed after 15 min | per-app |
| Sender key per source | No | Where the sender name lives (Sender names page) | \`csv:2 \\| ip\` | per worker group |
| AI provider | No | Cribl AI (default), Anthropic or OpenAI (Settings → General) | Cribl AI | per-app |

**Refresh period** (Settings → Setup → Search) sets how often Cribl Search runs Pulse's saved searches. Five periods exist, shortest first. Pulse recommends one from the senders it found while listening. Volume doesn't change cost, and Once a day is never recommended:

* **Every 6 hours** runs at 00:00, 06:00, 12:00 and 18:00 UTC with an hourly rollup: 45 searches a day.
* **Once a day** runs one roll call a day, at the time and in the time zone you choose. It sends no incident alerts, only a daily brief of missing senders: see [Once a day: a daily brief, not alerts](incidents.md#once-a-day-a-daily-brief-not-alerts). It suits fleets of up to 5,000 to 10,000 senders: its one search reads a day of heartbeats at once, and on a larger fleet it can run out of Search time and fail. Use Every hour or Every 15 minutes there.
* **Every hour** runs 145 searches a day and alerts about 2 hours after a sender goes silent.
* **Every 15 minutes (recommended)** runs 600 searches a day and alerts about 27 min after.
* **Every 5 minutes (experimental)** runs about 3× the searches of every 15 minutes and alerts about 11 min after. It sits under *Advanced*, and it is meant for short tests on a small fleet.

Picking a period writes nothing to Cribl until you deploy from Setup. Until then, Cribl Search keeps the schedule it has. See [The Search chain and refresh period](search-chain.md) for the details.

## Next Steps

* Deploy Pulse and watch the first heartbeats arrive: [First run and first day](first-run.md).
* Learn what each screen shows: [The screens](screens.md).
`,R='# Pack variables\n\nThese are the variables of the `cribl-pulse` Stream pack, version 1.4.0. Set them on the pack in Cribl. An upgrade resets them, and Deploy re-applies `PULSE_WORKER_GROUP` and `PULSE_KEYS`.\n\n## Variables\n\n| Variable | Values | Default | Purpose |\n|---|---|---|---|\n| `PULSE_WORKER_GROUP` | a worker group name | `default` | The group the heartbeat is labelled with. Deploy sets it to the group\'s name. |\n| `PULSE_KEYS` | a JSON object, `{ "<input id>": "<key spec>" }` | `{}` | Maps a Cribl source (its input id, `type:id` or just `id`) to the way its sender name is read. Cribl sources not listed use `auto`. Set from **Sender names**. |\n| `PULSE_WEAK_HOSTS` | a list of placeholder hosts, in lowercase | `localhost`, `localhost.localdomain`, `127.0.0.1`, `::1`, `unknown`, `-`, `none`, `null`, `undefined` | Host values that are skipped when reading `host`. |\n| `PULSE_ASSET_CASE` | `keep`, `lower` or `short` | `keep` | `keep` as received, `lower` lowercase, `short` lowercase with the domain removed. |\n| `PULSE_SOURCE_LABEL` | text | `(source)` | The name used when no rule finds a sender name: the Cribl source is then watched as one entity. This is the case for a `none` spec and for the last step of `auto`. |\n\n## Key specs\n\nThe key specs for `PULSE_KEYS` are the ones in the pack README:\n\n| Spec | Takes the sender name (`asset`) from |\n|---|---|\n| `host` | the `host` field |\n| `field:<path>` | an event field, e.g. `field:host.name` |\n| `json:<path>` | a path in `_raw` parsed as JSON |\n| `syslog` | the hostname in an RFC 3164 / 5424 header |\n| `csv:<n>` | column n (0-based) of `_raw` |\n| `kv:<key>` | `key=value` or `key="value"` in `_raw` |\n| `ip` | the source IP, port stripped, IPv6-safe |\n| `source` | the `source` field |\n| `regex:<pattern>` | the first capture group |\n| `none` | no sender name: the source is one entity labelled `PULSE_SOURCE_LABEL` |\n\nChain fallbacks with ` | `, for example `kv:devname | ip`. `auto` tries host, common host fields, the syslog header, `kv:devname`, `kv:dvchost`, `ip`, then the source-level entity. The rule that matched is written to `asset_src`.\n\n## Heartbeat fields\n\nThe heartbeat, `pulse.heartbeat`, is emitted once per (worker group, input, `asset`) every 60 s.\n\n| Kind | Names |\n|---|---|\n| Fields | `_metric`, `_value` (events in the minute), `bytes`, `event_lag_s` |\n| Dimensions | `worker_group`, `input`, `asset`, `asset_src`, `worker` |\n',z="# Permissions\n\nThe app runs in Strict mode (`policiesOnly`): it can call only the Cribl API paths listed in `config/policies.yml`, whatever the signed-in user's own role allows. A missing grant returns 403, and the UI names the path to add.\n\n## Cribl API Endpoints Used\n\nThis table lists every grant in `config/policies.yml`.\n\n| Method | Endpoint | Purpose |\n|---|---|---|\n| GET | `/system/info` | The Cribl version |\n| GET | `/system/logs/notifications.log` | Diagnostics bundle: the last 24 h of notification delivery |\n| GET | `/master/groups` | List worker groups |\n| GET, PATCH | `/master/groups/*` | Read a group; deploy its committed config |\n| POST | `/version/commit` | Commit a change |\n| GET | `/m/*/system/inputs`, `/m/*/system/inputs/*` | List the Cribl sources of a group |\n| POST | `/m/*/system/capture` | Key Advisor: a short live capture of raw events from a Cribl source (the sample is shown in the UI only; the app does not store it) |\n| GET, POST | `/m/*/system/outputs` | List destinations; create the Lake destination |\n| GET, PATCH | `/m/*/system/outputs/*` | Read and update the Lake destination |\n| GET, PATCH | `/m/*/routes/*` | Read and update the `pulse_observer` route |\n| GET, POST, PUT | `/m/*/packs` | List, install and upgrade the pack |\n| GET, PATCH | `/m/*/packs/*` | Read and update the installed pack |\n| GET, PATCH | `/m/*/p/*` | Pack variables (worker group, sender keys) |\n| GET | `/m/*/p/*/system/inputs`, `/m/*/p/*/system/inputs/*`, `/m/*/p/*/routes`, `/m/*/p/*/routes/*` | Read the pack's inputs and routes (edits made on the group) |\n| GET, POST | `/products/lake/lakes/default/datasets` | List datasets; create the heartbeat dataset and its rollup |\n| GET | `/products/lake/lakes/default/datasets/*` | Read a dataset (it is never edited or deleted) |\n| GET | `/m/default_search/search/datasets/pulse_metrics`, `.../pulse_metrics_5m`, `.../pulse_metrics_pq`, `.../pulse_metrics_pq_5m` | Read the heartbeat datasets. Search grants datasets by name, with no wildcard |\n| GET | `/m/default_search/search/datasets/$vt_results` | Read the results of earlier Pulse searches |\n| GET | `/m/default_search/search/srr/exportToLake` | Lets the rollup search write its 5-minute rollup to Lake |\n| GET, POST | `/m/default_search/search/jobs`, `/m/default_search/search/jobs/*` | Run the detection queries and read their results; the measured search cost |\n| GET, POST | `/m/default_search/search/saved` | List and create the scheduled searches |\n| GET, PATCH | `/m/default_search/search/saved/*` | Read and update a scheduled search |\n| GET, POST | `/m/default_search/notifications` | List and create notifications |\n| GET, PATCH | `/m/default_search/notifications/*` | Read and update a notification |\n| GET, POST, PUT | `/m/default_search/system/lookups` | List and publish the Pulse lookups |\n| GET, PATCH | `/m/default_search/system/lookups/*` | Read and update a Pulse lookup |\n| GET, POST | `/notification-targets` | List notification targets; create one (Pulse never edits or deletes a target) |\n| GET | `/notification-targets/*` | Read a notification target |\n| POST | `/ai/q/agents/open_investigator` | Cribl AI for Ask Pulse |\n\n## Live capture\n\nKey Advisor takes a short live capture of raw events from one Cribl source, so it can show a sample and suggest a sender rule. The grant is `POST /m/*/system/capture`. It allows the app to start a capture on any Cribl source of any worker group, whatever the signed-in user's own role allows. Captured events are shown in the UI only. Pulse does not store them in KV, in the pack or in Lake.\n\nBecause the grant applies to every group, share the app only with people who may see raw events from those Cribl sources.\n\n## Changes need your confirmation\n\nPulse never sends a DELETE request and never edits or deletes a Lake dataset. Changes to your Cribl configuration (pack, route, destination, dataset, scheduled searches, notifications, lookups) are shown as a plan and run only after you confirm it.\n\n## External API Access\n\n### Default Configuration\n\n* `config/policies.yml`: the Cribl API grants above.\n* `config/proxies.yml`: the Cribl Marketplace catalog, for the update check, and two optional AI providers, used only if you choose them for Ask Pulse.\n\n### External Endpoints\n\n| Host | Path | Method | Used when | Credentials |\n|---|---|---|---|---|\n| `marketplace.cribl.io` | `/api/v1/apps/dispensary` | GET | Always: the update check, about 5 seconds after Pulse loads and then every 6 hours | None. The call is anonymous and sends nothing about your environment |\n| `api.anthropic.com` | `/v1/messages` | POST | AI provider is set to Anthropic | `x-api-key` header, injected by the platform proxy from encrypted app KV |\n| `api.openai.com` | `/v1/chat/completions` | POST | AI provider is set to OpenAI | `Authorization: Bearer` header, injected by the platform proxy from encrypted app KV |\n\nPulse calls the Cribl Marketplace anonymously to check for app updates. Ask Pulse calls the AI provider you choose. Alerts go to the notification targets you set up. Nothing else leaves Cribl: the platform proxy blocks any host or path not listed in `config/proxies.yml`.\n\nWhen you choose Anthropic or OpenAI, Ask Pulse sends that provider your question and a short status summary: counts per state, Cribl source and worker group names, up to 60 sender names with their owner and criticality, and the names of suspicious and unowned senders. Query results and raw events are not sent.\n\n## Security\n\nPulse runs inside your Cribl environment. Keys for AI providers are written encrypted and cannot be read back by the browser. Review the grants in `config/policies.yml` and the hosts in `config/proxies.yml` at install time.\n",B=`# Policies

Policies decide when silence is expected, which senders cover for each other, and how new senders are classified. Open them from *Settings → Policies*, which has three tabs: **Maintenance**, **HA clusters** and **Classification**.

## Maintenance windows

A maintenance window says that silence is expected. Inside a window, a silent sender is not alerted and shows as *Maintenance*.

To schedule a window:

1. Choose **Applies to**: *Everything*, a worker group, or one Cribl source on a worker group. The helper text shows how many senders the scope covers today.
2. Choose **Starts**: *Now*, *In 1 hour*, *Tonight at 22:00* or *In a day*.
3. Enter **Lasts (hours)**, and an optional **Reason**.
4. Select **Schedule window**.

The most specific window wins: a Cribl source first, then a worker group, then everything. One window per scope is active at a time.

The **Windows** list shows each window as *Active*, *Scheduled* or *Ended*, with its time range and reason. Select **End now** on an active window, or **Cancel** on a scheduled one, to remove it. Pulse asks you to confirm first. The affected senders alert normally again.

Saving a window publishes it to the Search lookup \`pulse_maintenance.csv\`. The senders it covers change state at once.

## Acknowledgements and mutes

Two actions quiet a sender without changing its configuration:

* **Acknowledge** tells Pulse you know about a silence. Pulse asks you to confirm first. The acknowledgement ends by itself when the sender sends again, or after a day at most, so a new silence alerts normally. **Remove acknowledgement** on the sender page ends it early.
* **Mute 4 h** stops alerts for a sender for four hours. Use it for a sender you expect to stay quiet for a while. **Unmute** ends it early. Ask Pulse can propose a mute of a different length.

Both are on the sender page. You can also acknowledge a missing sender with **Ack** in the **Needs attention** list on Overview. Acknowledged and muted senders show their own state, *Acknowledged* or *Muted*, on the screens.

## HA clusters

An HA cluster groups senders that back each other up, such as a firewall pair, domain controllers or a load-balanced pool. A silent member stays *Covered by HA* while enough of the other members keep sending. Pulse alerts only when the cluster itself is at risk.

To create a cluster on the **HA clusters** tab:

1. Enter a **Name**.
2. Enter **Members**: at least two sender names, separated by commas. Pulse checks each name against the senders it knows.
3. Select **Create cluster**.

Each cluster section shows how many members are sending, and the **Minimum share up**. The default is 50%. Set your own value on the cluster and Pulse alerts when fewer than that share of its members send.

Cluster membership is stored with each sender. Classification rules can set it too.

## Classification rules

Classification rules give new senders an owner, a criticality, an environment and an HA cluster, the moment they appear. Use them when a name tells you what the sender is.

To add a rule on the **Classification** tab:

1. Enter **Sender name matches**, a regular expression that is not case-sensitive, for example \`^fw-|^pa-\`.
2. Optionally enter **On sources matching**, to limit the rule to Cribl sources whose name matches.
3. Set **Criticality**, **Owning team**, **Environment** and **HA cluster** as needed.
4. Check the line *Matches N senders today*, then select **Add rule**.

Rules are applied in order, and the first match wins. A value you type for a sender on its own page always wins over a rule. Each saved rule lists how many senders it matches, and **Remove** deletes it.

Saving a rule publishes it to the Search lookup \`pulse_assets.csv\`.
`,V=`# Removing Pulse

Remove Pulse takes Pulse's own objects out of this Cribl environment: the Search saved searches, notifications and lookups, and the Stream route, pack and destination on each worker group. It does not touch your data. Use it when you no longer want Pulse running here, or before you reinstall it from scratch.

## Where the button is

Open **Settings → General** and scroll to the last section, **Remove Pulse**. Click **Remove Pulse…**. Opening the section reads nothing. The scan starts only when you click the button.

## What it removes

The confirmation shows a table with *Where* and *What is removed*, one row per object type with a count. Click *Review every object* to see each id. There are two parts, and both are ticked by default. You can untick one part, for example to keep the alerts while you re-deploy Stream.

**Search** (\`default_search\`), in this order:

1. A backup of the Search objects is taken first.
2. Every Pulse notification is deleted. This comes first, so no half-removed search can alert.
3. Every Pulse saved search is deleted.
4. The four Pulse lookups are deleted. This comes last, because the searches read them.
5. The Search deployment record is cleared.

**Stream**, one lane per worker group, in this order:

1. The \`pulse_observer\` route is removed from the group's routes. Every other route stays as it was, in the same order. The change is committed and deployed, and the data stops here.
2. The \`cribl-pulse\` pack is deleted from the group, unless another route or pipeline still uses it.
3. The Pulse destination is deleted, unless another route or output still sends to it. Only a Cribl Lake destination whose description starts with *Pulse heartbeat metrics* is treated as Pulse's.
4. The change is committed and deployed.
5. Pulse's own records for the group are cleared: the deployment, keys, key changes, key counts, known sources and known senders.

If a step fails, only that group stops. Use **Retry** or **Skip** on the failed row. A pack or destination that another route still uses is shown as *kept* with its reason, not as a failure.

## What is left in place

The confirmation lists these under *Left in place*. Remove Pulse never deletes them.

* **Lake datasets**: \`pulse_metrics\`, \`pulse_metrics_5m\` and their \`_pq\` copies. They hold data, and retention expires them.
* **Notification targets**: they are organisation-wide and can be shared with other apps or teams.
* **\`pulse_*\` ids that are not Pulse's**: for example, a saved search you named \`pulse_my_report\`. Only ids that match Pulse's own patterns are removed.
* **The Pulse app itself**, with its settings, backups, run history, inventory, overrides and maintenance windows.

An admin who wants to delete these by hand does it in the Cribl UI: datasets in Lake, notification targets in Search, and the app from the app list in Cribl.

## Undo

* **Search**: open **Backups…** in the Pulse app and restore the Search backup. It puts the saved searches, notifications and lookups back.
* **Stream**: Pulse does not undo the Stream removal. Deploy again from **Setup** to put the route, pack and destination back.

After a removal, Pulse shows the first-run setup state, because there are no deployment records. Deploying from Setup brings it back.

## Demo mode

Demo mode cannot run Remove Pulse. The button is shown, but *Remove* is disabled, as Deploy is in demo mode.

## Related

* [Data and storage](data-storage.md): what Pulse keeps in KV and in Lake.
* [Retire a sender](retire-a-sender.md): removing one sender without removing Pulse.
`,ae=`# Retire a sender

**Retire…** tells Pulse that a sender is gone for good: decommissioned, replaced or renamed. Pulse stops expecting it now, instead of listing it as *not seen* for 30 days.

## What Retire… does

A retired sender is not counted, not listed and never alerted.

* **Not counted:** the next run leaves it out of the sender counts.
* **Not listed:** the pages hide it at once, because they read the overrides. The next run also drops it from the list of known senders, so the Once a day roll call does not list it.
* **Never alerted:** no missing alert or reminder is sent for it. If it had an open incident, the incident expires on the next ledger run, and the Incidents page shows the note of the retire, for example *Retired by alice.*

Retire is an override, like a mute or an acknowledgement. It is written to the Search lookup \`pulse_overrides.csv\` with the time the sender was last seen and a note that says who retired it.

## Where to find it

* **The sender page:** choose **Retire…** in the actions at the top of the page to retire that one sender.
* **The Not seen lists on Overview and Senders:** tick the senders you want to retire, then choose **Retire…** above the list. The button stays disabled until at least one sender is ticked.

## The confirmation

**Retire…** never writes anything on its own. It opens a confirmation Modal that names the senders and says what happens, for example:

> **Retire 3 senders?** Pulse stops expecting them now: no alert, not counted. If one sends again, it comes back as new.

Nothing is written until you choose **Retire** in the Modal. Close it to cancel. Pulse then reports whether the write succeeded.

## If a retired sender sends again

A retire covers only what the sender sent up to the moment it was retired. If the sender sends a heartbeat after that, it comes back as new: Pulse learns it again like any new sender, counts it and alerts on it. There is nothing to undo. The app removes the stale override the next time it writes the overrides.

## How long the override stays

The override has no end date. Once the sender has left the list of known senders it has nothing left to do, so the app removes retire overrides older than \`ROLL_CALL_FORGET_D\` days (30) the next time it writes the overrides.

## Demo mode

In demo mode **Retire…** writes nothing. The Modal opens and closes as usual, but no override is saved and the Search lookup is not changed.

## Related

* [Sender names](sender-names.md): **Retire old names** after a key change retires the old names the same way.
* [Policies](policies.md): mutes, acknowledgements and the other overrides.
* [Incident lifecycle](incidents.md): how incidents open, resolve and expire.
`,H="# Alert routing\n\nBy default every alert goes to the targets under *Everything else*. Routes let you send some alerts elsewhere. Configure them in *Settings → Setup → Search → Routing*. The targets themselves are set up under [Notification channels](channels.md).\n\n## Routes\n\n- **Routes are ordered.** Pulse checks them top to bottom. You can have up to 5 routes. Use the up and down arrows to reorder them.\n- **Matchers** decide whether a route applies. A route can match on:\n  - **Alert kinds:** *Missing sender* (`missing`, a sender went silent), *Source down* (`source_down`, a whole Cribl source stopped sending) and *Digest* (`digest`, a grouped summary). Empty means all kinds.\n  - **Max criticality:** the route applies to senders at this criticality or more critical (*P1 only* to *P1–P4*). *Any criticality* matches every alert.\n  - **Team:** the sender's owning team, as set on the sender page or by a classification rule.\n  - **Source:** a single Cribl source. *Any source* matches every one.\n\n  All matchers on a route must match (they are AND-ed). A route with no matchers matches every alert.\n- **Final routes.** When a route is marked *Final* and matches an alert, no later route sees that alert. Alerts that match no final route fall through to the next route and, if nothing else matches, to *Everything else*. Non-final routes do not stop later routes, so one alert can reach several routes. The count and the *(+N more: …)* list in a route's message cover only the alerts that route received.\n- **Everything else** is the default route. It receives every alert that no final route matched. It uses the targets you set under *Channels*. It is always last and cannot be removed.\n- **Notification IDs.** Each saved search keeps its `pulse_` prefix. Every notification has one target. The first default target gets `<search>_notification`, and each further default target gets `<search>_notification__<targetId>`. A route is `<search>_route_<rid>`, where `<rid>` is `r1` to `r5` and stays the same when you edit or reorder the route. Each target of a route gets its own notification, `<search>_route_<rid>__<targetId>`. When a search writes result slots, `_s1` to `_s4` copies such as `<search>_notification_s1` hold the extra result slots of the same notification. The roll call uses `pulse_roll_call_notification`, or `pulse_roll_call_notification__<targetId>` per target. The older IDs from before this scheme, which end in `_slack` or `_json`, are disabled, never deleted. Pulse cannot delete notifications, so you can remove a disabled one yourself in Cribl Search.\n- **Message format per target type:**\n\n  | Target type | Format | What it sends |\n  |---|---|---|\n  | Slack | Slack message (`slack`) | One line in Slack mrkdwn with a link to the incident view |\n  | Email, bulletin, SNS, PagerDuty | Text (`text`) | The alert sentence, counts and links. PagerDuty gets the summary line, up to 1,000 characters, with severity from the route |\n  | Generic webhook, Teams | JSON (`json`) | The Pulse alert event v1 described in [Pulse alert event v1](alert-payload.md), as a JSON string |\n\n- **Removed routes are disabled, not deleted.** When you delete a route, change it so it no longer matches its saved search, or switch a channel off under *Channels*, Pulse disables the notification that belonged to it the next time you apply the plan. A disabled notification stays visible in Cribl and sends nothing. Pulse cannot delete notifications, so you can remove a disabled one yourself in Cribl Search if you no longer need it.\n\n## Settings\n\nThe **Notify** card in *Settings → Setup → Search* has three options. They decide which incident events are sent, and how often. The incident events themselves are described in [Incident lifecycle](incidents.md).\n\n- **Send recovery notifications** (default on). When off, every route sends only `opened` and `reminder` events, and no `resolved` or `expired` events.\n- **Remind every (hours)** (default 0). When above 0, an open incident sends a `reminder` every that many hours. 0 turns reminders off.\n- **Quiet period per sender (minutes)** (0 to 1440, default 0 = off). It stops a flapping sender from alerting on every flap. After a sender's `opened` is sent, a new incident for the same sender within that many minutes is written as `held` and not sent. When the quiet period is up and the sender is still missing, Pulse sends that incident's `opened`. If the sender is back first, the held incident is dropped with no message and no `resolved`, because nothing was announced. Only `opened` starts a quiet period: `resolved`, `expired` and `reminder` events are always sent as before, so PagerDuty Events v2 still auto-resolves. The sender stays on the board as missing the whole time; unlike *Mute*, only the repeated messages stop.\n\n  The quiet period applies to sender incidents only, not to source incidents. It is checked once per refresh period cycle: every 5 minutes, every 15 minutes or every hour, so on *Every hour* a quiet period under 60 minutes does nothing. *Once a day* sends no incident alerts, so the field is disabled there. If one Pulse run is skipped or finds no fresh data, a flapping sender can alert one extra time. A new quiet period takes effect when you deploy Search; until then, Setup shows it as a change not deployed yet.\n",U="# Saved searches\n\nPulse runs scheduled searches in your Cribl environment. Each one is named `pulse_*` and has `keepLastN: 2`, so only the two latest job records are kept. The exception is the routing searches (`pulse_route_*`) on Every 15 minutes and Every hour. They keep 4 and 3, because each one checks its own past results so it never sends an alert twice. The load you pick sets how many runs there are:\n\n| Load | Runs a day | Alert delay | Notes |\n|---|---|---|---|\n| Every 6 hours | 45 | about 8½ hours | Hourly rollup, the chain runs at 00:00, 06:00, 12:00 and 18:00 UTC |\n| Once a day | 1 | none (no incident alerts) | One roll call, `pulse_roll_call`, at the time and in the time zone you choose, and a daily brief of missing senders ([not an alert](incidents.md#once-a-day-a-daily-brief-not-alerts)) |\n| Every hour | 145 | about 2 hours | About one twelfth of Every 5 minutes |\n| Every 15 minutes (recommended) | 600 | about 27 min | The same chain on a 15-minute cadence, 4 minutes between steps |\n| Every 5 minutes (experimental) | 1,752 | about 11 min | Under *Advanced*; about 3× every 15 minutes |\n\nThe table below lists the seven searches of the 5-minute chain (the Every 5 minutes load). Their crons are the 5-minute ones.\n\n| Search | Reads | Cron (UTC) | Offset |\n|---|---|---|---|\n| `pulse_state` | Heartbeats (`pulse_metrics`, `pulse_metrics_5m`) and three lookups: `pulse_maintenance`, `pulse_overrides`, `pulse_assets` | `*/5 * * * *` | 0 |\n| `pulse_ledger_asset` | `$vt_results` of `pulse_state`, its own previous run and `pulse_alert_missing` | `2-59/5 * * * *` | 2 |\n| `pulse_ledger_source` | `$vt_results` of `pulse_state`, its own previous run and `pulse_alert_source_down` | `2-59/5 * * * *` | 2 |\n| `pulse_rollup` | Heartbeats (`pulse_metrics`) | `3-59/5 * * * *` | 3 |\n| `pulse_alert_missing` | `$vt_results` of `pulse_ledger_asset` and of its own past runs, and the `pulse_names` lookup (display names) | `4-59/5 * * * *` | 4 |\n| `pulse_alert_source_down` | `$vt_results` of `pulse_ledger_source` and of its own past runs | `4-59/5 * * * *` | 4 |\n| `pulse_source_digest` | `$vt_results` of `pulse_state` | `7 * * * *` (hourly) | 7 |\n\n* **The 5-minute cycle.** The searches run as a chain, each a couple of minutes after the one it reads, so it reads a finished run. `pulse_state` runs at minute 0, 5, 10, and so on. The two ledger writers run 2 minutes later and open, remind and resolve incidents from the `pulse_state` snapshot. The two alert searches run 2 minutes after the writers and send the ledger events they have not sent yet. `pulse_rollup` runs at minute 3 and writes the 5-minute rollup (`pulse_metrics_5m`); it never reads `$vt_results`. `pulse_source_digest` runs once an hour and reads the `pulse_state` snapshot.\n* **Other refresh periods.** **Every hour** runs the six searches once an hour instead (`pulse_rollup` at :03, `pulse_state` at :05, the ledger writers at :15, the alert searches at :25, and the digest at minute 15 of the roll-call hour): 145 searches a day. **Every 15 minutes** runs the chain with `pulse_state` on `*/15`, the writers on `4-59/15`, `pulse_rollup` on `3-59/15`, the alert searches on `8-59/15`, and the digest at :07: 600 searches a day. **Every 6 hours** runs the chain four times a day with an hourly rollup: 45 searches a day. **Once a day** disables all seven and runs one search, `pulse_roll_call`, once a day at the time and in the time zone you choose. It reads the heartbeats, its own previous run and five lookups. Its notification is sent by a second search, `pulse_roll_call_notify`, which reads the roll call's result every hour for six hours after it and sends each run once. It suits fleets of up to 5,000 to 10,000 senders: its one search reads a day of heartbeats at once, and on a larger fleet it can run out of Search time and fail. Use Every hour or Every 15 minutes there.\n* **What scans the dataset.** Only `pulse_state` and `pulse_rollup` scan the heartbeat dataset. The ledger writers, the alert searches and the digest read earlier results in `$vt_results`.\n",W=`# The screens

This page describes the main screens in Pulse: Setup, Overview, Incidents, Worker groups, the sender page and Sender names. The sidebar lists Overview, Incidents, Senders, Worker groups and Sender names. Setup lives under *Settings*.

## Setup

*Settings → Setup* is where you deploy Pulse to your worker groups. It shows one plan for the whole fleet, in three views:

* **Overview.** A summary of the Stream and Search parts, the Health check once Pulse is deployed, and **Deploy everything**, which deploys both.
* **Stream.** The worker groups. Tick a worker group to include it. A group with no workers cannot be ticked. In **Sources to watch**, *All* watches every Cribl source in the group, and *Pick* opens a drawer where you tick individual sources. **What the deploy does** shows, for each ticked group, that Pulse installs or upgrades the pack, the destination and the route, then commits and deploys. An unticked group shows *not in this deploy*. **Deploy Stream** deploys only the worker groups.
* **Search.** The *Before you deploy* card (how often Pulse checks, the Refresh period, and where alerts go), the **Cribl Search alerts** card, the channels, the routes and the notify settings. Nothing here is written until you deploy. **Deploy Search** deploys only the saved searches, notifications and lookups.
* **Show the plan** opens the run view, with one row per step. Each Deploy button asks for one confirmation, then runs the plan in that view. Do not close the tab while it runs.

## Overview

Overview answers one question: who stopped sending, and why.

* **Summary.** One sentence on what is wrong right now. **Ask Pulse** opens a box that answers questions in plain language. See [Ask Pulse](ask-pulse.md).
* **Health tiles.** The share of senders reporting now, how many are missing (and how many of those are critical), and availability compared with the previous period.
* **Fleet heartbeat.** Events across every watched Cribl source. The dashed line is the number of senders reporting. A red band marks when fewer senders reported than usual.
* **Needs attention.** Missing senders first, then by criticality, then by how far past their tolerance. *Ack* acknowledges a sender until it sends again. See [Policies](policies.md).
* **Time range.** One range for every chart on the page.
* **New since last acknowledged.** New sources and senders, shown until acknowledged. The Sender names nav item and the Overview title count them.

### New sources and senders

A **new source** is a Cribl source in a watched worker group, from its config listing or heartbeats, that Pulse has not seen before. A **new sender** is a sender that sends to a source Pulse already knows. Only watched groups are checked. The first load records what it sees as known, so an existing install does not list its whole fleet as new. A key change renames senders on a source: the new names replace the old and are not reported as new. Many new senders on one source in one refresh show as a single **burst** row, and items beyond the list's limit show as one **over-cap** row.

* **Acknowledge** clears one item, and a Toast with **Undo** lasts 10 seconds. **Acknowledge all** asks for confirmation and shows the count. Acknowledgements are shared by all users. Applying a sender key on a source acknowledges that source.
* **Measure keys** on one source's row sends extra rows for that source only, for 5 minutes. Nothing else changes.

## Incidents

The Incidents page lists every silence that went past its tolerance in the range you pick. Silences that started together on one Cribl source are merged into one entry.

* The tiles at the top count incidents in the range and how many are still open, shared causes (several senders that stopped within 2 minutes), flapping senders, and availability.
* The **Timeline** tab shows incidents per hour, stacked by reason, and a feed of each incident with its sender and its Cribl source, newest first.
* The **Least available** tab ranks senders by availability, least available first.
* The **Flapping** tab lists the senders with three or more incidents in the range, which often means their tolerance is too tight.

How an incident opens, reminds and resolves is described in [Incident lifecycle](incidents.md).

## Worker groups

The Worker groups page shows each worker group and the Cribl sources on it.

* For each worker group: its health, the number of senders, the number of Cribl sources, and how many senders are missing and late.
* For each Cribl source: its health, how many senders report now out of the total, the number missing, and the mix of states.
* Select a group or a source to see its senders, their state, criticality and owner.

## The sender page

Select any sender name to open its page. It answers: why is this one missing?

* **Actions.** *Acknowledge* (it ends when the sender sends again, or after a day), *Mute 4 h*, *Tune threshold* and *Edit sender info*.
* **The numbers behind the alert.** How long the sender has been silent, how often it normally sends, the tolerance that gives, and its availability.
* **Why it is missing.** How Pulse identifies this sender, and the most likely cause. When several senders stopped together on the same Cribl source, Pulse points at a shared cause, such as a deploy, a network segment or a common forwarder.
* **Activity.** Events per 5 minutes over 6 hours, or per 10 minutes over 24 hours. Shaded areas are silences, red when longer than the tolerance. Sender info (owner, criticality, runbook) sits beside the chart.
* **Checks.** The reasoning, one line per check: past tolerance or not, whether the Cribl source still receives from other senders, and whether the worker group is still sending.
* **Alerting for this sender.** The tolerance the learning rule gives, and an override if you want a different one. See [Thresholds](thresholds.md).

## Sender names

The Sender names page shows how Pulse finds each sender's name in every Cribl source, and how to fix it when the \`host\` field is missing or useless. The full rule chain is in [Sender names](sender-names.md).

### The Cribl sources table

The table has one row per Cribl source, worst first. Its columns are:

* **Cribl source** and its worker group.
* **Name quality**: the verdict for the source. It is one of four:
  * **Identified**: the senders have real names, not only IP addresses.
  * **By sender IP**: Pulse uses the sender IP address as the name. This is common behind relays and NAT, which can hide the real senders.
  * **Unreliable**: the names are placeholders, such as \`localhost\`, so senders cannot be told apart.
  * **One per source**: the whole Cribl source is one entity. Pulse still alerts when it goes quiet, but it cannot name the senders.
* **Senders**: the number of senders on the source.
* **Found by**: the rule that matched each sender, such as the host field or the sender IP.
* **Sender names**: the first few names. A received name that a display name replaces is shown in grey beside it.
* **Key rule** and **Check**: the saved rule, and the result of a check of the source against its samples.

For a source marked *Unreliable* or *One per source*, select **Choose key** to open the Key Advisor. It listens to the Cribl source for a few seconds, suggests rules from real events, and shows which sender each rule would give. Apply the rule to the worker group from the drawer. Use **Check all sources** to score every source at once, without changing any key.

### Display names

The **Display names** card overrides a received name that is hard to read. Alerts and the app then show the display name.

* **Add** creates a display name for one received name.
* **Paste CSV** takes lines of \`received,name\` from a spreadsheet. Preview them first, then save the valid rows. A header row \`received,name\` is ignored.
* Each row shows the received name, the Cribl sources it appears on, the display name, and when it was last seen. A name not seen for 24 hours is marked as such.
* Saving a change replaces the Search lookups \`pulse_names.csv\` and \`pulse_assets.csv\` after you confirm.

The received name is the key Pulse receives in heartbeats. It does not change in searches or links.

## See also

* [Ask Pulse](ask-pulse.md)
* [Policies](policies.md)
* [Thresholds](thresholds.md)
* [Glossary](glossary.md)
`,G="# The Search chain and refresh period\n\nPulse runs its work as scheduled searches in Cribl Search. Each one is named `pulse_*` and has `keepLastN: 2`, so only the two latest job records are kept. The exception is the routing searches (`pulse_route_*`) on Every 15 minutes and Every hour. They keep 4 and 3, because each one checks its own past results so it never sends an alert twice.\n\n![The Cribl Search chain on the Every 15 minutes load](images/05-search-chain.svg)\n\n## Refresh period\n\n**Refresh period** (Settings → Setup → Search) sets how often Cribl Search runs Pulse's saved searches. Five periods exist, shortest first. Pulse recommends one from the senders it found while listening; the sender volume doesn't change the cost, and Once a day is never recommended. **Every 6 hours** runs the chain at 00:00, 06:00, 12:00 and 18:00 UTC, with an hourly rollup: 45 searches a day. **Once a day** runs one roll call a day at the time and in the time zone you choose (who is reporting, who is missing), with no incident alerts; it carries its result forward between runs, and the history charts read raw data on demand instead of running on every tick. It suits fleets of up to 5,000 to 10,000 senders: its one search reads a day of heartbeats at once, and on a larger fleet it can run out of Search time and fail. Use Every hour or Every 15 minutes there. **Every hour** runs 145 searches a day and alerts within about 2 hours after a sender goes silent. **Every 15 minutes (recommended)** runs 600 searches a day and alerts about 27 minutes after. **Every 5 minutes (experimental)** runs 1,752 searches a day, about 3× every 15 minutes, and alerts about 11 minutes after; it sits under *Advanced*, you tick *I understand every 5 minutes is experimental* to choose it, and an install already on it sees a switch prompt in Settings → Setup → Search. Cribl Search is shared by everyone on the org: when it is busy, Pulse's searches start late and alerts arrive later than the schedule says, so 5 minutes is for short tests on a small fleet, not for production. The heartbeat follows the refresh period: 60 seconds on Every 5 minutes and Every 15 minutes, 900 seconds on Every hour, and 3,600 seconds on Every 6 hours and Once a day (see [Refresh period and accuracy](#refresh-period-and-accuracy)). A slower heartbeat changes no worker CPU or memory and only saves a little Lake storage, while the Search runs are where the cost is. Picking a period writes nothing to Cribl until you deploy from Setup; until then Cribl Search keeps the schedule it has. Searches that a period does not use are disabled, never deleted.\n\n| Load | Searches a day | Alert delay | Notes |\n|---|---|---|---|\n| Every 6 hours | 45 | about 8½ hours | Hourly rollup, the chain at 00:00, 06:00, 12:00 and 18:00 UTC |\n| Once a day | 1 | none (no incident alerts) | One roll call, `pulse_roll_call`, at the time and in the time zone you choose, and a daily brief of missing senders ([not an alert](incidents.md#once-a-day-a-daily-brief-not-alerts)) |\n| Every hour | 145 | about 2 hours | About a quarter of Every 15 minutes |\n| Every 15 minutes (recommended) | 600 | about 27 min | The same chain on a 15-minute cadence, 4 minutes between steps |\n| Every 5 minutes (experimental) | 1,752 | about 11 min | Under *Advanced*; about 3× every 15 minutes |\n\n## Refresh period and accuracy\n\nEach refresh period has one accuracy. It sets how often a sender's heartbeat is written (`PULSE_HB_PERIOD_S`) and the size of the rollup bucket, so it also sets how exactly Pulse can say when a sender stopped:\n\n| Refresh period | Accuracy | Heartbeat period | Rollup | What Pulse tells you |\n|---|---|---|---|---|\n| Every 5 minutes (experimental), Every 15 minutes | To the minute | 60 s | `${dataset}_5m` | when a sender stopped, to the minute; gaps of 2 minutes and more |\n| Every hour | To the quarter hour | 900 s (15 min) | `${dataset}_15m` | when it stopped, to the quarter hour |\n| Every 6 hours | To the hour | 3,600 s (1 h) | `${dataset}_1h` | when it stopped, to the hour |\n| Once a day | To the hour, checked once a day | 3,600 s (1 h) | none (the roll call reads raw data) | when it stopped, to the hour |\n\n**Accuracy per group.** Settings → Data has an *Accuracy* setting for each worker group. *Follow the refresh period* is the default. You can make a group coarser (To the quarter hour, To the hour), never finer, because a finer rollup would throw the detail away. The deploy plan writes the heartbeat period for each group, with a confirmation first. Pulse recommends a coarser group when the senders don't fit the refresh period, and names the group.\n\n**Counts lag one period.** A sender's count (events and bytes) arrives on its next heartbeat, so the volume chart on the sender page is one period late. The last period's count before a sender stops is lost. The page says *counted every 15 minutes* or *counted every hour* when the period is longer than a minute.\n\n**A switch restarts the count.** When you change the refresh period, or a group's accuracy, Pulse does not copy the old data into the new rollup. It counts again from the time of the switch. The confirmation says so and shows when the restart ends. For 24 hours after the switch a banner on the Overview, Senders and Incidents pages says Pulse is restarting its count and until when. Searches look only at data from the switch onward, so history before it is not read. Open incidents stay open until the count catches up: while the restart lasts, the incident ledgers and the long-silence alert do not expire or drop an incident because its sender is not in the new count yet. Normal expiry resumes once the restart window is cleared, 26 hours after the switch.\n\n## The 5-minute chain\n\nThe table lists the seven searches of the 5-minute chain. The other loads use the same names with different crons.\n\n| Search | Reads | Cron (UTC) | Offset |\n|---|---|---|---|\n| `pulse_state` | Heartbeats (`pulse_metrics`, `pulse_metrics_5m`) and 3 lookups: `pulse_overrides`, `pulse_assets` and `pulse_maintenance` | `*/5 * * * *` | 0 |\n| `pulse_ledger_asset` | `$vt_results` of `pulse_state`, its own previous run and `pulse_alert_missing` | `2-59/5 * * * *` | 2 |\n| `pulse_ledger_source` | `$vt_results` of `pulse_state`, its own previous run and `pulse_alert_source_down` | `2-59/5 * * * *` | 2 |\n| `pulse_rollup` | Heartbeats (`pulse_metrics`) | `3-59/5 * * * *` | 3 |\n| `pulse_alert_missing` | `$vt_results` of `pulse_ledger_asset` and its own past runs, and the `pulse_names` lookup for the alert label | `4-59/5 * * * *` | 4 |\n| `pulse_alert_source_down` | `$vt_results` of `pulse_ledger_source` and its own past runs | `4-59/5 * * * *` | 4 |\n| `pulse_source_digest` | `$vt_results` of `pulse_state` | `7 * * * *` (hourly) | 7 |\n\n* **The 5-minute cycle.** The searches run as a chain, each a couple of minutes after the one it reads, so it reads a finished run. `pulse_state` runs at minute 0, 5, 10, and so on. The two ledger writers run 2 minutes later and open, remind and resolve incidents from the `pulse_state` snapshot. The two alert searches run 2 minutes after the writers and send the ledger events they have not sent yet. `pulse_rollup` runs at minute 3 and writes the 5-minute rollup (`pulse_metrics_5m`); it never reads `$vt_results`. `pulse_source_digest` runs once an hour and reads the `pulse_state` snapshot.\n* **Other refresh periods.** **Every hour** runs the six searches once an hour instead (`pulse_rollup` at :03, `pulse_state` at :05, the ledger writers at :15, the alert searches at :25, and the digest at minute 15 of the roll-call hour). **Every 15 minutes** runs the chain with `pulse_state` on `*/15`, the writers on `4-59/15`, `pulse_rollup` on `3-59/15`, the alert searches on `8-59/15`, and the digest at :07. **Every 6 hours** runs the chain four times a day: 45 searches a day. **Once a day** disables all seven and runs one search, `pulse_roll_call`, once a day at the time and in the time zone you choose.\n* **Maintenance windows.** `pulse_state` checks every maintenance window in one lookup. When windows overlap, a Cribl source window wins over a group window, which wins over a fleet window.\n* **What scans the dataset.** Only `pulse_state` and `pulse_rollup` scan the heartbeat dataset. The ledger writers, the alert searches and the digest read earlier results in `$vt_results`.\n* **Compute now.** The app does not recompute the state on its own. When the snapshot is missing or too old, the Overview shows a *Snapshot not used* warning. Use **Compute now** there to run the state computation once.\n\n## Changing the load\n\nChanging the refresh period is make-before-break: the new schedules are turned on before the old ones are turned off. Switching to Once a day pauses open incidents: no resolved notification is sent while on Once a day, and PagerDuty incidents stay open until you switch back or resolve them there. Resuming alerting (Once a day to any other period) alerts once for each sender that is missing now and was seen in the last 24 hours.\n",K=`# Choosing sender keys

The Sender keys step of Setup, and the Sender names page, show one row per Cribl source with the senders each key gives. This page explains how to read those rows and how to choose a key for each source.

## Listen mode

Listen mode is the 5-minute window in which the Pulse Stream pack measures every sender key on each source, on the events it really receives. Listen changes the Stream side of each chosen worker group only: it installs or upgrades the Pulse pack, creates the Lake dataset and the Pulse destination if they are missing, adds the Pulse route, sets the pack variables \`PULSE_PROBE_UNTIL\` and \`PULSE_PROBE_RULES\`, then commits and deploys the group. It installs no saved search, alert or roll call, so senders with bad names cannot raise alerts or break the daily count while you choose.

While the window is open, workers send extra \`pulse.keyprobe\` rows to the Pulse dataset. The window lasts 5 minutes. You can **extend** it by 10 minutes at a time, up to 60 minutes. Each extension changes a pack variable and commits and deploys the group again, so Pulse asks you to confirm it. Or you can let it **auto-stop**: the pack stops measuring by itself when the window ends, with no second deploy. You can close the tab. Pulse reads the results and suggests a key for each source. The Deploy step then writes the keys you chose to \`PULSE_KEYS\` and sets \`PULSE_PROBE_UNTIL\` back to \`0\`.

If a source was heard for fewer than 10 minutes, its own table shows a warning: *Heard for K minute(s) only. Senders that speak every few minutes look like they change in a short window.* with **Listen 10 min more…**, which takes you back to the Listen step and asks you to confirm. The warning is per source, and the other sources are not affected.

## What each table shows

Each source has a verdict line above its table:

* **Recommended:** *Recommended: \`<key>\`. It names N % of events with M names, and the same names come back every minute.* The last clause appears only when the names do not change.
* **None recommended:** the first rule that the best key fails, with its numbers, then *Write a rule for this source…*. The four reasons no key is recommended are: under 95 % of events named; names that change; a port carried in the name; and one name for every event.

Each key is one row in the table, with these columns:

* **Names it found**: the top names for the key, for example \`pan-fw-01\`, and *+ N more* when there are more names than the ones shown. Pulse reads the names on the first read and each time you choose **Refresh**. The automatic update every minute keeps the names from the last read.
* **Events named**: a bar and the percentage of events the key names. The bar turns warning-coloured under 95 %.
* **Each minute**: with one name, *heard in K of M min*. With several, *≈ P of S names*: the typical number of names per minute against the total.
* **Notes**: *used today*, *Recommended*, *IP address*, *carries a port*, *names change*.

Keys that found no name in the source are not in the table. They appear on one line: *N other keys found no name in this source: the first 6, and M more*. That line expands in place and is not selectable. The key used today stays in the table even when it names nothing, so you can see that it names nothing.

The summary line reads *N senders across M sources after your choice (today's keys: B)*.

## Sample events

Under each table, **Sample events for \`<key>\`** shows up to 3 events the key names and up to 3 it does not. The two columns are headed *Named · N of M in this sample* and *No name · …*, and the part of each event the key reads is highlighted. The panel is open by default on a source with no recommendation. It takes its sample when you open it; **Capture again** takes a new one. Pulse never takes a sample on its timer.

An event with no name gets a reason when Pulse can tell why:

* *No syslog header: the event starts with \`<first 20 characters>\`*, when the event has no \`<PRI>\` and no \`Mmm dd hh:mm:ss\` header.
* *No field \`X\`*, for a key that reads field \`X\`.
* *No \`X=\` in the event*, for a key that reads \`X=value\` text.
* *Not JSON*, or *No \`X\` in the JSON*, for a key that reads JSON.
* *\`<value>\` is on the weak-name list*, when the name is one Pulse ignores.

When Pulse cannot tell why, it shows no reason. It does not guess.

## Senders, churn and the flags

How Pulse counts the keys: it counts the distinct names each key gives over the listen window, and it measures these internal values for each key:

* **senders**: how many distinct names the key gave in the window.
* **churn**: senders divided by perSlot (\`senders / perSlot\`), where perSlot is the average number of distinct names in each 60-second slot. A steady key names the same senders every minute, so its churn stays near 1. A key whose value keeps changing gives new names all the time, so its churn grows. The key is flagged **changing** when churn is 3 or more and the source was heard in at least 3 slots. Senders that send only every few minutes also raise churn in a short window, so while a source has fewer than 10 slots its table shows *Heard for K minute(s) only* (see above).
* **matched**: the share of the source's events the key names, from 0 to 1. A key that matches few events cannot name most senders.
* **ip** flag: at least half of the names are IP addresses.
* **port** flag: the names carry a port, such as \`10.1.2.3:514\`. Every new connection then counts as a new sender, and a source with a few hundred devices can show about 25,000 senders. Senders also seem to go missing whenever their port changes. A key with this flag is never recommended.
* **one-name** flag: every event gets the same name, over more than 1,000 events. It usually means the key names the whole source, not each sender.

Pulse preselects a key that names at least 95 % of the events, is not changing, has no port and, unless it is today's key, is not one-name. Among those it prefers keys without the ip flag. If no key qualifies, nothing is preselected and Pulse suggests writing a rule in the Key Advisor. You always confirm, and only the Deploy step applies a key.

## Why a pack source can hide host

Many sources live in a pack of your own, the source's pack, not the Pulse pack. Events from such a source reach Pulse only after that pack's route pipeline has run and sent them on with *Send to Worker Group Routes*. That pipeline often parses or reshapes the event: it can drop or rename the \`host\` field, or rewrite \`_raw\` so the syslog header with the device name is gone. The capture you took on the source shows \`host\`, but the event Pulse receives no longer has it. Then the \`host\` key matches nothing, and the \`auto\` rule falls back to the sender **ip**.

That fallback is not a safe choice. On syslog sources the ip value can carry the connection's port, which gives one fake sender per connection: tens of thousands of senders instead of a few hundred, and senders that vanish when their port changes. That is why listen mode measures every key after the source pack, and why the table shows the port flag. Pick a key that the pack still sends on, or write a rule in the Key Advisor. Pulse does not change your source pack.

## Why captures are taken after the pack

Pulse takes its captures after the source pack has run, because that is the data your searches and alerts will see. A capture taken before the pack shows the raw event, which can have a \`host\` field that the pack removes later. The Source drawer shows both: the after-pack capture for the preview, and the before-pack capture to explain a mismatch. Cribl has no capture point at the Pulse route itself, so the after-pack capture is taken at *Before post-processing pipeline*: if a group route after Pulse runs a pipeline that changes the event, the preview shows that change too. When the capture finds nothing, the drawer shows the samples Measure keys stored instead.

## Measure keys for existing installs

If Pulse was installed before listen mode existed, its sender keys have not been measured. Open **Sender names** and choose **Measure keys (5 min)**. Pulse asks you to confirm the groups to measure. It then sets the two probe pack variables, \`PULSE_PROBE_UNTIL\` and \`PULSE_PROBE_RULES\`, on those groups and commits and deploys them, which opens the same 5-minute window, and opens the Sender keys table with the results. For those 5 minutes workers send extra rows, and keep up to 5 raw events per minute from each pack source in the Pulse dataset. Nothing else changes: your route and your current sender keys stay as they are. To change a source's key afterwards, use the Key Advisor on the Sender names page.

## Writing a rule in Setup (step 3)

When no key is recommended for a source, or none of the keys fits, use **Write a rule for this source…** on that source's row in step 3 (Sender keys). It opens the drawer for that source, which holds the same Key Advisor as the Sender names page: the capture, the probe samples, the chips, *Which rule finds …?*, the rule box and the names preview.

* **Use this rule** picks the rule for the source. The pick is only recorded in the table at first: the table shows it as the pick, with *Not measured yet* until the probe has measured it. The pick is applied at **Deploy in step 5**, the same as a key you choose from the table. Nothing is written to the group until you Deploy.
* While the listen window is open, the probe measures the rule from the next minute on, so the rule's names appear in the table as the minutes pass. If the window has already ended, the drawer says *Listen again to measure this rule.*
* A rule that has not been measured yet shows *Not measured yet* in the names column, with no bar and no per-minute figure. **Listen 10 min more** measures it too, because the extension carries the rules you wrote.
* **Open in Sender names** opens the full Key Advisor for that source on the Sender names page, with the same source selected.

## Key totals and pack 1.6.0

The summary of the sender keys counts events through the Pulse pack's \`pulse.keytotal\` events. Pack 1.6.0 emits one \`pulse.keytotal\` count for every event the probe sees, so the totals in step 2 and step 3 do not depend on how often the worker heartbeat runs. Earlier packs counted heartbeat samples, so a group whose heartbeat is every 60 min sees fewer events than it heard.

Groups still on pack 1.5.0 show an approximate-counts note: *Counts on \`<group>\` are approximate: its heartbeat is every N min, so Pulse sees fewer events than it heard.* The note appears when the heartbeat period is above 60 s. Listening again installs pack 1.6.0 on that group, which counts every event, and the note goes away after the next listen.
`,q=`# Sender names

Sender names shows how Pulse names each sender in every Cribl source it watches, even when the host field is missing or useless. It is the page under **Sender names** in the app; the route is \`/sender-names\`.

![Sender names: how the pack names the sender](images/03-sender-names.svg)

## The rule chain

For each event on a Cribl source, Pulse first checks whether a key rule is set for that source in \`PULSE_KEYS\`. If one is, Pulse uses that rule chain, for example \`kv:devname | ip\` or \`csv:2\` (PAN-OS serial). If none is set, Pulse runs the automatic chain and the first usable value wins:

1. **host**: the host field, unless it is a placeholder.
2. **Common host fields**: hostname, host.name, Computer, device_name and similar.
3. **Syslog header**: the hostname in an RFC 3164 or RFC 5424 header.
4. **kv:devname**: \`devname=\` in the raw event (Fortinet).
5. **kv:dvchost**: \`dvchost=\` in the raw event (CEF).
6. **Sender IP**: the port is stripped, and IPv6 is handled. Shown as *the sender IP*.
7. **Cribl source**: nothing found, so the whole Cribl source is one entity.

Rules every step follows:

- Placeholder values are skipped: \`localhost\`, \`127.0.0.1\`, \`::1\`, \`unknown\`, \`-\`, \`none\`, \`null\` and similar values listed in \`PULSE_WEAK_HOSTS\`.
- The rule that matched is kept in \`asset_src\`, so the page can show how each sender was found.
- An optional case rule (\`PULSE_ASSET_CASE\`) can keep, lower or shorten names: \`WEB01.corp.local\` becomes \`web01\` with \`short\`.

## Key rule syntax

A key rule tells Pulse where to read the sender name in each event. Set it in the **Key rule** field of the Key Advisor. Chain several rules with \`" | "\`, for example \`json:deviceName | ip\`: Pulse uses the first one that returns a usable value.

| Rule | What it does |
|---|---|
| \`host\` | Uses the host field of the event. |
| \`field:hostname\` | Uses the parsed field \`hostname\`. |
| \`field:host.name\` | Uses the parsed field \`host.name\`. |
| \`json:deviceName\` | Reads \`deviceName\` from the raw event, when the event is a JSON object. |
| \`json:observer.hostname\` | Reads the nested path \`observer.hostname\` from the raw event, when it is a JSON object. |
| \`kv:devname\` | Reads \`devname=\` from the raw event (Fortinet). |
| \`csv:2\` | Uses the second comma-separated value of the raw event (PAN-OS serial). |
| \`syslog\` | Uses the hostname in the syslog header (RFC 3164 or RFC 5424). |
| \`ip\` | Uses the sender IP, with the port stripped. |
| \`regex:dvc=(\\S+)\` | Uses the first capture group of the pattern on the raw event. |
| \`none\` | Uses no sender name: the whole Cribl source is one sender. |
| \`json:deviceName \\| ip\` | Reads \`deviceName\` from the raw JSON. When it is missing, uses the sender IP. |

\`json:\` reads the raw event when it is a JSON object. When Cribl has already parsed the JSON into fields, use \`field:\` with the same path.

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
| **Capture failed** | The capture did not run, for example because a worker has \`remote_capture\` disabled. |

*N names would change* under a result counts the senders that a new key would rename. Click a result to open the Key Advisor on that source. On a first run, follow [Check the sender names](first-run.md#check-the-sender-names).

## The Key Advisor (Choose key)

Use the **Choose key** button on a Cribl source (**Change** when it is already identified) to open the Key Advisor. It works on a live capture:

1. Opening the drawer captures the Cribl source live: 10 seconds, up to 100 events, never stored.
2. It ranks every candidate key on those events. Or select a name in an event and choose **Which rule finds it?** to list the rules that return it.
3. Pick one and choose **Apply plan**. Pulse sets \`PULSE_KEYS\` on the worker group, then commits and deploys. New heartbeats use the key within a minute of the deploy.

If the capture returns no events or fails (for example, a worker has \`remote_capture\` disabled), the advisor reads raw samples from the dataset instead. Only groups still on pack 1.3.0 write those. **Capture 25 s** tries again with a longer capture. If the saved keys do not load, the **Key rule** column shows *Keys did not load* and the button is disabled until they do.

Every heartbeat records the rule that matched in \`asset_src\`. The **Found by** column shows it, and the **Key rule** column shows the rule saved in \`PULSE_KEYS\`.

## After you change a key

When you change the key of a Cribl source, its senders get new names. The source then shows a notice:

- **Waiting**: the count has not yet had time to see the new names. It shows when the count updates.
- **Late**: the count should have updated by now, but has not. Check the source, or use **Count now**.
- **Counted**: the senders have been counted under the new key.

**Count now** counts the senders of the changed key on demand. It is read-only: it shows a summary sentence and changes nothing in the app or in Search.

**Retire old names** retires the old sender names of the changed key. They leave at once, on every refresh period: a retired name is not counted, not listed and never alerted. Pulse asks you to confirm first, because this rewrites the Search lookup \`pulse_overrides.csv\`, and each retired name gets a note that says why. Clearing a tick in the list only leaves that name out of the retire. If an old name sends again, for example when you revert the key, it comes back as new on its own: there is nothing to undo. See [Retire a sender](retire-a-sender.md).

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

For example, \`192.0.2.10\` can show as \`fw-paris-01\`. Alerts then read \`fw-paris-01 (192.0.2.10)\`. Add display names in **Sender names → Display names**, or in the drawer.

Display names are stored in the app's KV store. Each save, and each deploy, republishes two Search lookups: \`pulse_assets.csv\` (its \`display_name\` column, read by \`pulse_state\`) and \`pulse_names.csv\` (read only by \`pulse_alert_missing\`, for the alert label). Paste \`received,name\` lines to add many at once; a header row is ignored. A name you remove from the app is removed from both lookups the next time they are published.
`,J="# The Stream pack\n\nThe `cribl-pulse` Stream pack is the part of Pulse that runs in your worker groups. For every event it sees, it produces at most one heartbeat metric, `pulse.heartbeat`, per Cribl source (`input`) and sender each 60 seconds. The pack is installed by Pulse and is version **1.4.0**.\n\n![What the cribl-pulse Stream pack does to each event](images/02-stream-pack.svg)\n\n## What it emits\n\nEach heartbeat is a metric with these fields:\n\n* `_metric` is `pulse.heartbeat` and `_value` is the number of events in the minute.\n* `bytes` and `event_lag_s` describe the volume and the delay.\n* Dimensions: `worker_group`, `input`, `asset`, `asset_src` (the rule that named the sender), and `worker`.\n\nYour original events are not changed or removed. The pack works on a copy, and the metric is sent to the Lake.\n\n## The three functions\n\nThe heartbeat pipeline, `pulse_heartbeat`, has three functions after the comment:\n\n1. **Code** works out the sender name. It applies the key spec set for the Cribl source in `PULSE_KEYS`, or `auto` when none is set, and writes the rule to `asset_src`.\n2. **Suppress** keeps one event per Cribl source and sender every 60 seconds. The rest are counted, not sent.\n3. **Eval** builds the metric-shaped heartbeat from the event that was kept, using the count from Suppress.\n\nThe route that feeds the pipeline sits at the top of the table with *final* turned off, so your existing routes still receive every event. Its filter matches the Cribl sources you watch. When you watch them all, it skips the Cribl internal inputs.\n\n## Variables\n\nSet these on the pack, or let the Pulse app set them at deploy time.\n\n| Variable | Default | What it does |\n|---|---|---|\n| `PULSE_WORKER_GROUP` | `default` | Stamped as `worker_group` on every heartbeat |\n| `PULSE_KEYS` | `{}` | Maps a Cribl source to a key spec, such as `syslog`, `csv:2`, `kv:devname` or `kv:devname \\| ip`. Cribl sources not listed use `auto` |\n| `PULSE_WEAK_HOSTS` | localhost, `unknown`, `-` and similar | Host values that identify nothing; the resolver skips them |\n| `PULSE_ASSET_CASE` | `keep` | `keep` as received, `lower`, or `short` (lowercase, domain removed) |\n| `PULSE_SOURCE_LABEL` | `(source)` | Name used when no rule identifies a sender; the Cribl source is then one entity |\n\nKey specs include `host`, `field:<path>`, `json:<path>`, `syslog`, `csv:<n>`, `kv:<key>`, `ip`, `source`, `regex:<pattern>` and `none`. With `auto`, the pack tries the host field, common host fields, the syslog header, `kv:devname`, `kv:dvchost`, the source IP, and finally the source-level entity.\n\n## Samples and live capture\n\nVersion 1.4.0 does not attach raw samples to the heartbeat. The Key Advisor in the Pulse app uses a **live capture** from the Cribl group instead: a short, on-demand sample of raw events that you start from the app.\n\n### Groups still on 1.3.0\n\nIf a worker group has not been upgraded, its pack is still 1.3.0. That version adds a second suppress, controlled by the `PULSE_SAMPLE` setting, which marks the first 3 heartbeats of each Cribl source's 15-minute window and adds `raw_sample`, `fields_json` and `src_ip` to those events only. The other heartbeats are the same as in 1.4.0. Upgrade the group to stop the extra fields.\n",oe=`# Thresholds

Pulse does not ask you for a host list or a fixed timeout. It learns how often each sender normally sends, and sets a tolerance from that. This page explains the rule, how to preview a change on the **Thresholds** page (*Settings → Thresholds*), and how to override one sender.

## Learned cadence and tolerance

For each sender, Pulse learns its **learned gap**: the normal time between its events. A sender is *late* when it has been silent for 60% of its tolerance, and *missing* when it has been silent for longer than its tolerance.

The tolerance comes from one formula:

\`\`\`
tolerance = clamp(K × learned gap, minimum, maximum)
\`\`\`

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
`,se=`# Upgrading Pulse

**The popup.** When a newer Pulse is listed in the Cribl Marketplace, a small popup appears in the bottom-right corner with **Open Apps to update** and **What's new**. Pulse checks the Marketplace listing about 5 seconds after it loads and then every 6 hours. Click **Later** to hide it for this visit. Until Pulse is listed in the Marketplace, the popup stays silent.

**Who upgrades.** An Organization administrator upgrades Pulse in Cribl: **Apps → Installed → ⋯ → Upgrade**. Pulse does not upgrade itself.

**Nothing in Cribl changes until you deploy.** An upgrade replaces the app code only. Saved searches, notifications, lookups and Stream packs keep their current state. The version line in Setup shows the installed Pulse version. When the release changes something in Cribl, an upgrade banner appears on Overview and Setup and says what will change. Click **Review changes** to see those changes, then deploy from Setup.

## Review changes

**Review changes** opens the *What this deploy changes* drawer. It has up to four sections, and empty sections are hidden:

* **Your setting changes:** settings you changed that differ from what is deployed now (for example, a load or a route).
* **From the upgrade** (titled with the two versions, for example *From the upgrade 0.2.24 → 0.2.25*): the release summary, and the saved searches, notifications, lookups and Stream pack changes that come with the new version.
* **Edited in Cribl:** objects that were changed in Cribl Search since Pulse deployed them. For each one, choose **Overwrite (backup kept)**, the default, or **Keep mine**. **Keep mine** leaves that object as it is and marks its row *kept, not upgraded*. The choice lasts for this visit only.
* **Edited on worker groups:** if you edited the Pulse pack on a Stream worker group, Pulse keeps that edited pack and does not upgrade it. The group row shows \`edited on the group\` and \`pack kept (edited)\`. To replace your edits with the shipped pack, open the group's ⋯ menu and choose **Replace edits and upgrade the pack…**. The confirmation lists the edits that will be lost. Before the pack is replaced, Pulse saves the group's current pack export as a backup.

The deploy confirmation repeats these changes in its *What changes* column before anything is written.

## Backups

Before Pulse overwrites anything in Cribl Search, it saves what it is about to change. Backups are kept in **5 rotating slots**. When all 5 slots are full, the oldest one is overwritten. Pulse never deletes a backup.

To see the slots, open Setup, choose ⋯ on the **Cribl Search alerts** card, and choose **Backups…**. Each row shows when it was saved, the Pulse version, the load and what it holds. **Restore…** writes the slot back after a confirmation that names the saved searches, notifications and lookups it will overwrite. Restoring affects Search only. It does not touch Stream.

Stream keeps its own commit history, so each Stream group's previous commit is still available in Stream. The confirmation shows the commit before the deploy.

## Safe load switches

Changing the refresh period (for example, Every 15 minutes to Once a day) is make-before-break:

* Pulse writes the new load's searches first, then turns off the old load's searches. If a step fails in between, both loads stay on, and Setup says so with a **Retry** button. Pulse never leaves you with no schedule running.
* **Prime the rollup** is a separate, announced step when the rollup has no buckets yet. It runs after the new schedules are on and reads the last hour of raw heartbeats (one-off). **Skip** is allowed: the rollup then fills itself over the lookback, and alerts start once its history is 24 h old; until then, history reads that need an older window may use raw data. A failed or skipped prime does not fail the switch.
* **Resuming alerting** (Once a day to Every 15 minutes, Every hour, or Every 5 minutes): senders missing now and seen in the last 24 hours are alerted once. Incidents that were still open before Once a day resolve or expire.
* **Pausing alerting** (switching to Once a day): open incidents are paused. No resolved notification is sent while on Once a day, and PagerDuty incidents stay open until you switch back or resolve them there. The confirmation shows how many incidents are open.
`,ce=new URL(`02-stream-pack-CUI-77-u.svg`,import.meta.url).href,le=new URL(`03-sender-names-DwMpm02V.svg`,import.meta.url).href,ue=new URL(`05-search-chain-djVhTQH-.svg`,import.meta.url).href,de=new URL(`06-incident-lifecycle-BrUym92b.svg`,import.meta.url).href,fe=new URL(`08-deploy-writes-DbdN-ACL.svg`,import.meta.url).href,pe=new URL(`data-cycle-DLte81T3.svg`,import.meta.url).href,me=new URL(`screen-asset-BPLwLIfk.png`,import.meta.url).href,he=new URL(`screen-overview-BymPOar9.png`,import.meta.url).href,ge=new URL(`screen-setup-C8_CLd0r.png`,import.meta.url).href,_e=Object.assign({"../../docs/README.md":C,"../../docs/alert-payload.md":w,"../../docs/architecture.md":T,"../../docs/ask-pulse.md":E,"../../docs/channels.md":D,"../../docs/common-problems.md":O,"../../docs/data-storage.md":k,"../../docs/deploy.md":A,"../../docs/diagnostics.md":j,"../../docs/first-run.md":M,"../../docs/glossary.md":N,"../../docs/health-and-runs.md":P,"../../docs/health-check.md":F,"../../docs/incidents.md":I,"../../docs/install.md":L,"../../docs/pack-variables.md":R,"../../docs/permissions.md":z,"../../docs/policies.md":B,"../../docs/remove-pulse.md":V,"../../docs/retire-a-sender.md":ae,"../../docs/routing.md":H,"../../docs/saved-searches.md":U,"../../docs/screens.md":W,"../../docs/search-chain.md":G,"../../docs/sender-keys.md":K,"../../docs/sender-names.md":q,"../../docs/stream-pack.md":J,"../../docs/thresholds.md":oe,"../../docs/upgrading.md":se}),Y=Object.assign({"../../docs/images/02-stream-pack.svg":ce,"../../docs/images/03-sender-names.svg":le,"../../docs/images/05-search-chain.svg":ue,"../../docs/images/06-incident-lifecycle.svg":de,"../../docs/images/08-deploy-writes.svg":fe,"../../docs/images/data-cycle.svg":pe,"../../docs/images/screen-asset.png":me,"../../docs/images/screen-overview.png":he,"../../docs/images/screen-setup.png":ge}),X=(e,t)=>Object.fromEntries(Object.entries(t).map(([t,n])=>[t.slice(t.indexOf(e)+e.length),n])),ve=X(`/docs/`,_e),ye=X(`/docs/images/`,Y),Z=f(),Q=e=>e===`index`?`/docs`:`/docs/${e}`,be=h.map(e=>({key:e.key,name:e.title,subItems:e.pages.map(e=>({key:e.slug,name:e.title,href:Q(e.slug)}))})),$=e=>`${h.find(t=>t.pages.some(t=>t.slug===e))?.key??``}::${e}`;function xe(){let{slug:e}=u(),t=g(e??`index`);return!t||e===`index`?(0,Z.jsx)(d,{to:`/docs`,replace:!0}):(0,Z.jsx)(Ce,{page:t})}function Se({text:e}){let[t,n]=(0,p.useState)(!1);return(0,p.useEffect)(()=>{if(!t)return;let e=setTimeout(()=>n(!1),1500);return()=>clearTimeout(e)},[t]),(0,Z.jsx)(ee,{icon:t?l:m,"aria-label":t?`Copied`:`Copy code`,variant:`tertiary`,size:`sm`,onClick:()=>{navigator.clipboard?.writeText(e).then(()=>n(!0),()=>void 0)}})}function Ce({page:e}){let t=s(),{pathname:n,hash:c}=o(),l=(0,p.useRef)(null),u=(0,p.useMemo)(()=>S(ve[e.file]??`# ${e.title}\n\nThis page is missing.`,{images:ye}),[e]),[d,f]=(0,p.useState)([]);return(0,p.useLayoutEffect)(()=>{let e=l.current;if(!e)return;let t=[];e.querySelectorAll(`.pulse-code`).forEach(e=>{let n=e.querySelector(`code`)?.textContent??``;if(!e.querySelector(`.pulse-code-gutter`)){let t=document.createElement(`div`);t.className=`pulse-code-gutter`,t.setAttribute(`aria-hidden`,`true`),t.textContent=n.split(`
`).map((e,t)=>String(t+1)).join(`
`),e.prepend(t)}let r=e.querySelector(`.pulse-code-copy`);r||(r=document.createElement(`div`),r.className=`pulse-code-copy ${i}`,e.append(r)),t.push({host:r,text:n})}),f(t)},[u.html]),(0,p.useEffect)(()=>{let e=c?decodeURIComponent(c.slice(1)):``,t=e?document.getElementById(e):null;t?t.scrollIntoView({block:`start`}):(l.current?.closest(`.main`)?.scrollTo?.(0,0),window.scrollTo(0,0))},[e.slug,c]),(0,Z.jsxs)(`div`,{className:`docs`,children:[(0,Z.jsx)(`div`,{className:`docs-nav`,children:(0,Z.jsx)(a,{tabPlacement:`vertical`,"aria-label":`Documentation pages`,items:be,activeKey:$(e.slug),wrap:!1})}),(0,Z.jsxs)(`div`,{className:`docs-reading`,ref:l,onClick:e=>{if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;let r=e.target.closest?.(`a`),i=r?.getAttribute(`href`);r&&i&&(/^[a-z][a-z0-9+.-]*:/i.test(i)||i.startsWith(`//`)?(e.preventDefault(),window.open(r.href,`_blank`,`noopener,noreferrer`)):(e.preventDefault(),t(i.startsWith(`#`)?`${n}${i}`:i)))},children:[(0,Z.jsx)(r,{as:`article`,children:(0,Z.jsx)(`div`,{dangerouslySetInnerHTML:{__html:u.html}},e.file)}),d.map((t,n)=>(0,re.createPortal)((0,Z.jsx)(Se,{text:t.text}),t.host,`copy-${e.slug}-${n}`))]}),(0,Z.jsx)(`aside`,{className:`docs-toc`,children:(0,Z.jsx)(te,{contentRef:l,startingLevel:2,endingLevel:3},e.slug)})]})}export{xe as Docs,Q as docPath,$ as navKey};