#!/usr/bin/env node
// Spec 069 T1: docsRender.ts is built on marked; every doc page in docs/ still renders. Run: node scripts/test-docs-render.mjs
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(root, 'node_modules/.tmp-docs-render-entry.mjs');
const out = join(root, 'node_modules/.tmp-docs-render-bundle.mjs');
writeFileSync(entry, "export * from '../src/lib/docsRender.ts';\nexport * from '../src/lib/docsTree.ts';");
execFileSync(join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=esm', '--log-level=error', `--outfile=${out}`], { stdio: 'inherit' });
const m = await import(out);

const fails = [];
const ok = (c, msg) => { if (!c) fails.push(msg); };

const src = readFileSync(join(root, 'src/lib/docsRender.ts'), 'utf8');
ok(/from 'marked'/.test(src), 'docsRender.ts imports marked');
ok(!/not a dependency/.test(src), 'the "marked is not a dependency" comment is gone');
ok(/walkTokens/.test(src) && /renderer:/.test(src), 'uses the walkTokens and renderer hooks');
ok(!/\.replace\([^)]*<\/?(a|img|h\d)\b/.test(src), 'no regex post-processing of HTML');
ok(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).dependencies.marked === '18.4.0', 'marked is pinned at 18.4.0');

// The contract on a small document.
const r = m.renderDoc('# T *x*\n\n[p](stream-pack.md#f) [a](/settings/setup) [e](https://e.io/)\n\n![s](images/a.svg)\n\n| a | b |\n|:-:|--:|\n| 1 | 2 |\n\n```json\n{ "a": 1 }\n```\n\n# T *x*\n', { images: { 'a.svg': '/assets/a-1.svg' } });
ok(r.title === 'T x', `title (${r.title})`);
ok(r.html.includes('<a href="/docs/stream-pack#f">p</a>'), 'page link in-app, no target');
ok(r.html.includes('<a href="/settings/setup">a</a>'), 'app route unchanged');
ok(r.html.includes('<a href="https://e.io/" target="_blank" rel="noopener noreferrer">e</a>'), 'external link');
ok(r.html.includes('src="/assets/a-1.svg"'), 'image map');
ok(/<table>[\s\S]*<th[^>]*>a<\/th>/.test(r.html), 'GFM table');
ok(r.html.includes('<div class="pulse-code" data-lang="json"><pre><code>{ &quot;a&quot;: 1 }</code></pre></div>'), 'code fence');
ok(r.html.includes('<h1 id="t-x">') && r.html.includes('<h1 id="t-x-1">'), 'unique heading ids');
ok(!m.renderDoc('<script>alert(1)</script>', { images: {} }).html.includes('<script>'), 'raw HTML is escaped');

// Every page of docs/ renders.
const files = readdirSync(join(root, 'docs')).filter((f) => f.endsWith('.md'));
ok(files.length >= 25, `docs/ has the pages (${files.length})`);
for (const f of files) {
  const md = readFileSync(join(root, 'docs', f), 'utf8');
  let o;
  try { o = m.renderDoc(md, { images: Object.fromEntries(readdirSync(join(root, 'docs/images')).map((i) => [i, `/assets/${i}`])) }); }
  catch (e) { fails.push(`${f}: renderDoc threw ${e.message}`); continue; }
  const h1 = /^# (.+)$/m.exec(md.replace(/```[\s\S]*?```/g, ''));
  ok(o.html.length > 100, `${f}: renders HTML`);
  ok(!!o.title && !!h1, `${f}: has a title (${o.title})`);
  ok(!/<a href="[^"]*\.md[#"]/.test(o.html), `${f}: no link still points at a .md file`);
  ok(!/src="(\.\/)?(docs\/)?images\//.test(o.html), `${f}: every image resolved to the bundled URL`);
  ok(!/\n\|[ -:|]+\|\n/.test(o.html) && !/^#{1,6} /m.test(o.html), `${f}: no unrendered tables or headings`);
  const fences = (md.match(/^```/gm) ?? []).length / 2;
  ok((o.html.match(/class="pulse-code"/g) ?? []).length === fences, `${f}: ${fences} code blocks`);
}

if (fails.length) { console.error(fails.map((f) => `✘ ${f}`).join('\n')); process.exit(1); }
console.log('✔ test-docs-render');
