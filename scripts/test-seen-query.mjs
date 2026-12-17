// Spec 084 D11b: the pulse_seen search text.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'seen-q-'));
const bundle = (src, name) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, name)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, name));
};
const K = await bundle('src/lib/kql.ts', 'k.mjs');
const S = await bundle('src/lib/settings.ts', 's.mjs');

let fail = 0;
const t = (msg, ok) => { if (!ok) { fail++; console.log(`FAIL ${msg}`); } else console.log(`ok ${msg}`); };
for (const l of ['standard', 'fast', 'hourly', 'sixhourly', 'daily']) {
  const s = S.normalizeSettings({ dataset: 'pulse_metrics', rollup: 'auto', searchLoad: l });
  const q = K.seenQuery(s);
  const job = l === 'daily' ? 'pulse_roll_call' : 'pulse_state';
  t(`${l}: reads ${job} from $vt_results`, q.includes('dataset="$vt_results"') && q.includes(`jobName == "${job}"`));
  t(`${l}: no heartbeat dataset`, !/dataset="pulse_metrics(_5m|_15m|_1h)?"/.test(q));
  t(`${l}: bounded _seen read inside a union`, q.includes('union (dataset="pulse_metrics_seen" | where _time >= now() - 266400'));
  t(`${l}: forget 2592000`, q.includes('2592000'));
  t(`${l}: ends in export`, /\| export to lake pulse_metrics_seen$/.test(q));
  t(`${l}: no $left join`, !q.includes('$left'));
  t(`${l}: summarize`, /first_seen = min\(first_seen\), last_seen = max\(last_seen\) by worker_group, input, asset/.test(q));
  t(`${l}: pulse_seen in saved searches`, K.savedSearches(s).some((d) => d.id === 'pulse_seen'));
  const since = K.savedSearches(S.normalizeSettings({ ...s, periodSince: 1700000000 })).find((d) => d.id === 'pulse_seen').query;
  t(`${l}: periodSince does not cut _seen`, !/_seen"[^\n]*\n\s*\| where _time >= 1700000000/.test(since) && since === q);
}
process.exit(fail ? 1 : 0);
