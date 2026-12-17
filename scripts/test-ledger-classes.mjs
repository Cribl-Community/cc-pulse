// Spec 079 §1 (D2, D6): ledger.step() with per-class rules, run on the ledger scenarios of fixtures/classes.json.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-ledger-classes-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/ledger.ts'), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, 'l.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const { step } = await import(join(tmp, 'l.mjs'));
const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/079/classes.json'), 'utf8'));

let fail = 0, n = 0;
const t = (msg, ok) => { n++; if (ok !== true) { fail++; console.log(`FAIL ${msg}`); } };

const T0 = fx.T0;
const sortJ = (a) => a.map((x) => JSON.stringify(x)).sort();
const ent = (asset, st, crit) => ({
  worker_group: fx.worker_group, input: fx.input, asset,
  state: st, raw_state: st, eligible: st === 'missing', last_seen: T0 + fx.last_seen, criticality: crit, team: '',
});

for (const sc of fx.ledger) {
  const runOne = (withClasses) => {
    let ledger = [], lastOpened = [], classes = sc.classes;
    const outs = [];
    for (const run of sc.runs) {
      if (run.classes) classes = run.classes;
      const ents = Object.entries(run.ents).map(([a, s]) => ent(a, s, sc.crit[a]));
      const opts = withClasses
        ? { kind: 'asset', remindH: 0, lookbackS: fx.lookbackS, classes, lastOpened }
        : { ...sc.legacy, lastOpened };
      const r = step(ledger, ents, T0 + run.t, opts);
      ledger = r.ledger; lastOpened = r.lastOpened ?? [];
      outs.push(r);
    }
    return outs;
  };
  const outs = runOne(true);
  sc.runs.forEach((run, i) => {
    const r = outs[i];
    const ev = sortJ(r.events.map((x) => [x.asset, x.event, x.opened_at - T0, x.notified_at - T0, x.criticality]));
    const lg = sortJ(r.ledger.map((x) => [x.asset, x.event, x.opened_at - T0]));
    const evOk = isDeepStrictEqual(ev, sortJ(run.events));
    const lgOk = isDeepStrictEqual(lg, sortJ(run.ledger));
    const lastOk = run.last === null
      ? !('lastOpened' in r)
      : isDeepStrictEqual(Object.fromEntries((r.lastOpened ?? []).map((x) => [x.asset, x.last_opened_at - T0])), run.last);
    t(`${sc.name} / t=${run.t}${evOk ? '' : ' events ' + ev.join(' ')}${lgOk ? '' : ' ledger ' + lg.join(' ')}${lastOk ? '' : ' last'}`, evOk && lgOk && lastOk);
  });
  if (sc.legacy) t(`${sc.name}: deep-equal to legacy opts`, isDeepStrictEqual(outs, runOne(false)));
}

// No classes: behaviour is the legacy one (reminders from remindH).
const a = step([], [ent('a', 'missing', '')], T0, { kind: 'asset', remindH: 1 });
t('legacy: unclassified keeps its criticality and opens', a.events.length === 1 && a.events[0].criticality === '');
const b = step(a.ledger, [ent('a', 'missing', '')], T0 + 3600, { kind: 'asset', remindH: 1 });
t('legacy: reminder from remindH', b.events.length === 1 && b.events[0].event === 'reminder');

console.log(fail ? `${fail}/${n} failed` : `ok ${n}`);
process.exit(fail ? 1 : 0);
