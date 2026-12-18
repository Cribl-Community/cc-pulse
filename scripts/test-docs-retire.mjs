#!/usr/bin/env node
// Spec 087 F10: docs for Retire old names and Retire…. Run: node scripts/test-docs-retire.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const fails = [];
const ok = (c, msg) => { if (!c) fails.push(msg); };

const sn = read('docs/sender-names.md');
const para = sn.split('\n').find((l) => l.startsWith('**Retire old names**')) ?? '';
ok(/retires the old sender names/.test(para), 'sender-names: Retire old names retires');
ok(/leave at once, on every refresh period/.test(para), 'sender-names: the old names leave at once on every period');
ok(!/24 h|mute/i.test(para), 'sender-names: no 24 h mute wording for Retire old names');
ok(!/A muted name comes back into the list only when it leaves the 24 h window/.test(sn), 'sender-names: the old 24 h sentence is gone');

const page = read('docs/retire-a-sender.md');
ok(/^# Retire a sender/m.test(page), 'retire-a-sender.md has its heading');
ok(/Retire…/.test(page), 'page names Retire…');
ok(/not counted, not listed and never alerted/.test(page), 'page: not counted, not listed, never alerted');
ok(/sender page/.test(page) && /Not seen/.test(page) && /Overview/.test(page) && /Senders/.test(page) && /tick/i.test(page), 'page: where to find it (Sender page, ticked Not seen lists on Overview and Senders)');
ok(/Modal/.test(page) && /Retire 3 senders\?/.test(page), 'page: the confirmation Modal');
ok(/comes back as new/.test(page), "page: 'comes back as new'");
ok(/ROLL_CALL_FORGET_D/.test(page), 'page: the override is removed after ROLL_CALL_FORGET_D days');
ok(/demo mode/i.test(page) && /writes nothing/.test(page), 'page: demo mode writes nothing');

ok(/retire-a-sender\.md/.test(read('docs/README.md')), 'docs index links the page');
ok(/file: 'retire-a-sender\.md'/.test(read('src/lib/docsTree.ts')), 'docs tree has the page');

const left = readdirSync(join(root, 'docs')).filter((f) => f.endsWith('.md') && /retiredQuery/.test(read(`docs/${f}`)));
ok(left.length === 0, `no retiredQuery in docs/ (${left.join(', ')})`);

if (fails.length) { console.error(fails.map((f) => `✘ ${f}`).join('\n')); process.exit(1); }
console.log('✔ test-docs-retire');
