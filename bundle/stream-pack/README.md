# cribl-pulse (Stream pack)
Installed by the **Pulse** Cribl App. It emits one heartbeat metric, `pulse.heartbeat`, per (worker_group, input, asset) every
`PULSE_HB_PERIOD_S` seconds: 60 (default), 900 or 3600. The Pulse app sets it from the refresh period.
- Fields: `_metric`, `_value` (events in the period), `bytes`, `event_lag_s`, `hb_period_s`.
- Dimensions: `worker_group`, `input`, `asset`, `asset_src`, `worker`.

Wire it with a Worker Group route at the top: final **off**, filter `!__inputId.startsWith('cribl:')`, pipeline `pack:cribl-pulse`.

## Naming the asset when `host` is missing or useless
`PULSE_KEYS` maps an input id (`type:id`, or just `id`) to a key spec. Sources that are not listed use `auto`.

| Spec | Takes the asset from |
|---|---|
| `host` | the `host` field (placeholders from `PULSE_WEAK_HOSTS` are skipped; values must be lowercase) |
| `field:<path>` | an event field, e.g. `field:host.name`, `field:Computer` |
| `json:<path>` | a path in `_raw` parsed as JSON |
| `syslog` | the hostname in an RFC 3164 / 5424 header |
| `csv:<n>` | column n (0-based) of `_raw`; `csv:2` is the PAN-OS serial |
| `kv:<key>` | `key=value` or `key="value"` in `_raw`, e.g. `kv:devname` (Fortinet), `kv:dvchost` (CEF) |
| `ip` | the source IP: trimmed, port stripped after an IPv4 address, inside `[…]` for IPv6, a bare IPv6 kept whole |
| `source` | the `source` field |
| `regex:<pattern>` | the first capture group (must be the last segment of a chain) |
| `none` | no sender identity: the source is one entity labelled `PULSE_SOURCE_LABEL` |

Chain fallbacks with ` | `, e.g. `kv:devname | ip`.

`auto` tries, in order:
1. `host`
2. common host fields
3. the syslog header
4. `kv:devname`
5. `kv:dvchost`
6. `ip`
7. the source-level entity

The rule that matched is written to `asset_src`.
`PULSE_ASSET_CASE` is `keep` (as received), `lower`, or `short` (lowercase with the domain removed).

## Heartbeat period
`PULSE_HB_PERIOD_S` is 60, 900 or 3600 (any other value means 60). Suppress takes a number, not an expression, for
its period, so `pulse_heartbeat` has one Suppress per period with exclusive filters. Every heartbeat carries
`hb_period_s`, so a dataset that mixes periods reads correctly. Events and bytes are counted per period and arrive
with the next heartbeat.

## Measuring sender keys (Listen mode)
While `Date.now()/1000 < PULSE_PROBE_UNTIL`, the `pulse_keyprobe` route (above `pulse_heartbeat`, final off) sends a
copy of each event of the sources in `PULSE_PROBE_INPUTS` (empty = every source) to pipeline `pulse_keyprobe`. It tries
every rule of `PULSE_PROBE_RULES` and emits `pulse.keyprobe` (dims `worker_group`, `input`, `rule`, `key_value`,
`worker`; `_value` = events), one per (input, rule, key value) per 60 s. The window turns itself off when the time is
up: `PULSE_PROBE_UNTIL` 0 (the default) costs one comparison per event.

It also counts every probed event, named or not: one `pulse.keytotal` row (dims `worker_group`, `input`, `worker`;
`_value` = events) per input per 60 s. The app divides each key's events by this count, so the share of events a key
names does not depend on the heartbeat period.

## Samples for the Key Advisor
The Key Advisor in the Pulse app uses a **live capture** from the Cribl group (a short, on-demand sample of raw events).
For a source behind a source pack, a capture sees the events before that pack, so during a probe window
`pulse_keyprobe` also sends up to 5 events per 60 s of each such source as `pulse.keysample` (`_raw` cut at 2 KB).

## Changelog
### 1.6.0
- Listen mode: `pulse.keytotal`, the count of every probed event per input per 60 s (spec 090). Before, the app took
  that count from the heartbeat, which is wrong when `PULSE_HB_PERIOD_S` is 900 or 3600.

### 1.5.0 — 2026-12-16
- Heartbeat period: `PULSE_HB_PERIOD_S` (60, 900 or 3600, default 60), three Suppress functions, `hb_period_s` on every
  heartbeat (spec 083).
- Listen mode: route and pipeline `pulse_keyprobe`, `PULSE_PROBE_UNTIL`, `PULSE_PROBE_RULES` (spec 080) and
  `PULSE_PROBE_INPUTS` (spec 082); `pulse.keyprobe` rows and `pulse.keysample` samples of pack sources.
- The `ip` rule trims first, keeps a bare IPv6 whole (it lost its last group) and strips a port after a padded IPv4.
### 1.4.0 — 2026-12-01
- The Key Advisor in the Pulse app uses **live capture** from the Cribl group instead of samples on the heartbeat.
- The heartbeat pipeline no longer attaches `raw_sample`, `fields_json`, or `src_ip` to `pulse.heartbeat` events.
### 1.3.0 — 2026-11-09
- Samples for the Key Advisor are folded into the heartbeat pipeline: the `pulse_sample` route and pipeline
  (a second `final: false` clone of every event) are gone. `pulse_heartbeat` is now the only route.
- The heartbeat count (`__n`) is captured before a second, tag-only Suppress (`PULSE_SAMPLE`, key `__inputId`,
  allow 3 per 900 s) marks the first 3 heartbeats of each input's 15-minute window; a Code function then adds
  `raw_sample`, `fields_json` and `src_ip` to those events only. Heartbeats are otherwise byte-identical to 1.2.0.
- Faster asset resolver (same results, less per-event work): a fast path for `auto` + a usable `host`, the
  weak-host list scanned in place (ships lowercase, no more per-event `toLowerCase()` of every entry), and the
  input-id fallback chain built lazily.
- Measured in spike 011 (Cribl 4.19.2, 30k eps): worker CPU added per event is about **-37%** for syslog with
  an unusable host and **-42%** for weblog with a good host, against 1.2.0 — removing the second `pulse_sample`
  clone accounts for most of the gain.
### 1.2.0 — 2026-11-08
- Asset identity: per-source key specs (`PULSE_KEYS`), placeholder hosts skipped, and the source-level entity as the last resort.
- New `asset_src` dimension, plus the variables `PULSE_ASSET_CASE` and `PULSE_SOURCE_LABEL`.
- IPv6 source addresses are no longer cut at the first colon.
- Route `pulse_sample` and pipeline `pulse_sample` send samples for the Key Advisor.
### 1.1.0 — 2026-11-06
- Aggregation was replaced by **Suppress** (key input|asset, 1 per 60 s, drop). Per-event work is now one key lookup.
- `_value` = 1 + `suppressCount`; `bytes` is an estimate.
### 1.0.0 — 2026-11-06
- First Pulse release: metric-shaped output, asset fallback variable.
