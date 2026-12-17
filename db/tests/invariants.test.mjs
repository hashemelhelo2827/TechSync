// db/tests/invariants.test.mjs - `npm run check`
//
// The invariants AGENTS.md §6 asks for, as a script: the report still describes
// 40 relations, §3.11 and §3.12 still list those 40, every table PLAN.md §3.1
// names is in both, C01-C32 and T1-T7 are all present, and the migrations are
// numbered without a gap.
//
// It reads the documents, never a copy of them, so a typo in the report fails
// here before it reaches a migration.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (...parts) => readFileSync(path.join(root, ...parts), 'utf8');

const report = read('docs', 'schema', 'TechSync_Schema_Functionality_Report.md');
const plan = read('PLAN.md');
const decisions = read('DECISIONS.md');

const failures = [];
const ok = [];

function check(name, condition, detail) {
  if (condition) {
    ok.push(name);
  } else {
    failures.push({ name, detail });
  }
}

/** Lines between two headings, exclusive. */
function section(text, start, end) {
  const from = text.indexOf(start);
  if (from === -1) throw new Error(`heading not found: ${start}`);
  const to = end ? text.indexOf(end, from + start.length) : text.length;
  if (to === -1) throw new Error(`heading not found: ${end}`);
  return text.slice(from, to);
}

/** Row number and a backticked name from a numbered markdown table.
 *  `cell` is the 1-based cell holding the name: §3.12 puts the SQL table in
 *  cell 2, while §3.11 puts the report's own name there and the table in cell 3. */
function numberedRows(block, cell = 2) {
  return block
    .split(/\r?\n/)
    .filter((line) => /^\|\s*\d+\s*\|/.test(line))
    .map((line) => {
      const cells = line.split('|').map((part) => part.trim());
      const id = Number(cells[1]);
      const name = cells[cell]?.match(/`([A-Za-z_]+)`/)?.[1] ?? null;
      return { id, name, line };
    });
}

// --- the 40 relations ------------------------------------------------------

const mapNames = numberedRows(section(report, '### 3.11', '### 3.12'), 3);
const columnRows = numberedRows(section(report, '### 3.12', '## 4.'));

check('report §3.11 lists 40 relations', mapNames.length === 40, `found ${mapNames.length}`);
check('report §3.12 lists 40 relations', columnRows.length === 40, `found ${columnRows.length}`);

const contiguous = (rows) => rows.every((row, index) => row.id === index + 1);
check('§3.11 numbers run 1..40 without a gap', contiguous(mapNames), 'ids out of order');
check('§3.12 numbers run 1..40 without a gap', contiguous(columnRows), 'ids out of order');

const mapSet = new Set(mapNames.map((row) => row.name));
const columnSet = new Set(columnRows.map((row) => row.name));
check(
  '§3.11 and §3.12 name the same tables',
  mapSet.size === columnSet.size && [...mapSet].every((name) => columnSet.has(name)),
  `only in §3.11: ${[...mapSet].filter((n) => !columnSet.has(n)).join(', ') || 'none'}; ` +
    `only in §3.12: ${[...columnSet].filter((n) => !mapSet.has(n)).join(', ') || 'none'}`,
);

// --- PLAN.md §3.1 names only real tables -----------------------------------

const planTables = new Set(
  section(plan, '### 3.1 Tables', '### 3.2')
    .split(/\r?\n/)
    .filter((line) => /^\|\s*\d+\s*\|/.test(line))
    .flatMap((line) => [...(line.split('|')[2] ?? '').matchAll(/`([a-z_]+)`/g)].map((m) => m[1])),
);

const unknown = [...planTables].filter((name) => !mapSet.has(name));
check(
  'every table in PLAN §3.1 is in report §3.11',
  unknown.length === 0,
  `not in the report: ${unknown.join(', ')}`,
);
check(
  'PLAN §3.1 names 40 tables',
  planTables.size === 40,
  `found ${planTables.size}`,
);
check(
  'every report relation is in PLAN §3.1',
  [...mapSet].every((name) => planTables.has(name)),
  `missing from PLAN: ${[...mapSet].filter((n) => !planTables.has(n)).join(', ') || 'none'}`,
);

// --- constraints and triggers ---------------------------------------------

const constraintIds = [
  ...section(report, '### 7.1', '### 7.2').matchAll(/^\|\s*(C\d{2})\s*\|/gm),
].map((m) => m[1]);
const triggerIds = [
  ...section(report, '### 7.2', '### 7.3').matchAll(/^\|\s*(T\d+)\s*\|/gm),
].map((m) => m[1]);

const expectedConstraints = Array.from({ length: 32 }, (_, i) => `C${String(i + 1).padStart(2, '0')}`);
check(
  'report §7.1 defines C01-C32 with nothing missing',
  expectedConstraints.every((id) => constraintIds.includes(id)),
  `missing: ${expectedConstraints.filter((id) => !constraintIds.includes(id)).join(', ')}`,
);
check('report §7.1 has no duplicate constraint id', new Set(constraintIds).size === constraintIds.length, '');

const expectedTriggers = Array.from({ length: 7 }, (_, i) => `T${i + 1}`);
check(
  'report §7.2 defines T1-T7 with nothing missing',
  expectedTriggers.every((id) => triggerIds.includes(id)),
  `missing: ${expectedTriggers.filter((id) => !triggerIds.includes(id)).join(', ')}`,
);

// --- procedures named in PLAN §3.2 ----------------------------------------

const procNames = [
  ...section(plan, '### 3.2', '### 3.3').matchAll(/`(sp_[a-z_]+)\(/g),
].map((m) => m[1]);
check(
  'PLAN §3.2 names nine procedures',
  new Set(procNames).size === 9,
  `found ${new Set(procNames).size}: ${[...new Set(procNames)].join(', ')}`,
);

// --- migrations are numbered without a gap --------------------------------

const migrationFiles = readdirSync(path.join(root, 'db', 'migrations'))
  .filter((name) => name.endsWith('.sql'))
  .sort();
const numbers = migrationFiles.map((name) => Number(name.slice(0, 3)));
const expectedNumbers = Array.from({ length: numbers.length }, (_, i) => i + 1);
check(
  'db/migrations/ is numbered 001..N without a gap',
  numbers.every((value, index) => value === expectedNumbers[index]),
  `found ${migrationFiles.join(', ')}`,
);
check(
  'every migration file name starts with a three-digit number and a name',
  migrationFiles.every((name) => /^\d{3}_[a-z0-9_]+\.sql$/.test(name)),
  `offending: ${migrationFiles.filter((n) => !/^\d{3}_[a-z0-9_]+\.sql$/.test(n)).join(', ')}`,
);

// --- decision log ----------------------------------------------------------

const decisionLog = decisions.slice(0, decisions.indexOf('## Open questions'));
const decisionIds = [...decisionLog.matchAll(/^\|\s*(D-\d{3})\s*\|/gm)].map((m) => m[1]);
check(
  'DECISIONS.md ids are unique',
  new Set(decisionIds).size === decisionIds.length,
  `duplicates: ${decisionIds.filter((id, i) => decisionIds.indexOf(id) !== i).join(', ')}`,
);

// --- report ----------------------------------------------------------------

for (const name of ok) console.log(`  ok   ${name}`);
for (const { name, detail } of failures) {
  console.error(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
}
console.log(`\n[npm run check] ${ok.length} passed, ${failures.length} failed`);

if (failures.length > 0) process.exit(1);
