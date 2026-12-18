// drawio.mjs — writes the diagrams as draw.io files (D-109), the editable source of the report's pictures.
//
//   npm run schema:diagrams     # overwrites docs/schema/diagrams/*.drawio from the model and the database
//
// Run it when the model or the migrations change, then tidy the layout by hand in VS Code (Draw.io Integration,
// hediet.vscode-drawio). `npm run schema:pdf` only renders these files, so hand edits are kept until this script is
// run again. The ER overview is placed by er-layout.mjs (D-110); the other pages start from a Graphviz layout; shapes and colours are draw.io's ER
// set: entity, weak entity, relationship, identifying relationship, associative entity, attribute kinds.

import { mkdirSync, writeFileSync } from 'node:fs'
import { instance } from '@viz-js/viz'
import { entities, relationships, specializations } from './er-model.mjs'
import { layoutOverview } from './er-layout.mjs'
import { readCatalog } from './catalog.mjs'

const root = new URL('../../../', import.meta.url)
const dir = new URL('docs/schema/diagrams/', root)
mkdirSync(dir, { recursive: true })
const viz = await instance()

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const textWidth = (s, px) => Math.ceil(String(s).length * px * 0.6)
const FONT = 'fontFamily=Helvetica;'

// --- styles (draw.io's ER shapes) -------------------------------------------------------------------------------

const S = {
  entity: `rounded=0;whiteSpace=wrap;html=1;fillColor=#dae8fc;strokeColor=#6c8ebf;fontStyle=1;fontSize=12;${FONT}`,
  weak: `shape=ext;margin=3;double=1;whiteSpace=wrap;html=1;fillColor=#dae8fc;strokeColor=#6c8ebf;fontStyle=1;fontSize=12;${FONT}`,
  assoc: `shape=associativeEntity;whiteSpace=wrap;html=1;fillColor=#e1d5e7;strokeColor=#9673a6;fontStyle=1;fontSize=11;${FONT}`,
  rel: `shape=rhombus;perimeter=rhombusPerimeter;whiteSpace=wrap;html=1;fillColor=#fff2cc;strokeColor=#d6b656;fontSize=10;${FONT}`,
  idrel: `shape=rhombus;perimeter=rhombusPerimeter;double=1;whiteSpace=wrap;html=1;fillColor=#fff2cc;strokeColor=#d6b656;fontSize=10;${FONT}`,
  attr: `ellipse;whiteSpace=wrap;html=1;fillColor=#d5e8d4;strokeColor=#82b366;fontSize=10;${FONT}`,
  key: `ellipse;whiteSpace=wrap;html=1;fillColor=#d5e8d4;strokeColor=#82b366;fontSize=10;fontStyle=4;${FONT}`,
  derived: `ellipse;whiteSpace=wrap;html=1;fillColor=#d5e8d4;strokeColor=#82b366;fontSize=10;dashed=1;${FONT}`,
  multi: `ellipse;shape=doubleEllipse;margin=3;whiteSpace=wrap;html=1;fillColor=#d5e8d4;strokeColor=#82b366;fontSize=10;${FONT}`,
  part: `ellipse;whiteSpace=wrap;html=1;fillColor=#f5f5f5;strokeColor=#82b366;fontSize=9;${FONT}`,
  isa: `ellipse;whiteSpace=wrap;html=1;fillColor=#ffffff;strokeColor=#666666;fontSize=11;fontStyle=1;${FONT}`,
  line: `endArrow=none;html=1;strokeColor=#4d4d4d;${FONT}`,
  double: `shape=link;endArrow=none;html=1;strokeColor=#4d4d4d;${FONT}`,
}
const CARD = 'labelBackgroundColor=#ffffff;fontColor=#1d4ed8;fontStyle=1;fontSize=11;'

// --- the file format --------------------------------------------------------------------------------------------

function file(pages) {
  const diagrams = pages.map(({ name, cells }, i) => `  <diagram id="p${i}" name="${esc(name)}">
    <mxGraphModel dx="1200" dy="800" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="0" pageScale="1" math="0" shadow="0">
      <root>
        <mxCell id="0"/>
        <mxCell id="1" parent="0"/>
${cells.join('\n')}
      </root>
    </mxGraphModel>
  </diagram>`)
  return `<mxfile host="TechSync schema:diagrams">\n${diagrams.join('\n')}\n</mxfile>\n`
}
const vertex = (id, value, style, x, y, w, h, parent = '1') =>
  `        <mxCell id="${id}" value="${esc(value)}" style="${style}" vertex="1" parent="${parent}"><mxGeometry x="${Math.round(x)}" y="${Math.round(y)}" width="${Math.round(w)}" height="${Math.round(h)}" as="geometry"/></mxCell>`
const edge = (id, source, target, style, label = '', at = 0.7) =>
  `        <mxCell id="${id}" value="${esc(label)}" style="${style}${label ? CARD : ''}" edge="1" parent="1" source="${source}" target="${target}"><mxGeometry x="${at}" relative="1" as="geometry"/></mxCell>`

/** Graphviz positions for nodes of known size: { id → {x, y} } (top-left corners, y downwards). */
function layout(nodes, edges, graphAttrs, engine) {
  const inch = (px) => (px / 72).toFixed(3)
  const dot = `graph L { graph [${graphAttrs}]; node [shape=box fixedsize=true label=""];
${nodes.map((n) => `"${n.id}" [width=${inch(n.w)} height=${inch(n.h)}];`).join('\n')}
${edges.map(([a, b]) => `"${a}" -- "${b}";`).join('\n')} }`
  const json = viz.renderJSON(dot, { engine })
  const height = Number(json.bb.split(',')[3])
  const at = {}
  for (const o of json.objects ?? []) {
    if (!o.pos) continue
    const [x, y] = o.pos.split(',').map(Number)
    const n = nodes.find((m) => m.id === o.name)
    at[o.name] = { x: x - n.w / 2, y: height - y - n.h / 2 }
  }
  return at
}

// --- ER overview ------------------------------------------------------------------------------------------------

function overview() {
  const cells = [], eid = (name) => `e_${name}`
  const grid = [], rels = [], links = [], draw = []
  const style = {}, value = {}
  for (const e of entities) {
    const w = Math.max(100, textWidth(e.name, 12) + 30)
    grid.push({ id: eid(e.name), w: e.type === 'associative' ? w + 40 : w, h: e.type === 'associative' ? 60 : 44 })
    style[eid(e.name)] = S[e.type === 'weak' ? 'weak' : e.type === 'associative' ? 'assoc' : 'entity']; value[eid(e.name)] = e.name
  }
  specializations.forEach((s, i) => {
    grid.push({ id: `isa${i}`, w: 30, h: 30 }); style[`isa${i}`] = S.isa; value[`isa${i}`] = 'd'
    links.push([eid(s.parent), `isa${i}`]); draw.push({ a: eid(s.parent), b: `isa${i}`, style: s.total ? S.double : S.line })
    for (const c of s.children) { links.push([`isa${i}`, eid(c)]); draw.push({ a: `isa${i}`, b: eid(c), style: S.line }) }
  })
  relationships.forEach((r, i) => {
    if (r.via) {
      for (const [ent, card, total] of r.ends) { links.push([eid(r.via), eid(ent)]); draw.push({ a: eid(r.via), b: eid(ent), style: total ? S.double : S.line, label: card }) }
      return
    }
    const id = `r${i}`, long = r.name.length > 11
    style[id] = r.identifying ? S.idrel : S.rel; value[id] = r.name
    const attrs = (r.attrs ?? []).map((a, j) => {
      style[`${id}_a${j}`] = S.attr; value[`${id}_a${j}`] = a
      draw.push({ a: id, b: `${id}_a${j}`, style: S.line })
      return { id: `${id}_a${j}`, w: textWidth(a, 10) + 24, h: 26 }
    })
    rels.push({ id, w: long ? 116 : 96, h: long ? 58 : 48, ends: r.ends.map(([e]) => eid(e)), attrs })
    r.ends.forEach(([ent, card, total], k) => draw.push({ a: id, b: eid(ent), style: total ? S.double : S.line, label: card, recursive: r.ends[0][0] === r.ends[1]?.[0] ? k : undefined }))
  })
  const { at, side } = layoutOverview(grid, rels, links)
  const size = Object.fromEntries([...grid, ...rels, ...rels.flatMap((r) => r.attrs)].map((n) => [n.id, n]))
  for (const id of Object.keys(size)) cells.push(vertex(id, value[id], style[id], at[id].x, at[id].y, size[id].w, size[id].h))
  // A recursive relationship meets its entity at two points on the side it sits on, so both lines show.
  const ENTRY = { right: [[1, 0.25], [1, 0.75]], left: [[0, 0.25], [0, 0.75]], bottom: [[0.25, 1], [0.75, 1]], top: [[0.25, 0], [0.75, 0]] }
  draw.forEach((e, i) => {
    const pin = e.recursive === undefined ? '' : `entryX=${ENTRY[side[e.a]][e.recursive][0]};entryY=${ENTRY[side[e.a]][e.recursive][1]};entryDx=0;entryDy=0;`
    cells.push(edge(`l${i}`, e.a, e.b, pin + e.style, e.label ?? ''))
  })
  return file([{ name: 'ER diagram', cells }])
}

// --- ER attributes, one page per report §3 subsection -----------------------------------------------------------

function attributePages() {
  const groups = [...new Set(entities.map((e) => e.group))]
  return file(groups.map((g) => {
    const cells = []
    let x0 = 0, y0 = 0, rowH = 0
    for (const e of entities.filter((x) => x.group === g)) {
      const p = e.name.replace(/\W/g, '_')
      const nodes = [{ id: `${p}`, w: Math.max(100, textWidth(e.name, 12) + 30), h: e.type === 'associative' ? 60 : 44, style: S[e.type === 'weak' ? 'weak' : e.type === 'associative' ? 'assoc' : 'entity'], value: e.name }]
      const links = []
      e.attrs.forEach((raw, j) => {
        const a = typeof raw === 'string' ? { name: raw, kind: 'simple' } : raw
        const id = `${p}_${j}`
        const value = a.kind === 'partial' ? `<span style="border-bottom: 1px dashed">${esc(a.name)}</span>` : a.name
        const style = { key: S.key, derived: S.derived, multi: S.multi }[a.kind] ?? S.attr
        nodes.push({ id, w: textWidth(a.name, 10) + 34, h: 30, style, value })
        links.push([p, id])
        ;(a.parts ?? []).forEach((part, k) => {
          nodes.push({ id: `${id}_${k}`, w: textWidth(part, 9) + 30, h: 26, style: S.part, value: part })
          links.push([id, `${id}_${k}`])
        })
      })
      const at = layout(nodes, links, `layout=neato overlap=false sep="+10" root="${p}"`, 'neato')
      const xs = nodes.map((n) => at[n.id].x), ys = nodes.map((n) => at[n.id].y)
      const [minX, minY] = [Math.min(...xs), Math.min(...ys)]
      const w = Math.max(...nodes.map((n) => at[n.id].x + n.w)) - minX
      const h = Math.max(...nodes.map((n) => at[n.id].y + n.h)) - minY
      if (x0 > 0 && x0 + w > 1100) { x0 = 0; y0 += rowH + 60; rowH = 0 }
      for (const n of nodes) cells.push(vertex(n.id, n.value, n.style, at[n.id].x - minX + x0, at[n.id].y - minY + y0, n.w, n.h))
      links.forEach(([a, b], i) => cells.push(edge(`${p}_l${i}`, a, b, S.line)))
      x0 += w + 80
      rowH = Math.max(rowH, h)
    }
    return { name: g, cells }
  }))
}

// --- schema diagram (from the catalog) --------------------------------------------------------------------------

const ROW = 22, HEAD = 28

function schema({ tables, cols, pks, fks }) {
  const pk = new Set(pks.map((p) => `${p.t}.${p.c}`))
  const fkCols = new Set(fks.flatMap((f) => f.cols.map((c) => `${f.t}.${c}`)))
  const nodes = tables.map((t) => {
    const rows = cols.filter((c) => c.table_name === t)
    const w = Math.max(textWidth(t, 12) + 40, ...rows.map((c) => textWidth(c.column_name, 11) + 70))
    return { id: `t_${t}`, t, rows, w, h: HEAD + rows.length * ROW }
  })
  const at = layout(nodes, fks.map((f) => [`t_${f.t}`, `t_${f.rt}`]), 'layout=dot rankdir=BT nodesep=0.5 ranksep=1.2', 'dot')
  const cells = []
  for (const n of nodes) {
    cells.push(vertex(n.id, n.t, `swimlane;fontStyle=1;childLayout=stackLayout;horizontal=1;startSize=${HEAD};horizontalStack=0;resizeParent=1;resizeParentMax=0;resizeLast=0;collapsible=0;marginBottom=0;html=1;fillColor=#1e3a8a;fontColor=#ffffff;strokeColor=#1e3a8a;swimlaneFillColor=#ffffff;rounded=1;arcSize=6;fontSize=12;${FONT}`, at[n.id].x, at[n.id].y, n.w, n.h))
    n.rows.forEach((c, i) => {
      const key = `${n.t}.${c.column_name}`
      const mark = [pk.has(key) ? 'PK' : '', fkCols.has(key) ? 'FK' : ''].filter(Boolean).join(' ')
      const name = pk.has(key) ? `<u>${esc(c.column_name)}</u>` : esc(c.column_name)
      const label = mark ? `${name}&nbsp;&nbsp;<font style="font-size:9px" color="#64748b">${mark}</font>` : name
      const fill = pk.has(key) ? 'fillColor=#eef2ff;' : 'fillColor=none;'
      cells.push(`        <mxCell id="${n.id}_${c.column_name}" value="${esc(label)}" style="text;strokeColor=none;${fill}align=left;verticalAlign=middle;spacingLeft=6;spacingRight=6;overflow=hidden;rotatable=0;points=[[0,0.5],[1,0.5]];portConstraint=eastwest;html=1;fontSize=11;${FONT}" vertex="1" parent="${n.id}"><mxGeometry y="${HEAD + i * ROW}" width="${n.w}" height="${ROW}" as="geometry"/></mxCell>`)
    })
  }
  fks.forEach((f, i) => {
    const target = pks.find((p) => p.t === f.rt)?.c
    cells.push(`        <mxCell id="fk${i}" value="" style="edgeStyle=entityRelationEdgeStyle;fontSize=10;html=1;endArrow=block;endFill=1;startArrow=oval;startFill=0;startSize=5;endSize=7;strokeColor=#64748b;rounded=1;${FONT}" edge="1" parent="1" source="t_${f.t}_${f.cols[0]}" target="t_${f.rt}_${target}"><mxGeometry relative="1" as="geometry"/></mxCell>`)
  })
  return file([{ name: 'Schema', cells }])
}

writeFileSync(new URL('er-overview.drawio', dir), overview())
writeFileSync(new URL('er-attributes.drawio', dir), attributePages())
const catalog = await readCatalog()
writeFileSync(new URL('schema.drawio', dir), schema(catalog))
console.log(`[diagrams] wrote docs/schema/diagrams/: er-overview.drawio, er-attributes.drawio (${new Set(entities.map((e) => e.group)).size} pages), schema.drawio (${catalog.tables.length} tables, ${catalog.fks.length} foreign keys)`)
