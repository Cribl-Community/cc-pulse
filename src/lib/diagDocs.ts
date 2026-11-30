// Spec 061 D3/D5: the two fixed Markdown files of the diagnostics bundle — README.md (what it is, the file map, the
// privacy options used) and AI-TRIAGE.md (the playbook for an AI or a person). Pure text builders.

/** Every file of the bundle with one line on what it holds (README's and AI-TRIAGE's file map). `stream/<group>.json`
 *  stands for one file per watched group. */
export const FILE_MAP: [string, string][] = [
  ['README.md', 'this bundle: when it was made, the file map, the privacy options used'],
  ['AI-TRIAGE.md', 'the triage playbook (for an AI or a person)'],
  ['summary.md', 'versions and load, the health table, outdated objects, failed or late jobs, the last 10 Pulse notifications, the snapshot counts'],
  ['env.json', 'Pulse version and app id, generatedAt, host origin, CRIBL_BASE_PATH, the Cribl version (/system/info), user agent, theme, live or demo, request count'],
  ['health.json', 'the health check: `checks` (healthChecks() output) and the `input` it was built from'],
  ['search/saved.json', 'every pulse_* saved search, full body (query, schedule, enabled)'],
  ['search/notifications.json', 'every pulse_* Search notification, full body (conf.message template, savedQueryId, targets)'],
  ['search/targets.json', 'the notification targets: id and type only (no URL, token or routing key)'],
  ['search/lookups.json', 'the three Pulse lookups: header, row count, the first 20 rows'],
  ['search/jobs.json', 'pulse_* scheduled jobs of the last 24 h: id, correlationId, status, created / started / completed, CPU s, error (no results)'],
  ['search/drift.json', 'every Pulse search object compared with what this version writes (derived route searches included): status and the differing fields'],
  ['search/notifications-log.json', 'notifications.log for the last 24 h, Pulse channels only: time, channel (= notification id), rendered message'],
  ['search/state.json', 'the latest pulse_state run: counts by state and by source, up to 500 rows'],
  ['stream/<group>.json', 'per watched group: the Pulse deployment record, the pack version, route pulse_observer (position, final, disabled), output pulse_lake, the inputs (id, type, disabled)'],
  ['kv/index.json', 'every app KV key with its size in bytes (names only; secrets/* and backup slots are never read)'],
  ['kv/settings.json', 'settings/app (and settings/ai: provider and model, never a key)'],
  ['kv/deployments.json', 'deployments/search (the Search deployment record) and deployments/<group>'],
  ['kv/inventory.json', 'inventory (owners, teams, criticality), clusters and policies/classify'],
  ['kv/overrides.json', 'overrides (mutes, thresholds, acks)'],
  ['kv/windows.json', 'maintenance windows'],
  ['kv/keys.json', 'keys/<group>: the sender key spec per input'],
  ['kv/backups-index.json', 'backups/index (the slots themselves are not included)'],
  ['kv/runs.json', 'runs/last and runs/prev: the last two deploy runs, every step with its status, start, duration, result and, for a failed step, the error (method, path, HTTP status, first 2 KB of the body)'],
  ['client/errors.json', 'the last 50 client errors: error boundary, window.onerror, unhandled rejections, failed api() calls (method, path, status, message)'],
];

export type Privacy = { hideEmails: boolean; hideNames: boolean };

const fileTable = () => ['| File | What |', '|---|---|', ...FILE_MAP.map(([f, w]) => `| \`${f}\` | ${w} |`)].join('\n');

export function readmeMd(o: { generatedAt: string; appVersion: string; appId: string; org: string; privacy: Privacy; requests: number;
  excluded: string[]; failed: { file: string; why: string }[] }): string {
  return `# Pulse diagnostics bundle

Made ${o.generatedAt} by Pulse ${o.appVersion} (${o.appId}) on ${o.org}, with ${o.requests} read requests.
It is read-only: Pulse made GET requests (plus the app KV key list), started no search job and wrote nothing.

Send this zip to whoever supports you. To triage it yourself or with an AI, unzip it and start with \`AI-TRIAGE.md\`;
\`summary.md\` is the one-page view.

## Privacy options used

- Hide email addresses: **${o.privacy.hideEmails ? 'on' : 'off'}**${o.privacy.hideEmails ? ' (every local@domain is written l…@domain)' : ''}
- Hide sender and host names: **${o.privacy.hideNames ? 'on' : 'off'}**${o.privacy.hideNames
    ? ' (every sender and host name Pulse knows — from the snapshot, the inventory, the lookups and the overrides — is written h:<8 hex>, the same hash in every file; group, input and dataset ids stay)' : ''}
- Never included, whatever the options: secrets/* KV values (the key is listed, its value never read), notification
  target configs (URLs, tokens, routing keys), auth headers, input or output credentials, query results other than
  pulse_state's.

## Files

${fileTable()}

A section that could not be read still has its file, holding \`{ "error": "…" }\` or \`{ "forbidden": "<path>" }\`
(a 403: the path is missing from the app's policies, or Strict mode is on).
${o.excluded.length ? `\nLeft out when the bundle was made (their files hold \`{ "excluded": … }\`): ${o.excluded.join(', ')}.\n` : ''}${o.failed.length
    ? `\nNot read:\n${o.failed.map((f) => `- \`${f.file}\`: ${f.why}`).join('\n')}\n` : ''}`;
}

/** Spec 061 D5: the playbook. Concise on purpose: an AI reads it first, then opens the files it names. */
export function aiTriageMd(o: { appVersion: string; privacy: Privacy }): string {
  return `# AI-TRIAGE — how to triage this Pulse diagnostics bundle

You are triaging a Pulse (Cribl App Platform app, bundle made by Pulse ${o.appVersion}) on Cribl Search and Stream.
Pulse watches every Cribl Stream source per sender: a pack + route \`pulse_observer\` on each watched worker group sends
heartbeats through output \`pulse_lake\` to the Lake dataset \`pulse_metrics\`; scheduled Search saved searches
(\`pulse_state\` = the snapshot, \`pulse_ledger_*\` = incident ledgers, \`pulse_alert_*\` / \`pulse_route_*\` = alerts) find
silent senders and notify through Search notifications (\`<search>_notification\`) to notification targets.
The user saw a problem; find its cause from these files only. Do not guess beyond the evidence.
${o.privacy.hideNames ? '\nSender and host names are hashed (`h:<8 hex>`), the same hash in every file: join on it.\n' : ''}${o.privacy.hideEmails ? 'Email addresses are masked (`l…@domain`).\n' : ''}
## Files

${fileTable()}

A file holding \`{ "forbidden": "<path>" }\` is a 403: say the app lacks that grant (an admin can turn Strict mode off,
or the grant is missing from \`config/policies.yml\`). \`{ "error": … }\` is a failed read: say what is unknown because of it.

## Triage order

Stop at the first step that explains the symptom, but note any other failure you pass.

**A deploy problem** (a Setup deploy that failed, a lane or the Search card that says *failed*, a Search version
warning that names a failed step): read \`kv/runs.json\` first. \`last.steps\` lists every step in order; the first one
with \`status: failed\` is the cause, and its \`err\` holds the request (\`method\`, \`path\`), the HTTP \`status\` and the
response \`body\`. Steps after it marked \`skipped\` with \`skipped: needs …\` only waited for it. \`prev\` is the run
before (often the same deploy before a Retry). \`deployments/search.partial\` / \`failedAt\` in \`kv/deployments.json\`
say the Search record was written after that failure: the objects not written keep their previous hash.

1. **Health fails** — \`summary.md\` (health table) and \`health.json\` \`checks\` with status \`fail\` or \`warn\`. Each
   check's \`detail\` and \`fix\` already name the Pulse fix. \`unknown\` means not checked: look for the reason in the detail.
2. **Version and drift** — \`env.json\` \`appVersion\` (the running Pulse) vs \`kv/deployments.json\`
   \`deployments/search.app\` (the Pulse that last deployed Search) and \`deployments/<group>.app\` / \`pack\`.
   \`search/drift.json\`: rows with status \`upgrade\`, \`edited\`, \`edited+upgrade\` or \`missing\` are outdated; their
   \`fields\` show what differs. An older deploy or drift → *Deploy Search from Setup* (no group needs ticking).
3. **Failed or late jobs** — \`search/jobs.json\`: \`status: failed\` and its \`error\`, or an enabled search of
   \`search/saved.json\` with no recent run (compare \`schedule.cronSchedule\` with the job times).
4. **Notifications that fired with empty fields** — \`search/notifications-log.json\` messages with blank template values
   (\`Pulse [P ]:\`, \`asset=\` with nothing after it, \`Alerts this run: .\`). Compare with the template in
   \`search/notifications.json\` (\`conf.message\`, \`{{resultSet[0].<col>}}\`) and the column order of the
   \`| project …\` at the end of the matching query in \`search/saved.json\`. No log entry for an alert that should
   have fired → check its targets (behaviour 2) and its job (behaviours 3 and 4).
5. **Snapshot empty or stale** — \`search/state.json\`: no rows, every sender \`learning\`, or \`last_seen\` old compared
   with \`env.json\` \`generatedAt\`. Cross-check \`health.json\` \`lake.fresh\` and \`search.state\`.
6. **Stream route, pack and destination** — \`stream/<group>.json\`: \`route.index\` must be 0, \`final\` false, not
   \`disabled\`; \`pack.version\` equal to the bundled pack (\`health.json\` \`input.bundledPackVersion\`); \`output\`
   present with \`destPath\` \`pulse_metrics\`; the inputs Pulse watches (\`deployment.inputs\`) exist and are enabled.

## Known platform behaviours to check

Each was proven on a Cribl org; Pulse works around it. A Pulse version without the workaround, an edited search, or
drift brings it back.

1. **A notification sees only the first 20 columns of a row (spec 057).** Symptom: an alert arrives with empty fields
   (\`Pulse [P ]:  Alerts this run: .\`, \`incidents?asset=\`). See it: \`search/notifications-log.json\` (the empty
   message) and \`search/saved.json\` (the template columns are not in the first 20 of the query's final \`| project\`).
   Fix: *Deploy Search from Setup* with Pulse 0.2.14 or later.
2. **A notification with 2 or more targets never fires (spec 035).** Symptom: no alert at all, not even email, while
   the alert job completes with rows. See it: \`search/notifications.json\` — a \`pulse_*\` notification whose
   \`targets\` lists more than one id; no matching channel in \`search/notifications-log.json\`. Fix: *Deploy Search
   from Setup* (Pulse writes one notification per target).
3. **Two blocking stages fail a notified job (spec 056).** Symptom: \`search/jobs.json\` alert jobs \`failed\` with
   "Signal event received in notify pipeline function, which cannot handle previews"; the same incident is sent again
   every cycle. See it: two \`sort\`s, or \`eventstats\` and \`sort\`, in the query in \`search/saved.json\`. Fix:
   *Deploy Search from Setup*.
4. **\`next()\` fails on a short stream (spec 055).** Symptom: alert jobs \`failed\` with \`TypeError: Cannot set
   properties of undefined (setting '__windowHeadFlush_…')\` when 1 to 3 incidents are open; nothing is sent. See it:
   \`search/jobs.json\` \`error\`. Fix: *Deploy Search from Setup*.
5. **\`sort\` keeps 10,000 rows, silently (spec 052).** Symptom: on a large fleet, senders vanish from
   \`search/state.json\` (only the first ~80 senders in sort order survive in the rollup), nothing alerts. See it: the
   \`pulse_rollup\` query in \`search/saved.json\` contains \`| sort\`, and \`search/state.json\` \`counts.rows\` is far
   below the senders in \`kv/inventory.json\` or the lookups. Fix: *Deploy Search from Setup*.
6. **A tabular \`let\` reads empty (spec 054).** Symptom: \`pulse_ledger_*\` write no rows, so no alert fires although
   \`search/state.json\` shows \`missing\` senders. See it: a \`let snap = …;\` in a ledger query in
   \`search/saved.json\`. Fix: *Deploy Search from Setup*.
7. **One-shot crons never run (spec 028).** Symptom: a search scheduled at a pinned date (\`M H D Mon *\`, e.g. Send
   test's \`pulse_notify_test\`) has no job in \`search/jobs.json\`. See it: \`schedule.cronSchedule\` in
   \`search/saved.json\`. Fix: none needed for Send test (Pulse uses every minute, then disables it); report anything else.
8. **Alerts paused by a warming rollup (spec 063).** Symptom: incidents frozen in the ledger — no open, no resolve, no
   alert, while a sender goes silent and comes back. See it: \`summary.md\` *Mode* row (\`pulse_state reads rollup\`,
   \`rollup_ok false\`, the warm-up end), \`health.json\` \`alerts.paused\`, and \`search/state.json\` rows with
   \`rollup_ok: false\` (both ledgers keep only \`rollup_ok\` rows). Fix: *Settings → Rollup: Off* and *Deploy Search
   from Setup* to alert from raw data now, or wait for the warm-up end. A Pulse after 0.2.16 keeps raw mode while the
   rollup warms up instead of switching to it.

Also: \`notifications.log\` must be read with \`et\`/\`lt\` (this bundle did); an empty \`search/notifications-log.json\`
with no \`error\` means no Pulse notification fired in the last 24 h.

## What to answer

Answer in this shape, short:

- **Cause:** one sentence, in Pulse words.
- **Evidence:** the file and the line or JSON path (e.g. \`search/jobs.json\` → \`[3].error\`, or the log entry time
  and channel), quoted briefly.
- **Fix:** what the user does in Pulse — *Deploy Search from Setup*, *Deploy from Setup* (a group), a setting under
  *Settings → Setup → Search*, a grant an admin adds — or **"send this bundle to the Pulse maintainer"** when the cause is in
  Pulse itself or the evidence is not enough.
- **Also seen:** other failures found on the way, one line each.
`;
}
