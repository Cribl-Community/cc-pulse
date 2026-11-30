#!/usr/bin/env node
// `npm run package [-- --minor | --major | --version X.Y.Z]`: bump the version, THEN build and pack.
// `apps package` builds first and bumps package.json afterwards, so the bundle baked the previous version
// (__APP_VERSION__ from vite.config.ts): the 0.2.14 archive reported 0.2.13 in its deployment records (2026-11-29).
// This writes the next version first and hands `apps package` that exact version, so the build sees it.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkgPath = join(root, 'package.json');
const args = process.argv.slice(2);
const flag = (k) => args.includes(`--${k}`);
const at = args.indexOf('--version');
const explicit = at >= 0 ? args[at + 1] : undefined;

export function nextVersion(v, o) {
  if (o.version) {
    if (!/^\d+\.\d+\.\d+$/.test(o.version)) throw new Error(`--version wants X.Y.Z, got ${o.version}`);
    return o.version;
  }
  const [maj, min, pat] = String(v || '0.0.0').split('.').map((n) => Number(n) || 0);
  if (o.major) return `${maj + 1}.0.0`;
  if (o.minor) return `${maj}.${min + 1}.0`;
  return `${maj}.${min}.${pat + 1}`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if ([flag('minor'), flag('major'), explicit !== undefined].filter(Boolean).length > 1) {
    console.error('use one of --minor, --major or --version X.Y.Z');
    process.exit(2);
  }
  const raw = readFileSync(pkgPath, 'utf8');
  const pkg = JSON.parse(raw);
  const prev = pkg.version;
  const next = nextVersion(prev, { minor: flag('minor'), major: flag('major'), version: explicit });
  // Every version ships with its release entry (src/lib/releases.ts, spec 043): the upgrade banner and the Review rows'
  // "why" come from it, and scripts/test-releases.mjs fails without it. 0.2.13 and 0.2.14 shipped without one.
  const releases = readFileSync(join(root, 'src/lib/releases.ts'), 'utf8');
  if (!flag('no-release-check') && !new RegExp(`version: '${next.replace(/\./g, '\\.')}'`).test(releases)) {
    console.error(`src/lib/releases.ts has no entry for ${next}: add it (newest first) before packaging, or pass --no-release-check.`);
    process.exit(2);
  }
  writeFileSync(pkgPath, `${JSON.stringify({ ...pkg, version: next }, null, 2)}\n`);
  try {
    execFileSync('npx', ['apps', 'package', '--version', next], { cwd: root, stdio: 'inherit' });
  } catch (e) {
    writeFileSync(pkgPath, raw);
    console.error(`apps package failed; package.json restored to ${prev}`);
    process.exit(typeof e.status === 'number' ? e.status : 1);
  }
}
