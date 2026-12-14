// Health check search:fleet-size (spec 078 D4). Run: node scripts/test-fleet-size-check.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-fleet-'));
const bundle = (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, out));
};
const N = await bundle('src/lib/census.ts', 'n.mjs');
const H = await bundle('src/lib/health.ts', 'h.mjs');
const FX = join(root, 'scripts/fixtures/078');
const rows = (f) => JSON.parse(readFileSync(join(FX, f), 'utf8')).rows;
const steady = N.bySource(rows('census-steady.json'));
const churn = N.bySource(rows('census-churn.json'));

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };
const find = (input) => H.healthChecks({ nowMs: Date.now(), ...input }).find((c) => c.id === 'search:fleet-size');
const big = [{ worker_group: 'g', input: 'syslog:big', senders: 12000, perMinute: 12000, churn: 1, srcs: [], suspect: false }];

const ok1 = find({ load: 'hourly', census: steady });
t('steady census on a load that fits: ok', ok1?.status === 'ok');
const over = find({ load: 'daily', census: big });
t('over its ceiling: warn', over?.status === 'warn');
t('over: fix goes to Setup', over?.fix?.to === '/settings/setup');
const sus = find({ load: 'hourly', census: churn });
t('suspect source: warn', sus?.status === 'warn');
t('suspect: fix goes to Sender names', sus?.fix?.to === '/sender-names');
t('no census: no check', find({ load: 'daily' }) === undefined && find({ load: 'daily', census: [] }) === undefined);

/* R4 / D1: a census is reused for CENSUS_TTL_S (1 h) only; the row says when it was counted */
const NOW = Date.UTC(2026, 11, 11, 12, 0, 0);
const at = (h) => H.healthChecks({ nowMs: NOW, load: 'hourly', census: churn, censusAt: NOW - h * 3600_000 }).find((c) => c.id === 'search:fleet-size');
t('census counted 10 min ago: the suspect warning, with the time it was counted', at(1 / 6)?.status === 'warn' && /Counted at 2026-12-11 11:50 UTC/.test(at(1 / 6)?.detail ?? ''));
t('census exactly 1 h old: no row (stale)', at(1) === undefined);
t('census a week old: no row, no stale Open Sender names advice', at(24 * 7) === undefined);
t('stale census over the ceiling: no stale Open Setup advice either',
  H.healthChecks({ nowMs: NOW, load: 'daily', census: big, censusAt: NOW - 2 * 3600_000 }).find((c) => c.id === 'search:fleet-size') === undefined);
t('censusFresh', H.censusFresh(undefined, NOW) === true && H.censusFresh(NOW - 3599_000, NOW) === true && H.censusFresh(NOW - 3600_000, NOW) === false);

process.exit(fail ? 1 : 0);
