// Spec 069 D7: the text the README gates read. README.md, then every page of docs/*.md in tree order, joined with a
// blank line. The tree is read from src/lib/docsTree.ts by a regex on its `file:` entries, not by importing TypeScript.
// Before 069 there is no tree: docs/README.md is then the only page, as the gates read it before.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const readIf = (root, p) => (existsSync(join(root, p)) ? readFileSync(join(root, p), 'utf8') : '');

/** The doc page files (relative to docs/), in tree order, each once. */
export function docsPages(root) {
  const tree = readIf(root, 'src/lib/docsTree.ts');
  const files = [...tree.matchAll(/\bfile:\s*['"]([^'"]+\.md)['"]/g)].map((m) => m[1]);
  return files.length ? [...new Set(files)] : ['README.md'];
}

/** README.md followed by the doc pages, joined with a blank line. */
export function docsText(root) {
  return [readIf(root, 'README.md'), ...docsPages(root).map((f) => readIf(root, `docs/${f}`))].join('\n\n');
}

/** Spec 069 D7 (user, 2026-12-02): every `## Glossary` section in the text (the README's, and docs/glossary.md's),
 *  up to the next `#` or `##` heading. The "asset" sweeps skip all of them: that is where **Observed asset** is
 *  defined. */
export const glossarySections = (text) => [...text.matchAll(/^## Glossary\n([\s\S]*?)(?=^#{1,2} |(?![\s\S]))/gm)].map((m) => m[1]);
export const withoutGlossaries = (text) => text.replace(/^## Glossary\n[\s\S]*?(?=^#{1,2} |(?![\s\S]))/gm, '');
