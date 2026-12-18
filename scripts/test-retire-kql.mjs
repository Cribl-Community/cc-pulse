// Spec 087 F1: RETIRE_KQL / SEEN_RETIRE_KQL exact text and placement.
// Run: node scripts/test-retire-kql.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-retire-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/kql.ts'), '--bundle', '--format=esm', '--platform=neutral', '--main-fields=module,main', `--outfile=${join(tmp, 'k.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const K = await import(join(tmp, 'k.mjs'));

let fails = 0;
const t = (name, ok) => { if (ok) console.log('✔ ' + name); else { fails++; console.log('✘ ' + name); } };
const count = (s, sub) => s.split(sub).length - 1;

const R = [
  '| extend retired = ov_on and action == "retire" and last_seen <= todouble(ack_seen) + 1',
  '| where retired == false',
  '| project-away retired',
].join('\n');
const S = [
  '| lookup pulse_overrides.csv on input, asset',
  '| extend retired = isnotnull(action) and action == "retire" and last_seen <= todouble(ack_seen) + 1',
  '| where retired == false',
  '| project worker_group, input, asset, first_seen, last_seen',
].join('\n');
t('RETIRE_KQL exact', K.RETIRE_KQL === R);
t('SEEN_RETIRE_KQL exact', K.SEEN_RETIRE_KQL === S);

const learning = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
const all = K.savedSearches({ dataset: 'pulse_metrics', learning, rollup: 'off' });
const get = (id) => all.find((x) => x.id === id)?.query ?? '';
const state = get('pulse_state');
t('pulse_state holds RETIRE_KQL once', count(state, R) === 1);
const lines = state.split('\n');
const i = lines.findIndex((l) => l.startsWith('| extend ov_on = '));
t('RETIRE_KQL right after ov_on line', i >= 0 && lines.slice(i + 1, i + 4).join('\n') === R);
const rcq = K.rollCallQuery({ dataset: 'pulse_metrics', learning, rollup: 'off' });
t('roll call search holds RETIRE_KQL', count(rcq, R) === 1);
const seen = get('pulse_seen');
const summ = '| summarize first_seen = min(first_seen), last_seen = max(last_seen) by worker_group, input, asset\n';
t('pulse_seen holds SEEN_RETIRE_KQL once', count(seen, S) === 1);
t('SEEN block after summarize, before export', seen.includes(summ + S + '\n') && seen.indexOf(S) < seen.indexOf('| export to lake'));
process.exit(fails ? 1 : 0);
