#!/usr/bin/env node
// Spec 069 F1: docs tree and Markdown renderer. Run: node scripts/test-docs.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(root, 'node_modules/.tmp-docs-entry.mjs');
const out = join(root, 'node_modules/.tmp-docs-bundle.mjs');
writeFileSync(entry, ["export * from '../src/lib/docsTree.ts';", "export * from '../src/lib/docsRender.ts';"].join('\n'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=esm', '--log-level=error', `--outfile=${out}`], { stdio: 'inherit' });
const m = await import(out);

const fails = [];
const ok = (c, msg) => { if (!c) fails.push(msg); };

ok(m.DOCS_TREE.length === 7, '7 groups');
const pages = m.allDocPages();
// Spec 087 F10: + retire-a-sender (Using Pulse).
ok(pages.length === 29, `29 pages (${pages.length})`);
ok(new Set(pages.map((p) => p.slug)).size === 29, 'unique slugs');
ok(m.docPage('retire-a-sender')?.file === 'retire-a-sender.md', 'retire-a-sender page');
ok(m.docPage('index')?.file === 'README.md', 'index -> docs/README.md (file is relative to docs/)');
ok(pages.every((p) => p.slug === 'index' || p.file === `${p.slug}.md`), 'file = <slug>.md (relative to docs/)');
ok(m.docPage('nope') === undefined, 'unknown slug');
ok(pages[0].slug === 'index' && pages[28].slug === 'pack-variables', 'tree order');
const src = readFileSync(join(root, 'src/lib/docsTree.ts'), 'utf8');
ok((src.match(/file: '[^']+\.md'/g) ?? []).length === 29, 'literal file entries');

const r = m.renderDoc('# Hello *World*\n\n[a](install.md#x) [b](./README.md) [c](/setup) [d](https://x.io/?a=1)\n\n## Sub head\n\n```bash\necho "<a>" && x\n```\n\n![i](docs/images/p.png)\n\n- one\n  - nested\n- two\n\n1. a\n2. b\n\n| h | k |\n|---|---|\n| `1` | 2 |\n\n> quote\n\n---\n', { images: { 'p.png': '/u/p.png' } });
ok(r.title === 'Hello World', `title (${r.title})`);
ok(r.html.includes('<h1 id="hello-world">'), 'h1 id');
ok(r.html.includes('<h2 id="sub-head">'), 'h2 id');
ok(r.html.includes('href="/docs/install#x"'), 'md link');
ok(r.html.includes('href="/docs"'), 'README link');
ok(r.html.includes('href="/setup"'), 'abs link');
ok(/<a href="https:\/\/x\.io\/\?a=1" target="_blank" rel="noopener noreferrer">d<\/a>/.test(r.html), 'external link');
ok(r.html.includes('<div class="pulse-code" data-lang="bash"><pre><code>echo &quot;&lt;a&gt;&quot; &amp;&amp; x</code></pre></div>'), 'fence');
ok(r.html.includes('src="/u/p.png"'), 'image map');
ok(r.html.includes('<ul><li>one\n<ul><li>nested</li></ul></li><li>two</li></ul>'), 'nested list');
ok(r.html.includes('<ol>'), 'ordered list');
ok(r.html.includes('<table>') && r.html.includes('<td><code>1</code></td>'), 'table');
ok(r.html.includes('<blockquote>') && r.html.includes('<hr>'), 'quote and hr');
ok(m.docHref('nope.md') === 'nope.md' && m.docHref('./glossary.md#g') === '/docs/glossary#g', 'docHref');

if (fails.length) { console.error(fails.map((f) => `✘ ${f}`).join('\n')); process.exit(1); }
console.log('✔ test-docs');
