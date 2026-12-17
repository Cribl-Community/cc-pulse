// census window + fanout (spec 081). Run: node scripts/test-census-window.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-census-win-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/census.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'n.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const N = await import(join(tmp, 'n.mjs'));

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const q0 = N.senderCensusQuery('pulse_metrics');
const qw = N.senderCensusQuery('pulse_metrics', { startS: 1765700000, endS: 1765700300 });
t('no window is unchanged', q0 === `dataset="pulse_metrics" _metric=="pulse.heartbeat"
| extend minute = bin(_time, 60)
| summarize senders=dcount(asset), heartbeats=count(), minutes=dcount(minute),
            sender_minutes=dcount(strcat(asset, "|", tostring(minute)))
    by worker_group, input, asset_src`);
t('window adds the bounds only', qw !== q0 && qw.includes('1765700000') && qw.includes('1765700300')
  && qw.split('\n').slice(1).join('\n') === q0.split('\n').slice(1).join('\n')
  && qw.replace(' earliest=1765700000 latest=1765700300', '') === q0);

const row = (g, hb, sm) => ({ worker_group: g, input: 'i', asset_src: 'a', senders: 1, heartbeats: hb, minutes: 1, sender_minutes: sm });
t('fanout 6', JSON.stringify(N.fanout([row('wg-prod', 60, 10)])) === '{"wg-prod":6}');
t('fanout sums rows', N.fanout([row('wg-prod', 60, 10), row('wg-prod', 30, 5), row('wg-x', 4, 2)])['wg-prod'] === 6);
const z = N.fanout([row('wg-prod', 0, 0), row('wg-b', 5, 0)]);
t('fanout zero-safe', Object.values(z).every((v) => Number.isFinite(v)) && z['wg-prod'] === 0 && z['wg-b'] === 0);

process.exit(fail ? 1 : 0);
