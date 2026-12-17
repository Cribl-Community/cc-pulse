// census + load ceilings (spec 078 A). Run: node scripts/test-census.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-census-'));
const bundle = (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, out));
};
const N = await bundle('src/lib/census.ts', 'n.mjs');
const C = await bundle('src/lib/cadence.ts', 'c.mjs');
const FX = join(root, 'scripts/fixtures/078');
const steady = JSON.parse(readFileSync(join(FX, 'census-steady.json'), 'utf8')).rows;
const churn = JSON.parse(readFileSync(join(FX, 'census-churn.json'), 'utf8')).rows;

let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

t('constants', N.SUSPECT_MIN === 1000 && N.CHURN_MAX === 3 && N.CENSUS_TTL_S === 3600 && N.CENSUS_ROWS_MAX === 500);
const q = N.senderCensusQuery('pulse_metrics');
t('query', q.includes('dataset="pulse_metrics"') && /by worker_group, input, asset_src/.test(q) && !/sort|eventstats/.test(q));
const bs = N.bySource(steady);
const bc = N.bySource(churn);
t('steady: none suspect', bs.length === 7 && bs.every((s) => !s.suspect));
const sus = bc.filter((s) => s.suspect);
t('churn: one suspect', sus.length === 1 && sus[0].input === 'syslog:in_syslog_dc' && Math.abs(sus[0].churn - 4) < 0.01 && sus[0].perMinute === 6200);
t('sorted desc', bc.every((s, i) => i === 0 || bc[i - 1].senders >= s.senders));
const net = bs.find((s) => s.input === 'syslog:in_syslog_net');
t('two rules summed, main first', net.senders === 96 && net.srcs[0].asset_src === 'syslog' && net.srcs[1].asset_src === 'ip');
const rec = C.recommendLoad(bc);
t('recommend totals', rec.total === 26230 && rec.totalClean === 1430 && rec.suspect.length === 1);
t('why order', rec.why.indexOf('syslog:in_syslog_dc') >= 0 && rec.why.indexOf('syslog:in_syslog_dc') < rec.why.indexOf('1,430'));
t('no asset word', !/asset/i.test(rec.why));
t('empty → RECOMMENDED_LOAD', C.recommendLoad([]).load === C.RECOMMENDED_LOAD && C.recommendLoad(undefined).load === C.RECOMMENDED_LOAD);
const sq = N.sampleNamesQuery('pulse_metrics', 'syslog:in_syslog_dc');
t('sample query', sq.includes('input == "syslog:in_syslog_dc"') && /take 20/.test(sq) && /by asset, asset_src/.test(sq));
// Spec 080 D7 replaced the 078 ip hint (json:host | ip) with Measure keys.
t('keyHint', /Measure keys for this source/.test(N.keyHint('ip')) && !/host is not a top-level field/.test(N.keyHint('ip')) && /PULSE_ASSET_CASE=short/.test(N.keyHint('host')) && /try host/.test(N.keyHint('field:x')));
const want = { daily: ['ok', 'risky', 'over', 'beyond'], fast: ['ok', 'ok', 'risky', 'beyond'], hourly: ['ok', 'ok', 'risky', 'beyond'], standard: ['ok', 'ok', 'risky', 'beyond'] };
for (const [l, w] of Object.entries(want)) {
  t(`verdict ${l}`, [4000, 7000, 12000, 60000].map((n) => C.loadVerdict(l, n).level).join() === w.join());
}
t('beyond on every load above 50,000', ['daily', 'hourly', 'fast', 'standard'].every((l) => C.loadVerdict(l, 50001).level === 'beyond'));
t('over has a reason', C.loadVerdict('daily', 12000).text.length > 0 && C.SEARCH_ROWS_MAX === 50000 && C.LOAD_CEILING.daily.disabledAbove === 10000);
process.exit(fail ? 1 : 0);
