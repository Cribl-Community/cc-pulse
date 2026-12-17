// Cribl Stream expressions (route filters, function filters, Eval values, Suppress keys) cannot hold declarations:
// a leader running 4.21 refused pack 1.5.0 with "Expression cannot have any declarations" because a route filter had
// `.some(k => …)` (spec 083 T0-3, 2026-12-16). Only Code functions may declare. This scans every expression the pack
// ships and fails on an arrow function, `function`, `let`, `const` or `var`.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pipes = join(root, 'bundle/stream-pack/default/pipelines');
const DECL = /=>|\bfunction\b|\b(?:let|const|var)\s/;
const bad = [];
const check = (where, v) => { if (typeof v === 'string' && DECL.test(v)) bad.push(`${where}: ${v.slice(0, 120)}`); };

const route = YAML.parse(readFileSync(join(pipes, 'route.yml'), 'utf8'));
for (const r of route.routes ?? []) { check(`route ${r.id} filter`, r.filter); check(`route ${r.id} output`, r.outputExpression); }
let n = 0;
for (const dir of readdirSync(pipes, { withFileTypes: true }).filter((d) => d.isDirectory())) {
  const conf = YAML.parse(readFileSync(join(pipes, dir.name, 'conf.yml'), 'utf8'));
  (conf.functions ?? []).forEach((f, i) => {
    n++;
    const at = `${dir.name} functions[${i}] ${f.id}`;
    check(`${at} filter`, f.filter);
    if (f.id === 'code') return;
    for (const a of f.conf?.add ?? []) check(`${at} add ${a.name}`, a.value);
    for (const k of ['keyExpr', 'srcExpr', 'expression']) check(`${at} ${k}`, f.conf?.[k]);
  });
}
// spec 082 D2: the key probe route's filter, evaluated as Stream would (time first, [] = every source, `:` suffix).
const kp = (route.routes ?? []).find((r) => r.id === 'pulse_keyprobe');
const filt = new Function('C', '__inputId', `return (${kp?.filter ?? 'false'})`);
const now = Date.now() / 1000, on = { PULSE_PROBE_UNTIL: now + 300 };
for (const [vars, id, want] of [
  [{ ...on, PULSE_PROBE_INPUTS: [] }, 'syslog:in_syslog:udp', true],
  [{ ...on, PULSE_PROBE_INPUTS: ['syslog:in_syslog'] }, 'syslog:in_syslog:udp', true],
  [{ ...on, PULSE_PROBE_INPUTS: ['syslog:in_syslog'] }, 'syslog:in_syslog', true],
  [{ ...on, PULSE_PROBE_INPUTS: ['syslog:in_syslog'] }, 'syslog:in_syslog2', false],
  [{ ...on, PULSE_PROBE_INPUTS: ['syslog:pck.src'] }, 'syslog:pck.src', true],
  [{ ...on, PULSE_PROBE_INPUTS: ['http:in_a'] }, 'syslog:in_syslog', false],
  [{ PULSE_PROBE_UNTIL: now - 1, PULSE_PROBE_INPUTS: [] }, 'syslog:in_syslog', false],
  [{ PULSE_PROBE_UNTIL: 0, PULSE_PROBE_INPUTS: [] }, 'x:y', false],
]) if (filt({ vars }, id) !== want) bad.push(`pulse_keyprobe filter: ${JSON.stringify(vars.PULSE_PROBE_INPUTS)} ${id} → expected ${want}`);
if (bad.length) { for (const b of bad) console.log(`✘ declaration in a pack expression: ${b}`); process.exit(1); }
console.log(`✔ pack expressions: no declarations (${route.routes.length} routes, ${n} functions), key probe filter on 8 cases`);
