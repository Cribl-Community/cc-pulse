// Email from Setup (spec 058): parseRecipients and the email-aware before-deploy helpers and nudge. Run: node scripts/test-email.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-email-'));
const bundle = (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, out)}`, '--log-level=error'], { stdio: 'pipe' });
  return import(join(tmp, out));
};
const E = await bundle('src/lib/email.ts', 'e.mjs');
const B = await bundle('src/lib/beforeDeploy.ts', 'b.mjs');
const G = await bundle('src/lib/guidance.ts', 'g.mjs');
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };
const p = (raw) => E.parseRecipients(raw);

/* D3 · one parser */
t('splits on , ; and whitespace', p('a@x.io,b@x.io; c@x.io\td@x.io\ne@x.io').list.length === 5);
t('trims and drops empty parts', p(' , a@x.io ,, ;').list.join() === 'a@x.io' && p(' , a@x.io ,, ;').bad.length === 0);
t('case-insensitive duplicates keep the first spelling', p('Me@Corp.com me@corp.com ME@CORP.COM').list.join() === 'Me@Corp.com');
t('local@domain.tld only', p('me@corp @x.io plain a@b@c.io a@.io').bad.join('|') === 'me@corp|@x.io|plain|a@b@c.io|a@.io');
t('dotted local part and subdomains are fine', p('first.last@mail.corp.co.uk').list.join() === 'first.last@mail.corp.co.uk');
t('empty is not an error', p('').list.length === 0 && p('').bad.length === 0 && E.recipientsError('') === undefined);
t('recipientsError names the bad addresses', /me@corp/.test(E.recipientsError('ok@x.io, me@corp') ?? ''));
t('the stored value is list.join(", ")', p('a@x.io;b@x.io').list.join(', ') === 'a@x.io, b@x.io');

/* D4 · email counts as a destination */
t('no email: unchanged', B.destinations(['system_notifications']) === 'in-product only' && B.onlyInProduct(['system_notifications']));
t('whitespace email is no email', B.onlyInProduct(['system_notifications'], '  ') && B.destinations([], ' ') === 'in-product only');
t('in-product + email', B.destinations(['system_notifications'], 'you@corp.com') === 'in-product, email you@corp.com');
t('email +N', B.destinations([], 'a@x.io, b@x.io, c@x.io') === 'email a@x.io +2');
t('channel + email', B.destinations(['pulse_slack_ops'], 'a@x.io') === 'slack ops, email a@x.io');
t('summary tail takes the email', B.summaryTail('hourly', true, ['system_notifications'], 'you@corp.com') === 'checks every hour · alerts to in-product, email you@corp.com');
t('collapsed line takes the email', B.collapsedLine('hourly', ['system_notifications'], 'you@corp.com') === 'Checks every hour · alerts to in-product, email you@corp.com');

/* D4 · the add-channel nudge */
const base = { setup: 'ready', nowMs: Date.now(), targets: ['system_notifications'], routeTargets: [], sources: [], dismissed: {} };
const ids = (o) => G.nudges({ ...base, ...o }).map((n) => n.id);
t('nudge shown without an email, and names email', ids({}).includes('add-channel') && /Add email, Slack, Teams, PagerDuty or a webhook/.test(G.nudges(base).find((n) => n.id === 'add-channel')?.body ?? ''));
t('nudge gone once an email is set', !ids({ email: 'me@corp.com' }).includes('add-channel'));
t('a blank email still nudges', ids({ email: '  ' }).includes('add-channel'));

/* Callers pass the email */
const read = (f) => readFileSync(join(root, f), 'utf8');
const setup = read('src/pages/Setup.tsx');
const card = read('src/components/BeforeDeployCard.tsx');
const modal = read('src/components/AddChannelModal.tsx');
t('Setup summary bar passes the email', /summaryTail\([^)]*notify\?\.email/.test(setup));
t('Setup and Overview give the nudges the email', /useNextSteps\(\{[\s\S]{0,300}email:/.test(setup) && /useNextSteps\(\{[\s\S]{0,300}email:/.test(read('src/pages/Overview.tsx')));
t('the card passes the email to every helper', /collapsedLine\(load, targets, email\)/.test(card) && /onlyInProduct\(targets, email\)/.test(card) && /destinations\(targets, email\)/.test(card));
t('Email me… opens the modal on Email', /Email me…/.test(card) && /openAddChannel\('email'\)/.test(setup));
t('the Email choice never creates a target', !/createTarget\([^)]*EMAIL/.test(modal) && /onEmail\(parsed\.list\.join\(', '\)\)/.test(modal));
t('getCriblUser is guarded', /typeof window\.getCriblUser !== 'function'/.test(read('src/lib/host.ts')));

if (fail) process.exit(1);
