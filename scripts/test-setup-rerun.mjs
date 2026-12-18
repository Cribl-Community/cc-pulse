// Spec 089: re-run guide state and wording, run on the real src/lib/setup.ts.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(join(tmpdir(), 'pulse-rerun-'));
const out = join(dir, 'setup.mjs');
let m;
try {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/setup.ts'), '--bundle', '--platform=node', '--format=esm', '--log-level=error', `--outfile=${out}`], { stdio: 'inherit' });
  m = await import(out);
} finally { rmSync(dir, { recursive: true, force: true }); }

let fail = 0;
const ok = (c, msg) => { if (!c) fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}`); };
const J = JSON.stringify;

ok(m.GUIDE_KEY === 'setup/guide', 'GUIDE_KEY');
for (const v of [null, undefined, {}, { rerun: false, startedAt: 1 }, { rerun: true }, { rerun: true, startedAt: '1' }, 'x', []])
  ok(m.parseGuideRun(v) === null, `parseGuideRun(${J(v)}) is null`);
ok(J(m.parseGuideRun({ rerun: true, startedAt: 123 })) === J({ rerun: true, startedAt: 123 }), 'parseGuideRun accepts a run');

const base = { guideOff: false, loading: false, newest: null, run: null };
const dep = { group: 'g', at: '2026-01-01T00:00:00Z' };
const run = { rerun: true, startedAt: 1 };
ok(m.isGuided(base) === true, 'guided when nothing deployed');
ok(m.isGuided({ ...base, newest: dep }) === false, 'not guided when deployed');
ok(m.isGuided({ ...base, newest: dep, run }) === true, 'guided on a re-run');
ok(m.isGuided({ ...base, guideOff: true }) === false && m.isGuided({ ...base, newest: dep, run, guideOff: true }) === false, 'guideOff wins');
ok(m.isGuided({ ...base, loading: true }) === false && m.isGuided({ ...base, newest: dep, run, loading: true }) === false, 'loading wins');

ok(m.rerunLine({ deployed: 2, total: 3, pack: '1.6.0' }) === 'Pulse runs on 2 of 3 groups (pack 1.6.0). Each step starts from what runs today; nothing changes until Deploy.', 'rerunLine plural');
ok(m.rerunLine({ deployed: 1, total: 1, pack: '1.6.0' }) === 'Pulse runs on 1 of 1 group (pack 1.6.0). Each step starts from what runs today; nothing changes until Deploy.', 'rerunLine singular');

ok(m.RERUN_BUTTON === 'Run the setup guide again' && m.RERUN_TITLE === 'Run the setup guide again?' && m.RERUN_START === 'Start the guide' && m.RERUN_HEADER === 'Set up Pulse again', 'button, title, start, header');
ok(m.RERUN_BODY === 'The guide starts from what runs today: the groups and sources Pulse watches, its sender keys, refresh period and channels. Nothing changes until you confirm a step: Listen sets the probe on the groups, and Deploy shows the changes before it applies them. The guide never removes Pulse from a group.', 'RERUN_BODY word for word');
ok(m.STAYS_DEPLOYED === 'Stays as it is: the guide never removes Pulse' && m.NOTHING_TO_DEPLOY === 'Nothing to deploy', 'STAYS_DEPLOYED, NOTHING_TO_DEPLOY');

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all passed');
