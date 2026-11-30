// Spec 044 §1: nudges() helper. Run: node scripts/test-guidance.mjs
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-guid-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/guidance.ts'), '--bundle', '--format=esm', `--outfile=${join(tmp, 'g.mjs')}`], { stdio: 'pipe' });
const G = await import(join(tmp, 'g.mjs'));

let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };
const now = Date.parse('2026-11-25T10:00:00Z');
const ago = (m) => new Date(now - m * 60000).toISOString();
const base = { setup: 'ready', nowMs: now, targets: ['pulse_slack_ops'], routeTargets: [], sources: [], dismissed: {} };
const run = (o) => G.nudges({ ...base, ...o });
const ids = (r) => r.map((n) => n.id);

ok(G.WAIT_MIN === 15 && G.OVERDUE_MIN === 30, 'constants');
const w4 = run({ setup: 'waiting', deployedAt: ago(4), targets: ['x'] });
ok(w4.length === 1 && w4[0].id === 'wait-heartbeats' && /4 min ago/.test(w4[0].body) && /about 11 min to go/.test(w4[0].body) && !w4[0].dismissible, 'waiting 4 min');
ok(/any minute now/.test(run({ setup: 'waiting', deployedAt: ago(15) })[0].body), '15 min → any minute now');
const w31 = run({ setup: 'waiting', deployedAt: ago(31) });
ok(ids(w31).join() === 'wait-overdue' && w31[0].action.to === '/settings/setup#health', '31 min → overdue');
ok(!/Deployed \d+ min ago/.test(run({ setup: 'waiting' })[0].body), 'no deployedAt → no Deployed text');
ok(ids(run({ targets: ['system_notifications'] })).includes('add-channel'), 'in-product only → add-channel');
ok(!ids(run({})).includes('add-channel'), 'slack → none');
ok(!ids(run({ targets: ['system_notifications'], routeTargets: ['pulse_pd_oncall'] })).includes('add-channel'), 'route → none');
const two = [{ group: 'b', input: 'i2', health: 'source' }, { group: 'a', input: 'i1', health: 'weak' }];
const ci = run({ sources: two }).find((n) => n.id === 'check-identity');
ok(ci && /2 sources/.test(ci.title) && ci.key === 'a/i1,b/i2', 'check-identity 2 sources + key');
ok(!ids(run({ sources: two, dismissed: { 'check-identity': { key: ci.key } } })).includes('check-identity'), 'dismissed hides');
ok(ids(run({ sources: [...two, { group: 'c', input: 'i3', health: 'weak' }], dismissed: { 'check-identity': { key: ci.key } } })).includes('check-identity'), 'new source returns');
ok(/and 1 more/.test(run({ sources: [...two, { group: 'c', input: 'i3', health: 'weak' }] }).find((n) => n.id === 'check-identity').body), 'and K more');
ok(!ids(run({ sources: [{ group: 'g', input: 'i', health: 'fallback' }] })).includes('check-identity'), 'fallback → none');
for (const s of ['demo', 'unknown', 'not-deployed']) ok(run({ setup: s, targets: [], sources: two }).length === 0, `${s} → []`);
const all = run({ setup: 'waiting', deployedAt: ago(4), targets: [], sources: two });
ok(ids(all).join() === 'wait-heartbeats,add-channel', 'order');
const rdy = run({ targets: [], sources: two });
ok(ids(rdy).join() === 'add-channel,check-identity' && rdy.length <= 3, 'ready order');
const src = readFileSync(join(root, 'src/lib/guidance.ts'), 'utf8');
ok(!/fetch|from 'react'|Date\.now\(/.test(src), 'pure source');
process.exit(fail ? 1 : 0);
