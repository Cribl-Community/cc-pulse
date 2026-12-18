// Spec 074 R1: the docs must not promise an unmute path that does not exist. Retire old names only ever writes mutes
// (unticking leaves a name out of the batch), so unmuting is the existing Unmute action on the sender page (D5).
// Run: node scripts/test-retire-unmute.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-retire-unmute-'));
const esbuild = await import('esbuild');
const pkg = JSON.parse(read('package.json'));
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/app-ui/cc-pulse', location: { href: 'http://org/', origin: 'http://org' },
  addEventListener() {}, removeEventListener() {} };
const load = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
  return import(out);
};

try {
  // 1. The code: Retire writes mutes only. Nothing in the notice removes an override.
  const { oldNameOverrides } = await load('src/lib/keyChange.ts', 'keychange');
  const change = { input: 'http:in_http_hostmiss:cribl', spec: 'host', prev: 'field:lab', atS: 1_000_000 };
  const names = [
    { asset: 'hostmiss', key_src: 'field:lab', last_seen: 1_000_020, ticked: true },
    { asset: 'slow-host', key_src: 'host', last_seen: 1_000_010, ticked: false },
  ];
  const list = oldNameOverrides(names, change, 86400);
  assert.ok(list.length > 0, 'oldNameOverrides returns overrides');
  for (const o of list) {
    assert.equal(o.action, 'retire', `${o.asset}: Retire writes a retire override`);
    assert.ok(!('remove' in o), `${o.asset}: Retire never removes an override`);
  }
  const notice = read('src/components/KeyChangeNotice.tsx');
  assert.ok(!/remove:\s*true/.test(notice), 'KeyChangeNotice has no unmute (remove) path');

  // 2. The unmute path the docs name exists: the Unmute button on the sender page.
  const asset = read('src/pages/Asset.tsx');
  assert.ok(/>Unmute<\/Button>/.test(asset), 'sender page has an Unmute button');
  assert.ok(/kind === 'unmute'[^\n]*remove: true/.test(asset), 'the sender page Unmute removes the override');

  // 3. Docs, CHANGELOG and release notes point at it, and not at the notice.
  const { RELEASES } = await load('src/lib/releases.ts', 'releases');
  // The release that introduced Retire old names (0.2.28), wherever it now sits in the list.
  const retireRel = RELEASES.find((r) => r.changes.some((c) => /Retire old names/.test(c.what)));
  assert.ok(retireRel, 'a release entry describes Retire old names');
  const releaseText = retireRel.changes.map((c) => c.what).join('\n');
  const texts = {
    'docs/sender-names.md': read('docs/sender-names.md'),
    // The CHANGELOG section that introduced it ([Unreleased] while building, [x.y.z] once packaged).
    'CHANGELOG.md': read('CHANGELOG.md').split(/\n## \[/).find((sec) => /Retire old names/.test(sec)) ?? '',
    'releases.ts (the Retire release)': releaseText,
  };
  for (const [where, raw] of Object.entries(texts)) {
    const t = raw.replace(/\s+/g, ' ');
    assert.ok(!/clear (their|the) ticks?/i.test(t), `${where}: no "clear their ticks" unmute path`);
    assert.ok(!/unmute them the same way/i.test(t), `${where}: no "unmute them the same way"`);
    assert.ok(/Retire old names/.test(t), `${where}: mentions Retire old names`);
    assert.ok(/Unmute\**\s+on its sender page|sender page and choose \**Unmute/i.test(t), `${where}: unmuting is the Unmute action on the sender page`);
  }
  const doc = texts['docs/sender-names.md'].replace(/\s+/g, ' ');
  assert.ok(/does not unmute/i.test(doc), 'docs say a cleared tick does not unmute');

  console.log('retire-unmute: ok');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
