// Load failures (2026-12-08, a Git install of cc-pulse): a page chunk that did not download, a deploy's pack step
// ending on a bare "Failed to fetch", a blank frame when the entry script did not load, and scripts/build-pack.sh
// listed under "Flagged Files" by Import from Git.
// Run: node scripts/test-load-retry.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { findPlaywright } from './lib/find-playwright.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-load-retry-'));
const esb = (src, out, extra = []) => execFileSync(join(root, 'node_modules/.bin/esbuild'),
  [join(root, src), '--bundle', '--format=esm', '--platform=neutral', `--outfile=${join(tmp, out)}`, '--log-level=error', ...extra], { stdio: 'pipe' });

let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const rejects = async (p) => { try { await p; return null; } catch (e) { return e; } };

/* ---------- lazyRetry: page chunks ---------- */
esb('src/lib/lazyRetry.ts', 'l.mjs');
const L = await import(join(tmp, 'l.mjs'));
const chunkErr = (url) => new TypeError(`Failed to fetch dynamically imported module: ${url}`);
const URL0 = 'https://h.example/app-ui/cc-pulse/assets/Overview-YLbAVIkw.js';

ok(L.chunkUrlOf(chunkErr(URL0)) === URL0, 'chunkUrlOf reads the Chromium message');
ok(L.chunkUrlOf(new TypeError(`error loading dynamically imported module: ${URL0}`)) === URL0, 'chunkUrlOf reads the Firefox message');
ok(L.isChunkLoadError(new TypeError('Importing a module script failed.')), 'Safari\'s message is a chunk load error');
ok(!L.isChunkLoadError(new Error('x is not a function')), 'a module that threw is not a chunk load error');

{
  let n = 0;
  const m = await L.importWithRetry(() => (++n < 3 ? Promise.reject(chunkErr(URL0)) : Promise.resolve({ Overview: 1 })), { waits: [1, 1] });
  ok(n === 3 && m.Overview === 1, 'a chunk that fails twice then loads is retried until it loads');
}
{
  let n = 0; let asked = '';
  const m = await L.importWithRetry(() => { n++; return Promise.reject(chunkErr(URL0)); },
    { waits: [1, 1], importUrl: (u) => { asked = u; return Promise.resolve({ Overview: 2 }); } });
  ok(n === 3 && m.Overview === 2 && /Overview-YLbAVIkw\.js\?retry=\d+$/.test(asked), 'the last try asks for the chunk under a new URL');
}
{
  const e = await rejects(L.importWithRetry(() => Promise.reject(chunkErr(URL0)), { waits: [1], importUrl: () => Promise.reject(chunkErr(`${URL0}?retry=1`)) }));
  ok(!!e && /could not download Overview-YLbAVIkw\.js/.test(e.message) && /Reload the page/.test(e.message) && e.cause instanceof TypeError,
    'when every try fails, the page names the file and says to reload');
}
{
  let n = 0;
  const e = await rejects(L.importWithRetry(() => { n++; return Promise.reject(new Error('boom')); }, { waits: [1, 1] }));
  ok(n === 1 && e?.message === 'boom', 'an error thrown by the module is not retried and keeps its message');
}

const app = read('src/App.tsx');
const lazies = app.match(/= lazy\(.*$/gm) ?? [];
ok(lazies.length === 9 && lazies.every((l) => /lazy\(\(\) => importWithRetry\(\(\) => import\('\.\/pages\/\w+'\)\)/.test(l)), 'every lazy page goes through importWithRetry');
ok(/<ErrorBoundary outsideRouter>\s*<BrowserRouter/.test(app), 'an app-wide boundary wraps the router and the providers');
const eb = read('src/components/ErrorBoundary.tsx');
ok(/\{!outsideRouter && <Link/.test(eb), 'the app-wide fallback has no router link (it sits outside the router)');

/* ---------- packFile: the deploy's pack step ---------- */
globalThis.window = { CRIBL_API_URL: 'https://h.example/api/v1' };
esb('src/lib/packFile.ts', 'p.mjs', ['--define:import.meta.env={"BASE_URL":"/app-ui/cc-pulse/","DEV":false}']);
const P = await import(join(tmp, 'p.mjs'));
const calls = [];
let script = [];
globalThis.fetch = async (url, init = {}) => {
  calls.push([init.method ?? 'GET', String(url)]);
  const next = script.shift();
  if (next instanceof Error) throw next;
  return new Response(next?.body ?? 'x', { status: next?.status ?? 200 });
};

{
  let n = 0;
  const v = await P.withRetry('doing x', async () => { if (++n < 2) throw new TypeError('Failed to fetch'); return 7; }, { waits: [1, 1] });
  ok(n === 2 && v === 7, 'withRetry retries a request that got no answer');
}
{
  let n = 0;
  const e = await rejects(P.withRetry('doing x', async () => { n++; throw new Error('403 /x'); }, { waits: [1, 1] }));
  ok(n === 1 && e?.message === 'doing x: 403 /x', 'withRetry does not retry an HTTP error, and names the request');
}
{
  const e = await rejects(P.withRetry('doing x', async () => { throw new TypeError('Failed to fetch'); }, { waits: [1, 1] }));
  ok(e?.message === 'doing x: Failed to fetch (tried 3 times)', `the last error says what failed and how often (${e?.message})`);
}
{
  calls.length = 0; script = [new TypeError('Failed to fetch'), { body: 'CRBL' }];
  const blob = await P.bundledPack();
  ok(calls.length === 2 && calls.every(([m, u]) => m === 'GET' && u === '/app-ui/cc-pulse/cribl-pulse.crbl') && (await blob.text()) === 'CRBL',
    'bundledPack retries reading the shipped pack after a dropped request');
}
{
  calls.length = 0; script = [{ status: 404, body: '<html>' }, { status: 404, body: '<html>' }, { status: 404, body: '<html>' }];
  const e = await rejects(P.bundledPack());
  ok(calls.length === 3 && /reading cribl-pulse\.crbl from the Pulse app: HTTP 404 \(tried 3 times\)/.test(e?.message ?? ''),
    'bundledPack never takes an HTTP error page for the pack');
}
{
  calls.length = 0; script = [new TypeError('Failed to fetch'), { body: '{"source":"/tmp/x.crbl"}' }];
  const up = await P.stagePack('wg-prod', new Blob(['CRBL']));
  ok(up.source === '/tmp/x.crbl' && calls.length === 2 && calls.every(([m, u]) => m === 'PUT' && u === 'https://h.example/api/v1/m/wg-prod/packs?filename=cribl-pulse.crbl'),
    'stagePack retries the staging upload after a dropped request');
}
{
  calls.length = 0; script = [{ status: 500, body: '{"message":"disk full"}' }];
  const e = await rejects(P.stagePack('wg-prod', new Blob(['CRBL'])));
  ok(calls.length === 1 && /^uploading cribl-pulse\.crbl to wg-prod: 500 \/m\/wg-prod\/packs: disk full/.test(e?.message ?? ''), 'stagePack does not retry an HTTP error');
}

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
for (const f of ['src/lib/deploy.ts', 'src/lib/backup.ts']) {
  const c = strip(read(f));
  ok(!/cribl-pulse\.crbl`\)\)\.blob\(\)/.test(c) && !/packs\?filename=cribl-pulse\.crbl/.test(c), `${f} reads and stages the pack through packFile`);
}

/* ---------- Import from Git: nothing executable in what goes public ---------- */
ok(!existsSync(join(root, 'scripts/build-pack.sh')) && existsSync(join(root, 'scripts/build-pack.mjs')), 'the pack build is scripts/build-pack.mjs, not a .sh');
ok(/"build": "node scripts\/build-pack\.mjs && /.test(read('package.json')), 'npm run build runs the .mjs');
// publish-public.sh stays in the dev repo (it is not in its own INCLUDE): the public tree checks the files themselves.
if (existsSync(join(root, 'scripts/publish-public.sh'))) {
  const pub = read('scripts/publish-public.sh');
  const include = /INCLUDE=\(([\s\S]*?)\n\)/.exec(pub)?.[1] ?? '';
  ok(!/\.sh\b/.test(include) && /build-pack\.mjs/.test(include), 'publish INCLUDE lists no shell script');
  ok(/-perm -u\+x -o -name '\*\.sh'/.test(pub), 'publish-public.sh fails on an executable or .sh file in the public tree');
}
if (existsSync(join(root, '.git'))) {
  const listed = execFileSync('git', ['ls-files', '-s', '--', 'src', 'backend', 'config', 'public', 'bundle', 'dev', 'docs', 'scripts/lib', 'scripts/fixtures',
    'scripts/*.mjs', '*.json', '*.ts', '*.md', '*.html', '.postcssrc.mjs', '.oxlintrc.json'], { cwd: root, encoding: 'utf8' });
  const exec = listed.split('\n').filter((l) => l.startsWith('100755')).map((l) => l.split('\t')[1]);
  ok(exec.length === 0, `no published file is tracked as executable${exec.length ? ` (${exec.join(', ')})` : ''}`);
}

/* ---------- index.html: the boot watchdog ---------- */
const html = read('index.html');
ok(/color-scheme: light dark/.test(html) && /Pulse could not start/.test(html), 'index.html has the boot notice and follows the Cribl colour scheme');
ok(/<div id="root"><div class="pulse-boot pulse-boot-loading" data-pulse-boot/.test(html), 'the frame is never blank: #root starts with the Loading Pulse… placeholder');
ok(!/#[0-9a-fA-F]{3,6}\b/.test(html.replace(/<script[\s\S]*?<\/script>/g, '')), 'the boot notice hard-codes no colour');

const pwPath = findPlaywright();
if (!pwPath) {
  ok(false, 'Playwright is available for the boot watchdog');
} else {
  const { chromium } = createRequire(import.meta.url)(pwPath);
  const page = (entry) => html.replace('<script type="module" src="/src/main.tsx"></script>', entry);
  const dir = mkdtempSync(join(tmp, 'html-'));
  writeFileSync(join(dir, 'ok.js'), 'document.getElementById("root").textContent = "app";');
  writeFileSync(join(dir, 'missing.html'), page('<script type="module" src="./assets/index-gone.js"></script>'));
  writeFileSync(join(dir, 'throws.html'), page('<script type="module">throw new Error("boot broke")</script>'));
  writeFileSync(join(dir, 'fine.html'), page('<script type="module" src="./ok.js"></script><img src="./nope.png">'));
  // Over HTTP: Chromium refuses module scripts from file://, which would make every case look like a failed load.
  // /dist/… serves the real build (React must replace the placeholder on its first render), the rest the test pages.
  // Its own build of the real app, so the check does not depend on a dist/ left by an earlier build (a clean
  // checkout, as in publish-public.sh and CI, has none). vite build only: no tsc, no backend bundle.
  const dist = join(tmp, 'dist');
  try { execFileSync(join(root, 'node_modules/.bin/vite'), ['build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'error'], { cwd: root, stdio: 'pipe' }); }
  catch (e) { console.log(String(e.stderr ?? e.message).slice(0, 800)); }
  const types = { js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', html: 'text/html' };
  const server = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    const base = path.startsWith('/dist/') ? dist : dir;
    const f = join(base, path.replace(/^\/(dist\/)?/, ''));
    if (!f.startsWith(base) || !existsSync(f)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': types[f.split('.').pop()] ?? 'application/octet-stream' }).end(readFileSync(f));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const at = (name) => `http://127.0.0.1:${server.address().port}/${name}`;
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage();
    await p.goto(at('missing.html')); await p.waitForTimeout(300);
    const t1 = await p.textContent('#root');
    ok(/Pulse could not start/.test(t1) && !/Loading Pulse/.test(t1) && /index-gone\.js/.test(t1) && await p.isVisible('text=Reload'), 'an entry script that does not load shows the notice and Reload');
    await p.goto(at('throws.html')); await p.waitForTimeout(300);
    ok(/boot broke/.test(await p.textContent('#root')), 'an entry that throws before rendering shows the notice');
    await p.goto(at('fine.html')); await p.waitForTimeout(300);
    ok((await p.textContent('#root')) === 'app', 'an app that rendered is left alone (a broken image does not trigger it)');
    writeFileSync(join(dir, 'slow.html'), page('<script type="module" src="./never.js"></script>').replace("}, 15000);", "}, 200);"));
    // never.js is held open: the entry is still downloading, so the placeholder stays and says why after the delay.
    const hold = createServer(() => {}); await new Promise((r) => hold.listen(0, '127.0.0.1', r));
    writeFileSync(join(dir, 'slow.html'), readFileSync(join(dir, 'slow.html'), 'utf8').replace('./never.js', `http://127.0.0.1:${hold.address().port}/never.js`));
    await p.goto(at('slow.html'), { waitUntil: 'commit' }); await p.waitForTimeout(100);
    ok(!(await p.isVisible('text=Loading Pulse…')), 'the placeholder does not flash on a fast load (hidden for the first 400 ms)');
    await p.waitForTimeout(600);
    const slow = await p.textContent('#root');
    ok(await p.isVisible('text=Loading Pulse…') && /Still loading/.test(slow) && !/could not start/.test(slow), 'a slow load shows Loading Pulse…, then says it is still loading');
    hold.closeAllConnections?.(); hold.close();
    if (existsSync(join(dist, 'index.html'))) {
      await p.goto(at('dist/index.html')); await p.waitForTimeout(1500);
      const t = await p.textContent('#root');
      ok(!/Loading Pulse|could not start/.test(t) && t.trim().length > 0, 'the real build: React replaces the placeholder on its first render');
    } else ok(false, 'vite build of the real app succeeded');
  } finally { await browser.close(); server.close(); }
}

rmSync(tmp, { recursive: true, force: true });
console.log(fail ? `\n${fail} failed` : '\nall passed');
process.exit(fail ? 1 : 0);
