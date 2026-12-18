// build.mjs — the Database Schema Report (docs/requirements/DB_Project.pdf p.6, D-108).
//
//   npm run schema:pdf          # needs the database (npm run db:reset) and Edge or Chrome
//
// Writes TechSync_Schema/ (not committed, like every deliverable):
//   TechSync_Schema_Report.pdf  cover, the ER diagram, the schema diagram, then the report (§1–§7, constraints in §7)
//   TechSync_ERD.pdf            the ER diagram alone: entities and relationships, then each entity's attributes
//   erd-overview.svg, erd-attributes-*.svg, schema-diagram.svg
//
// The ER diagram comes from er-model.mjs (transcribed from report §3 and §4). The schema diagram is read from the
// database's own catalog, so it shows exactly the 40 tables the migrations create, their primary keys, and an
// arrow from every foreign key to the table it references. The report text is the markdown in this folder's parent.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { instance } from '@viz-js/viz'
import { marked } from 'marked'
import { launch, sleep } from '../../../e2e/lib/browser.mjs'
import { entities, relationships, specializations } from './er-model.mjs'

const root = new URL('../../../', import.meta.url)
const out = new URL('TechSync_Schema/', root)
mkdirSync(out, { recursive: true })
process.loadEnvFile(new URL('.env', root))
const pg = createRequire(new URL('package.json', root))('pg')

const REPORT = readFileSync(new URL('docs/schema/TechSync_Schema_Functionality_Report.md', root), 'utf8')
const viz = await instance()
const FONT = 'Arial'
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const id = (s) => s.replace(/[^A-Za-z0-9_]/g, '_')

// --- SVG touch-ups Graphviz cannot draw itself -----------------------------------------------------------------

/** Associative entities: a diamond inside the entity's box (Chen). */
function diamondsInBoxes(svg) {
  return svg.replace(/(<g id="assoc_[^"]*" class="node">[\s\S]*?<polygon [^>]*points="([^"]+)"[^>]*\/>)/g, (all, head, pts) => {
    const xy = pts.trim().split(/\s+/).map((p) => p.split(',').map(Number))
    const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1])
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2]
    const d = `${x0 + 3},${cy} ${cx},${y0 + 3} ${x1 - 3},${cy} ${cx},${y1 - 3}`
    return `${head}<polygon fill="none" stroke="black" points="${d}"/>`
  })
}

/** Partial keys of weak entities: a dashed underline. */
function dashedUnderlines(svg) {
  return svg.replace(/(<g id="partial_[^"]*" class="node">[\s\S]*?<text [^>]*x="([\d.-]+)" y="([\d.-]+)"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)<\/text>)/g, (all, head, x, y, size, text) => {
    const w = text.length * Number(size) * 0.52
    return `${head}<line x1="${Number(x) - w / 2}" y1="${Number(y) + 3.5}" x2="${Number(x) + w / 2}" y2="${Number(y) + 3.5}" stroke="black" stroke-dasharray="3,2"/>`
  })
}

const render = (dot, engine) => dashedUnderlines(diamondsInBoxes(viz.renderString(dot, { format: 'svg', engine })))
  .replace(/<\?xml[^>]*>\s*/, '').replace(/<!DOCTYPE[^>]*>\s*/, '')

// --- the ER diagram ---------------------------------------------------------------------------------------------

const byName = new Map(entities.map((e) => [e.name, e]))
const entityNode = (e) => {
  if (e.type === 'associative') return `"${e.name}" [id="assoc_${id(e.name)}" shape=box width=1.5 height=0.6 fixedsize=true label="${esc(e.name)}"];`
  return `"${e.name}" [shape=box ${e.type === 'weak' ? 'peripheries=2' : ''} label="${esc(e.name)}"];`
}
const DOUBLE = 'color="black:invis:black"'

function overviewDot() {
  const lines = []
  for (const e of entities) lines.push(entityNode(e))
  specializations.forEach((s, i) => {
    lines.push(`isa${i} [shape=circle label="d" width=0.35 fixedsize=true];`)
    lines.push(`"${s.parent}" -- isa${i} [${s.total ? DOUBLE : ''}];`)
    for (const c of s.children) lines.push(`isa${i} -- "${c}" [arrowhead=none];`)
  })
  relationships.forEach((r, i) => {
    const attrs = r.attrs ?? []
    if (r.via) {
      // An associative entity is its own relationship: its box joins the two entities directly.
      for (const [ent, card, total] of r.ends) lines.push(`"${r.via}" -- "${ent}" [headlabel="${card}" ${total ? DOUBLE : ''}];`)
      return
    }
    const node = `rel${i}`
    lines.push(`${node} [shape=diamond ${r.identifying ? 'peripheries=2' : ''} label="${esc(r.name)}" fontsize=10 margin="0.02,0.02"];`)
    for (const [ent, card, total] of r.ends) lines.push(`${node} -- "${ent}" [headlabel="${card}" ${total ? DOUBLE : ''}];`)
    attrs.forEach((a, j) => {
      lines.push(`${node}_a${j} [shape=ellipse label="${esc(a)}" fontsize=9 margin="0.03,0.01" height=0.3];`)
      lines.push(`${node} -- ${node}_a${j};`)
    })
  })
  return `graph ER {
  graph [layout=fdp K=0.95 start=7 overlap=false splines=true sep="+8" outputorder=edgesfirst fontname="${FONT}" pad=0.2];
  node [fontname="${FONT}" fontsize=11 style=filled fillcolor=white];
  edge [fontname="${FONT}" fontsize=10 labeldistance=1.6 labelangle=25 labelfontcolor="#1d4ed8"];
  ${lines.join('\n  ')}
}`
}

function attrNodes(owner, attrs, lines) {
  attrs.forEach((a, j) => {
    const at = typeof a === 'string' ? { name: a, kind: 'simple' } : a
    const n = `${id(owner)}_${j}`
    const base = `fontsize=10 margin="0.04,0.02" height=0.32`
    if (at.kind === 'key') lines.push(`${n} [shape=ellipse ${base} label=<<U>${esc(at.name)}</U>>];`)
    else if (at.kind === 'partial') lines.push(`${n} [id="partial_${n}" shape=ellipse ${base} label="${esc(at.name)}"];`)
    else if (at.kind === 'derived') lines.push(`${n} [shape=ellipse style="dashed,filled" ${base} label="${esc(at.name)}"];`)
    else if (at.kind === 'multi') lines.push(`${n} [shape=ellipse peripheries=2 ${base} label="${esc(at.name)}"];`)
    else lines.push(`${n} [shape=ellipse ${base} label="${esc(at.name)}"];`)
    lines.push(`"${owner}" -- ${n};`)
    if (at.kind === 'composite') {
      at.parts.forEach((p, k) => {
        lines.push(`${n}_${k} [shape=ellipse fontsize=9 margin="0.03,0.01" height=0.28 label="${esc(p)}"];`)
        lines.push(`${n} -- ${n}_${k};`)
      })
    }
  })
}

function entityAttrDot(e) {
  const lines = [entityNode(e)]
  attrNodes(e.name, e.attrs, lines)
  return `graph A {
  graph [layout=neato overlap=false splines=true sep="+6" fontname="${FONT}" pad=0.1 root="${e.name}"];
  node [fontname="${FONT}" fontsize=12 style=filled fillcolor=white];
  edge [len=1.1];
  ${lines.join('\n  ')}
}`
}

// --- the schema diagram -----------------------------------------------------------------------------------------

async function readCatalog() {
  const env = process.env
  const db = new pg.Pool({ host: env.PGHOST, port: env.PGPORT, user: env.PGUSER, password: env.PGPASSWORD, database: env.PGDATABASE })
  const tables = (await db.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'schema_migrations' ORDER BY table_name`)).rows.map((r) => r.table_name)
  const cols = (await db.query(`SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`)).rows
  const pks = (await db.query(`SELECT cl.relname AS t, a.attname AS c FROM pg_constraint k JOIN pg_class cl ON cl.oid = k.conrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace AND n.nspname = 'public' CROSS JOIN LATERAL unnest(k.conkey) AS u(col)
    JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.col WHERE k.contype = 'p'`)).rows
  const fks = (await db.query(`SELECT k.conname AS name, cl.relname AS t, rcl.relname AS rt, array_agg(a.attname::text ORDER BY u.i) AS cols
    FROM pg_constraint k JOIN pg_class cl ON cl.oid = k.conrelid JOIN pg_class rcl ON rcl.oid = k.confrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace AND n.nspname = 'public'
    CROSS JOIN LATERAL unnest(k.conkey) WITH ORDINALITY AS u(col, i) JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.col
    WHERE k.contype = 'f' GROUP BY k.conname, cl.relname, rcl.relname ORDER BY cl.relname, k.conname`)).rows
  await db.end()
  return { tables, cols, pks, fks }
}

function schemaDot({ tables, cols, pks, fks }) {
  const pk = new Set(pks.map((p) => `${p.t}.${p.c}`))
  const fkCols = new Set(fks.flatMap((f) => f.cols.map((c) => `${f.t}.${c}`)))
  const nodes = tables.map((t) => {
    const rows = cols.filter((c) => c.table_name === t).map((c) => {
      const key = `${t}.${c.column_name}`
      const mark = [pk.has(key) ? 'PK' : '', fkCols.has(key) ? 'FK' : ''].filter(Boolean).join(' ')
      const name = pk.has(key) ? `<U>${esc(c.column_name)}</U>` : esc(c.column_name)
      return `<TR><TD ALIGN="LEFT" PORT="${c.column_name}">${name}</TD><TD ALIGN="LEFT">${mark ? `<FONT COLOR="#64748b">${mark}</FONT>` : ' '}</TD></TR>`
    })
    return `"${t}" [label=<<TABLE BORDER="1" CELLBORDER="0" CELLSPACING="0" CELLPADDING="3"><TR><TD COLSPAN="2" BGCOLOR="#1e3a8a"><FONT COLOR="white"><B>${esc(t)}</B></FONT></TD></TR>${rows.join('')}</TABLE>>];`
  })
  const edges = fks.map((f) => `"${f.t}":"${f.cols[0]}" -> "${f.rt}" [tooltip="${esc(f.name)}"];`)
  return `digraph S {
  graph [rankdir=BT splines=true overlap=false nodesep=0.18 ranksep=0.9 fontname="${FONT}" pad=0.2];
  node [shape=plaintext fontname="${FONT}" fontsize=10];
  edge [color="#475569" arrowsize=0.6];
  ${nodes.join('\n  ')}
  ${edges.join('\n  ')}
}`
}

// --- the document -----------------------------------------------------------------------------------------------

function cover() {
  const head = REPORT.slice(0, REPORT.indexOf('## Contents'))
  const field = (label) => (head.match(new RegExp(`\\*\\*${label}:\\*\\*\\s*(.+)`)) ?? [])[1]?.trim() ?? ''
  const team = head.split('\n').filter((l) => /^\| [^-N]/.test(l) && !l.startsWith('| Name')).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()))
  return `<section class="cover">
  <p class="uni">Cairo University<br>Faculty of Engineering<br>Computer Engineering Department</p>
  <p class="sem">${esc((head.match(/\*\*(SEM[^*]+)\*\*/) ?? [])[1] ?? '')}</p>
  <p class="course">Introduction to Database Systems</p>
  <h1>${esc(field('Project Name'))}</h1>
  <p class="title">Database Schema Report</p>
  <p class="team-no">Team Number: ${esc(field('Team Number'))}</p>
  <table class="members"><thead><tr><th>Name</th><th>Sec</th><th>B.N</th><th>Email</th></tr></thead>
  <tbody>${team.map((r) => `<tr><td dir="rtl">${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${esc(r[3])}</td></tr>`).join('')}</tbody></table>
  <p class="date">${esc(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}</p>
</section>`
}

/** Ovals an entity's attribute diagram draws, composite parts included: big diagrams get a full row. */
const attrCount = (e) => e.attrs.reduce((n, a) => n + 1 + (a.parts?.length ?? 0), 0)

const LEGEND = `<p class="legend"><b>Notation (Chen).</b> Rectangle: entity type; double rectangle: weak entity type.
Diamond: relationship type; double diamond: identifying relationship. Diamond in a rectangle: associative entity
(an M : N relationship that takes part in another relationship). Oval: relationship attribute. Circle "d": disjoint
specialization. Double line: total participation. Numbers at the line ends are cardinalities. On the attribute pages:
underlined: key; dashed underline: partial key; dashed oval: derived; double oval: multivalued; ovals hanging from an
oval: the parts of a composite attribute. Foreign keys are not attributes here: they are the relationships.</p>`

async function main() {
  const catalog = await readCatalog()
  if (catalog.tables.length !== 40) throw new Error(`The database has ${catalog.tables.length} tables, not 40. Run npm run db:reset first.`)

  const overview = render(overviewDot(), 'fdp')
  writeFileSync(new URL('erd-overview.svg', out), overview)
  const attrSvgs = entities.map((e) => ({ e, svg: render(entityAttrDot(e), 'neato') }))
  const groups = [...new Set(entities.map((e) => e.group))]
  groups.forEach((g, i) => writeFileSync(new URL(`erd-attributes-${i + 1}.svg`, out), attrSvgs.filter((x) => x.e.group === g).map((x) => x.svg).join('\n')))
  const schema = render(schemaDot(catalog), 'dot')
  writeFileSync(new URL('schema-diagram.svg', out), schema)

  const erdPages = `
<section class="wide"><h2>ER Diagram</h2>
<p class="lead">The corrected ER diagram (report §3 and §4): every entity type and relationship type, with no entity attributes. Relationship attributes are shown.</p>
<div class="fig">${overview}</div>${LEGEND}</section>
${groups.map((g) => `<section class="attrs"><h2>ER Diagram: attributes, ${esc(g.replace(/^[\d.]+ /, ''))}</h2>
<div class="grid">${attrSvgs.filter((x) => x.e.group === g).map((x) => `<figure${attrCount(x.e) > 9 ? ' class="span"' : ''}><div class="fig">${x.svg}</div><figcaption>${esc(x.e.name)}</figcaption></figure>`).join('')}</div></section>`).join('\n')}`

  const schemaPage = `<section class="wide"><h2>Database Schema Diagram</h2>
<p class="lead">The ${catalog.tables.length} relations as created by the migrations (read from the database catalog). Underlined: primary key;
PK and FK mark key columns. Each arrow runs from a referencing relation to the relation it references
(${catalog.fks.length} foreign keys). Constraints are listed in §7.</p>
<div class="fig">${schema}</div></section>`

  const body = REPORT.slice(REPORT.indexOf('## 1. Problem Definition'))
  // A new page for each numbered section (## 1. … ## 7.), not for its subsections (## 2.1 …).
  const reportHtml = marked.parse(body).replace(/<h2([^>]*)>(\d+\. )/g, '<h2 class="part"$1>$2')
  const css = readFileSync(new URL('report.css', import.meta.url), 'utf8')
  const page = (inner, title) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body>${inner}</body></html>`

  const full = page(`${cover()}
<nav class="toc"><h2>Contents</h2><ol>
<li>ER Diagram (entities and relationships; then the attributes of each entity type)</li>
<li>Database Schema Diagram (relations, primary keys, foreign keys)</li>
<li>The schema and functionality report: problem definition, users, entity types and attributes, relationships, assumptions, revision notes, and constraints (§7)</li></ol></nav>
${erdPages}${schemaPage}<article class="report">${reportHtml}</article>`, 'TechSync — Database Schema Report')
  const erdOnly = page(`${cover().replace('Database Schema Report', 'ER Diagram')}${erdPages}`, 'TechSync — ER Diagram')

  writeFileSync(new URL('TechSync_Schema_Report.html', out), full)
  writeFileSync(new URL('TechSync_ERD.html', out), erdOnly)

  const browser = await launch()
  try {
    for (const name of ['TechSync_Schema_Report', 'TechSync_ERD']) {
      await browser.cdp('Page.navigate', { url: new URL(`${name}.html`, out).href })
      await browser.until("document.readyState === 'complete'", `${name}.html to load`)
      await sleep(500)
      const res = await browser.cdp('Page.printToPDF', {
        printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate: '<div style="font:9px Arial;width:100%;text-align:center;color:#64748b">TechSync, Team 15, page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
      })
      if (!res.result?.data) throw new Error(`printToPDF failed: ${JSON.stringify(res.error ?? res)}`)
      writeFileSync(new URL(`${name}.pdf`, out), Buffer.from(res.result.data, 'base64'))
      console.log(`[schema] wrote TechSync_Schema/${name}.pdf`)
    }
  } finally {
    await browser.close()
  }
  console.log(`[schema] ${entities.length} entity types, ${relationships.length} relationships; ${catalog.tables.length} tables, ${catalog.fks.length} foreign keys`)
}

await main()
