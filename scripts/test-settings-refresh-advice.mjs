#!/usr/bin/env node
// Spec 081 F8: Settings → Alerts → Refresh period and the standalone picker Modal take census advice (the Recommended
// Tag and the why line) without changing the selected period; a census error shows no Tag and no error banner.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(root, 'node_modules/.tmp-refresh-advice-entry.mjs');
const out = join(root, 'node_modules/.tmp-refresh-advice-bundle.mjs');
writeFileSync(entry, [
  "export { LoadChoiceBody, LoadChoiceModal } from '../src/components/LoadChoiceModal.tsx';",
  "export { loadTiles } from '../src/pages/Alerts.tsx';",
  "export { censusAdvice, recommendedTag, refreshTileTags } from '../src/lib/refreshAdvice.ts';",
  "export { censusRows } from '../src/lib/demo.ts';",
  "export { bySource } from '../src/lib/census.ts';",
  "export { renderToStaticMarkup } from 'react-dom/server';",
  "export { MemoryRouter } from 'react-router-dom';",
  "export { createElement as h } from 'react';",
].join('\n'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=esm', '--jsx=automatic',
  '--loader:.css=empty', '--loader:.svg=empty', '--loader:.png=empty', '--log-level=error', '--define:window.CRIBL_API_URL="http://pulse.test/api/v1"',
  '--define:window.CRIBL_BASE_PATH="/"', '--define:process.env.NODE_ENV="production"',
  '--define:import.meta.env={"DEV":false,"PROD":true,"MODE":"test","BASE_URL":"/"}',
  `--outfile=${out}`, '--banner:js=import { createRequire } from "node:module"; const require = createRequire(import.meta.url);'], { stdio: 'inherit' });
let M;
try { M = await import(`${out}?t=${Date.now()}`); } finally { rmSync(entry, { force: true }); rmSync(out, { force: true }); }
const { LoadChoiceBody, LoadChoiceModal, loadTiles, censusAdvice, recommendedTag, refreshTileTags, censusRows, bySource, renderToStaticMarkup, MemoryRouter, h } = M;

let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };
const rc = { hour: 7, minute: 30, tz: 'UTC', allClear: false };

// Demo data: the six 080 sources, as runCensus returns them in demo mode.
const rows = censusRows();
const demo = { sources: bySource(rows), rows, loading: false };
const errored = { sources: [], rows: [], loading: false, error: 'search failed: 500' };
const adv = censusAdvice(demo);
const tag = recommendedTag(adv);
ok(adv.kind === 'advice' && adv.discovery.from === 'census' && adv.discovery.senders > 0 && !!adv.why, `demo census → a census Discovery and a why line (got ${adv.kind}, ${adv.discovery?.senders})`);
ok(tag && tag.period === adv.period && /^Recommended for about [\d,]+ senders$/.test(tag.text), `demo: the Tag names the recommended period (got ${JSON.stringify(tag)})`);
ok(censusAdvice(errored).kind === 'error' && recommendedTag(censusAdvice(errored)) === undefined, 'census error → no Recommended Tag');
ok(censusAdvice({ sources: [], rows: [], loading: true }).kind === 'none' && recommendedTag({ kind: 'none' })?.text === 'Recommended', 'no census yet → the plain Recommended Tag as before');

// Settings → Alerts: loadTiles carries the Tags; the saved period is the RadioGroup value, not the advice.
const saved = adv.period === 'sixhourly' ? 'hourly' : 'sixhourly';
const tiles = loadTiles(rc, adv);
const tagged = tiles.filter((t) => t.tag && /^Recommended/.test(t.tag));
ok(tagged.length === 1 && tagged[0].id === adv.period && tagged[0].tag === tag.text, `Alerts tiles: the census Tag sits on ${adv.period} (got ${JSON.stringify(tagged.map((t) => [t.id, t.tag]))})`);
ok(tiles.find((t) => t.id === 'standard')?.tag === 'Experimental', 'Alerts tiles: Experimental stays on every 5 minutes');
const errTiles = loadTiles(rc, censusAdvice(errored));
ok(errTiles.every((t) => !/Recommended/.test(t.tag ?? '')) && errTiles.find((t) => t.id === 'standard')?.tag === 'Experimental', 'Alerts tiles on a census error: no Recommended Tag, Experimental kept');
ok(loadTiles(rc).find((t) => t.id === 'fast')?.tag === 'Recommended', 'Alerts tiles with no advice: Recommended on every 15 minutes (unchanged)');
ok(JSON.stringify(refreshTileTags(adv)) === JSON.stringify(Object.fromEntries(tiles.map((t) => [t.id, t.tag]))), 'loadTiles takes its Tags from refreshTileTags');

const alerts = readFileSync(join(root, 'src/pages/Alerts.tsx'), 'utf8');
ok(/<Section span=\{12\} title="Refresh period"/.test(alerts), 'Settings → Alerts Section title is "Refresh period"');
ok(/useCensus\(\)/.test(alerts) && /censusAdvice\(census\)/.test(alerts) && /loadTiles\(settings\.rollCall, advice\)/.test(alerts), 'Alerts runs the census and passes it to loadTiles as advice');
ok(/value=\{expPick \?\? settings\.searchLoad\}/.test(alerts), 'Alerts: the selected tile is still the saved period');
const adviceLines = alerts.split('\n').filter((l) => /advice/.test(l));
ok(adviceLines.every((l) => !/upd\(|setSettings|saveSettings|searchLoad\s*:/.test(l)), 'Alerts: nothing saves the advice');
const sec = alerts.slice(alerts.indexOf('title="Refresh period"'));
ok(alerts.split('\n').filter((l) => /census\.error/.test(l)).every((l) => /useMemo\(\(\) => censusAdvice/.test(l)) &&!/appearance="danger"/.test(sec.slice(0, sec.indexOf('</Section>'))),'Alerts: no census error banner in the Refresh period Section');

// The picker body (as the standalone Modal mounts it: no census, discovery or recommendation passed in).
const changes = [];
const body = (value, liveCensus) => renderToStaticMarkup(h(MemoryRouter, null, h(LoadChoiceBody, {
  value, current: value, ack: false, onAckChange() {}, onChange: (l) => changes.push(l), rollCall: rc, onRollCallChange() {}, groups: 1, sources: 6, liveCensus,
}))).replace(/&#x27;/g, "'");
const checkedValue = (html) => { const m = html.match(/<input[^>]*type="radio"[^>]*>/g) ?? []; const c = m.find((i) => /checked/.test(i)); return c?.match(/value="([^"]+)"/)?.[1]; };
const a = body(saved, demo);
ok(a.includes(tag.text), `Modal body: shows "${tag.text}"`);
ok(a.includes(adv.why.replace(/'/g, "'").slice(0, 40)), 'Modal body: shows the why line');
ok(checkedValue(a) === saved, `Modal body: the saved period ${saved} stays selected (got ${checkedValue(a)})`);
const e = body('hourly', errored);
ok(!/Recommended/.test(e), 'Modal body on a census error: no Recommended Tag');
ok(/Experimental/.test(e), 'Modal body on a census error: the Experimental Tag stays');
ok(!/danger|search failed/.test(e), 'Modal body on a census error: no error banner');
ok(checkedValue(e) === 'hourly', `Modal body on a census error: selection unchanged (got ${checkedValue(e)})`);
ok(changes.length === 0, 'onChange is never called by the advice');

// The standalone Modal: its start selection ignores the advice.
const modal = (lc) => renderToStaticMarkup(h(MemoryRouter, null, h(LoadChoiceModal, {
  current: saved, chosen: true, rollCall: rc, groups: 1, sources: 6, onSave() {}, onClose() {}, liveCensus: lc,
}))).replace(/&#x27;/g, "'");
const m1 = modal(demo);
if (/How often should Pulse refresh/.test(m1)) {
  ok(m1.includes(tag.text) && checkedValue(m1) === saved, `standalone Modal: the advice Tag shows and ${saved} stays selected`);
  const m2 = modal(errored);
  ok(!/Recommended/.test(m2) && !/danger/.test(m2) && checkedValue(m2) === saved && !/disabled=""[^>]*>Use/.test(m2), 'standalone Modal on a census error: no Tag, no banner, Save not blocked');
} else {
  const src = readFileSync(join(root, 'src/components/LoadChoiceModal.tsx'), 'utf8');
  ok(/liveCensus=\{liveCensus\}/.test(src) && /useState<SearchLoad>\(start\)/.test(src), 'standalone Modal: passes the census to the body, starts from the saved period');
}

if (fail) { console.log(`\n${fail} check(s) failed`); process.exit(1); }
console.log('\nAll refresh-advice checks pass');
