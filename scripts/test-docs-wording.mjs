// Spec 045 F9: README glossary and sender wording in docs; CHANGELOG entry.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function read(rel) {
  return readFileSync(join(root, rel), 'utf8');
}

function prose(md) {
  return md
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`]*`/g, '')
    .replace(/\]\([^)]*\)/g, ']');
}

const fails = [];
const ok = (cond, msg) => {
  if (!cond) fails.push(msg);
};

const readme = read('README.md');
const gloss = readme.split(/^## Glossary$/m)[1]?.split(/^## /m)[0] ?? '';
ok(/\*\*Sender\*\*/.test(gloss) && /\*\*Observed asset\*\*/.test(gloss), 'Glossary defines Sender and Observed asset');
const readmeRest = prose(readme.replace(gloss, ''));
const rHits = readmeRest.match(/\bassets?\b/gi) ?? [];
ok(rHits.length === 0, `README.md prose has no asset word (${rHits.length})`);

const guide = prose(read('docs/README.md'));
const gHits = guide.match(/\bassets?\b/gi) ?? [];
ok(gHits.length === 0, `docs/README.md prose has no asset word (${gHits.length})`);

const changelog = read('CHANGELOG.md');
ok(/Senders/.test(changelog), 'CHANGELOG mentions Senders');
ok(/redirect/i.test(changelog) && /sender/i.test(changelog), 'CHANGELOG mentions redirect and sender wording');
ok(/unchanged|`asset`/i.test(changelog), 'CHANGELOG notes unchanged data fields');

if (fails.length) {
  console.error(fails.map((f) => `✘ ${f}`).join('\n'));
  process.exit(1);
}
console.log(`✔ test-docs-wording (${5} checks)`);