// R3: diagnose names neighbors with senderLabel in the shared-cause headline and the
// "stopped within 2 min" check. A renamed neighbor is not described by the received key alone.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-r3-'));
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const modelSrc = strip(readFileSync(join(root, 'src/lib/model.ts'), 'utf8'));
const diagnoseSrc = modelSrc.slice(modelSrc.indexOf('export function diagnose'), modelSrc.indexOf('export const HISTORY_INCOMPLETE'));
ok(diagnoseSrc.includes('senderLabel('), 'diagnose calls senderLabel');
ok(!/\.map\(\(x\) => x\.asset\)/.test(diagnoseSrc), 'diagnose does not splice raw asset keys into sentences');

const assetSrc = strip(readFileSync(join(root, 'src/pages/Asset.tsx'), 'utf8'));
ok(/diagnose\(e,\s*fleet,\s*settings\.learning,\s*inventory\)/.test(assetSrc), 'the asset page passes inventory into diagnose');

const esbuild = await import('esbuild');
const out = join(tmp, 'model.mjs');
await esbuild.build({
  entryPoints: [join(root, 'src/lib/model.ts')],
  bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent',
});
const { diagnose } = await import(out);

const INPUT = 'syslog:in_syslog:tcp';
const T = 1_700_000_000;
const L = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 300, FUTURE_S: 60, VOL_MIN: 0.2, SRC_MIN: 3, SRC_PCT: 0.8 };
const ent = (asset, state, raw = state) => ({
  key: `g|${INPUT}|${asset}`, group: 'g', input: INPUT, asset, state, raw, signal: '', silent_s: 600, tolerance_s: 900,
  gap_s: 60, active_min: 20, events: 10, events_1h: 4, vol_ratio: 1, max_lag_s: 0, lag_now_s: 0, min_lag_s: 0,
  key_src: 'ip', maintenance: '', cluster: '', last_seen: T, last_seen_utc: '', overridden: false,
});

const stopped = (text) => text.find((c) => c.text.includes('stopped within 2 min'));

const subject = ent('ntp-01', 'missing');
const renamed = ent('10.1.2.4', 'missing');
const plainSilent = ent('plain-silent', 'missing');
const up = ent('plain-host', 'ok');
const inv = { '10.1.2.4': { name: 'fw-paris-01' }, '007200001234': { name: 'PA-3260-PAR-A' }, fourth: { name: 'SHOULD-NOT-APPEAR' } };

const one = diagnose(subject, [subject, renamed, up], L, inv);
ok(one.verdict === 'shared', `one renamed neighbor is a shared cause (got ${one.verdict})`);
ok(one.headline.startsWith('Stopped together with fw-paris-01 (10.1.2.4);'), `shared headline leads with the display name (got ${one.headline})`);
ok(!one.headline.includes('Stopped together with 10.1.2.4'), 'shared headline does not lead with the received key');
const oneCheck = stopped(one.checks);
ok(oneCheck?.text === '1 other sender on in_syslog stopped within 2 min of this one (fw-paris-01 (10.1.2.4))', `stopped-within-2-min check uses the display name (got ${oneCheck?.text})`);

const unnamed = diagnose(subject, [subject, plainSilent, up], L, inv);
ok(unnamed.headline.includes('Stopped together with plain-silent;'), `no display name stays the received name (got ${unnamed.headline})`);
ok(!unnamed.headline.includes('plain-silent (plain-silent)'), 'a sender with no display name is not repeated in parentheses');

const extra = [ent('10.1.2.4', 'missing'), ent('plain-silent', 'missing'), ent('007200001234', 'missing'), ent('fourth', 'missing')];
const many = diagnose(subject, [subject, ...extra, up], L, inv);
const listed = 'fw-paris-01 (10.1.2.4), plain-silent, PA-3260-PAR-A (007200001234)…';
ok(many.headline.includes(listed), `headline lists the first three labels and an ellipsis (got ${many.headline})`);
ok(!many.headline.includes('SHOULD-NOT-APPEAR') && !many.headline.includes('fourth'), 'headline omits the fourth neighbor');
const manyCheck = stopped(many.checks);
ok(!!manyCheck && manyCheck.text.includes(`(${listed})`) && !manyCheck.text.includes('SHOULD-NOT-APPEAR'), `check lists the same three labels (got ${manyCheck?.text})`);

if (fail) process.exit(1);
console.log('diagnose-sender-label: ok');
