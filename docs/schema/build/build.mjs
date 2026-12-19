// build.mjs — the Database Schema Report (docs/requirements/DB_Project.pdf p.6, D-108, D-109).
//
//   npm run schema:pdf          # needs Edge or Chrome; the draw.io viewer comes from the VS Code extension
//
// Writes TechSync_Schema/ (not committed, like every deliverable):
//   TechSync_Schema_Report.pdf  cover, the ER diagram, the schema diagram, then the report (§1–§7, constraints in §7)
//   TechSync_ERD.pdf            the ER diagram alone: entities and relationships, then each entity's attributes
//   *.svg                       each diagram page
//
// The pictures are the draw.io files in docs/schema/diagrams/, rendered by draw.io's own viewer, so the PDF shows
// what the Draw.io extension shows, hand edits included. `npm run schema:diagrams` regenerates those files from
// er-model.mjs and the database catalog (and overwrites hand edits). The report text is the markdown in docs/schema/.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { marked } from 'marked'
import { launch, sleep } from '../../../e2e/lib/browser.mjs'
import { drawioRenderer } from './render-drawio.mjs'

const root = new URL('../../../', import.meta.url)
const out = new URL('TechSync_Schema/', root)
const diagrams = new URL('docs/schema/diagrams/', root)
mkdirSync(out, { recursive: true })

const REPORT = readFileSync(new URL('docs/schema/TechSync_Schema_Functionality_Report.md', root), 'utf8')
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function cover(title) {
  const head = REPORT.slice(0, REPORT.indexOf('## Contents'))
  const field = (label) => (head.match(new RegExp(`\\*\\*${label}:\\*\\*\\s*(.+)`)) ?? [])[1]?.trim() ?? ''
  const team = head.split('\n').filter((l) => /^\| [^-N]/.test(l) && !l.startsWith('| Name')).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()))
  return `<section class="cover">
  <p class="uni">Cairo University<br>Faculty of Engineering<br>Computer Engineering Department</p>
  <p class="sem">${esc((head.match(/\*\*(SEM[^*]+)\*\*/) ?? [])[1] ?? '')}</p>
  <p class="course">Introduction to Database Systems</p>
  <h1>${esc(field('Project Name'))}</h1>
  <p class="title">${esc(title)}</p>
  <p class="team-no">Team Number: ${esc(field('Team Number'))}</p>
  <table class="members"><thead><tr><th>Name</th><th>Sec</th><th>B.N</th><th>Email</th></tr></thead>
  <tbody>${team.map((r) => `<tr><td dir="rtl">${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${esc(r[3])}</td></tr>`).join('')}</tbody></table>
  <p class="date">${esc(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}</p>
</section>`
}

const LEGEND = `<p class="legend"><b>Notation (Chen).</b> Blue rectangle: entity type; double rectangle: weak entity type.
Yellow diamond: relationship type; double diamond: identifying relationship. Purple box with a diamond: associative
entity (an M : N relationship that takes part in another relationship). Green oval: relationship attribute. Circle "d":
disjoint specialization. Double line: total participation. Blue numbers at the line ends are cardinalities. On the
attribute pages: underlined: key; dashed underline: partial key; dashed oval: derived; double oval: multivalued; grey
ovals: the parts of a composite attribute. Foreign keys are not attributes here: they are the relationships.</p>`

async function main() {
  const browser = await launch()
  try {
    const render = await drawioRenderer(browser, out)
    const load = async (name) => {
      const pages = await render(readFileSync(new URL(`${name}.drawio`, diagrams), 'utf8'))
      pages.forEach((p, i) => writeFileSync(new URL(`${name}${pages.length > 1 ? `-${i + 1}` : ''}.svg`, out), p.svg))
      return pages
    }
    const [overview] = await load('er-overview')
    const attributes = await load('er-attributes')
    const [schema] = await load('schema')

    const erdPages = `
<section class="wide"><h2>ER Diagram</h2>
<p class="lead">The corrected ER diagram (report §3 and §4): every entity type and relationship type, with no entity attributes. Relationship attributes are shown.</p>
<div class="fig">${overview.svg}</div>${LEGEND}</section>
${attributes.map((p) => `<section class="attrs"><h2>ER Diagram: attributes, ${esc(p.name.replace(/^[\d.]+ /, ''))}</h2>
<div class="fig">${p.svg}</div></section>`).join('\n')}`

    const schemaPage = `<section class="wide"><h2>Database Schema Diagram</h2>
<p class="lead">The 40 relations as created by the migrations, in relational schema notation: each relation is a horizontal row of attribute boxes under its table name; underlined attributes are primary keys, and each arrow runs from a foreign key attribute to the primary key it references. Constraints are listed in §7.</p>
<div class="fig">${schema.svg}</div></section>`

    // A new page for each numbered section (## 1. … ## 7.), not for its subsections (## 2.1 …).
    const reportHtml = marked.parse(REPORT.slice(REPORT.indexOf('## 1. Problem Definition')))
      .replace(/<h2([^>]*)>(\d+\. )/g, '<h2 class="part"$1>$2')
    const css = readFileSync(new URL('report.css', import.meta.url), 'utf8')
    const page = (inner, title) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body>${inner}</body></html>`

    writeFileSync(new URL('TechSync_Schema_Report.html', out), page(`${cover('Database Schema Report')}
<nav class="toc"><h2>Contents</h2><ol>
<li>ER Diagram (entities and relationships; then the attributes of each entity type)</li>
<li>Database Schema Diagram (relations, primary keys, foreign keys)</li>
<li>The schema and functionality report: problem definition, users, entity types and attributes, relationships, assumptions, revision notes, and constraints (§7)</li></ol></nav>
${erdPages}${schemaPage}<article class="report">${reportHtml}</article>`, 'TechSync — Database Schema Report'))
    writeFileSync(new URL('TechSync_ERD.html', out), page(`${cover('ER Diagram')}${erdPages}`, 'TechSync — ER Diagram'))

    for (const name of ['TechSync_Schema_Report', 'TechSync_ERD']) {
      await browser.cdp('Page.navigate', { url: new URL(`${name}.html`, out).href })
      await browser.until("document.readyState === 'complete'", `${name}.html to load`)
      await sleep(800)
      const res = await browser.cdp('Page.printToPDF', {
        printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate: '<div style="font:9px Arial;width:100%;text-align:center;color:#64748b">TechSync, Team 15, page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
      })
      if (!res.result?.data) throw new Error(`printToPDF failed: ${JSON.stringify(res.error ?? res)}`)
      writeFileSync(new URL(`${name}.pdf`, out), Buffer.from(res.result.data, 'base64'))
      console.log(`[schema] wrote TechSync_Schema/${name}.pdf`)
    }
    console.log(`[schema] rendered docs/schema/diagrams/: er-overview, er-attributes (${attributes.length} pages), schema`)
  } finally {
    await browser.close()
  }
}

await main()
