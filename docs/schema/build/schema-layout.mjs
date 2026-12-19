// schema-layout.mjs — Elmasri & Navathe Figure 7.2 (Cairo University DBMS lecture) relational schema layout.
//
// Exact lecture/textbook conventions:
//   - Bold UPPERCASE relation name left-aligned above each horizontal row
//   - Adjacent light-grey (#e5e5e5) rectangular boxes with crisp 1px black borders
//   - Primary Keys underlined in black (same grey cell fill as regular attributes)
//   - Sharp 90-degree black Foreign Key arrows exiting the bottom of each FK cell,
//     routing cleanly to the right of the intervening tables on individual non-overlapping
//     vertical rails, then turning left below the target table and pointing UP into the
//     bottom edge of the referenced Primary Key cell (zero fan-out / fan-in crossings).
//   - Self-referencing FKs (e.g. badges.prerequisite_badge_id -> badges.badge_id) make a
//     direct U-turn underneath their own row, just like EMPLOYEE.Super_ssn -> EMPLOYEE.Ssn.
//
// Can be imported by drawio.mjs (`buildRelationalSchema(catalog)`) or run directly:
//   node docs/schema/build/schema-layout.mjs

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FONT = 'fontFamily=Helvetica;'
const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

// Exact 1..40 logical order from docs/schema/TechSync_Schema_Functionality_Report.md §3.12
const TABLE_ORDER = [
  'users',
  'customers',
  'technicians',
  'companies',
  'staff',
  'technician_skills',
  'technician_qualifications',
  'family_links',
  'staff_manages_user',
  'assets',
  'vehicles',
  'household_assets',
  'categories',
  'services',
  'parts',
  'company_parts',
  'technician_slots',
  'service_requests',
  'request_events',
  'bids',
  'orders',
  'order_items',
  'payments',
  'invoices',
  'tiers',
  'badges',
  'user_badges',
  'point_rules',
  'points_ledger',
  'challenges',
  'user_challenges',
  'rewards',
  'redemptions',
  'reviews',
  'chat_sessions',
  'messages',
  'support_tickets',
  'disputes',
  'audit_logs',
  'notifications',
]

const TABLE_X = 40
const CELL_H = 28
const TITLE_H = 22
const LANE_STEP = 9
const RAIL_STEP = 10
const RAIL_PAD = 24
const ARROW_SLOT = 8

function baseCellWidth(colName) {
  return Math.max(76, Math.ceil(String(colName).length * 7.2) + 22)
}

/**
 * Build the draw.io `<mxfile>` XML in Elmasri & Navathe Figure 7.2 style.
 * @param {{ tables: string[], cols: {table_name: string, column_name: string}[], pks: {t: string, c: string}[], fks: {t: string, cols: string[], rt: string}[] }} catalog
 */
export function buildRelationalSchema({ tables, cols, pks, fks }) {
  const orderMap = new Map(TABLE_ORDER.map((t, i) => [t, i]))
  const orderedTables = [...tables].sort((a, b) => {
    const ia = orderMap.has(a) ? orderMap.get(a) : 999
    const ib = orderMap.has(b) ? orderMap.get(b) : 999
    return ia !== ib ? ia - ib : a.localeCompare(b)
  })

  const rowIndex = new Map(orderedTables.map((t, i) => [t, i]))
  const pkSet = new Set(pks.map((p) => `${p.t}.${p.c}`))

  // Resolve each FK to (srcTable, srcCol, tgtTable, tgtCol)
  const resolvedFks = fks.map((f, idx) => {
    const targetCol = pks.find((p) => p.t === f.rt)?.c
    return {
      id: `fk${idx}`,
      srcTable: f.t,
      srcCol: f.cols[0],
      tgtTable: f.rt,
      tgtCol: targetCol,
      isSelf: f.t === f.rt,
    }
  })

  // Count incoming arrows per target (table.col) so PK cells widen gracefully when many arrows arrive
  const incomingByTargetKey = new Map()
  const incomingByTable = new Map(orderedTables.map((t) => [t, []]))
  const outgoingByTable = new Map(orderedTables.map((t) => [t, []]))

  for (const fk of resolvedFks) {
    const tKey = `${fk.tgtTable}.${fk.tgtCol}`
    incomingByTargetKey.set(tKey, (incomingByTargetKey.get(tKey) ?? 0) + 1)
    incomingByTable.get(fk.tgtTable)?.push(fk)
    outgoingByTable.get(fk.srcTable)?.push(fk)
  }

  // First pass: place all 40 table rows and compute exact cell rectangles
  const cells = []
  const cellGeom = new Map() // "table.col" -> { id, x, y, w, h }
  const tableRightX = new Map() // table -> rightmost X of its row
  const tableBottomY = new Map() // table -> bottom Y of its attribute row
  const tableInLaneStartY = new Map()
  const tableOutLaneStartY = new Map()

  let curY = 30
  for (const t of orderedTables) {
    const tCols = cols.filter((c) => c.table_name === t)
    const titleY = curY
    const attrY = titleY + TITLE_H
    const attrBottom = attrY + CELL_H
    tableBottomY.set(t, attrBottom)

    // Bold UPPERCASE relation name directly above the left edge (Figure 7.2 style)
    const upperName = t.toUpperCase()
    const titleW = Math.max(140, Math.ceil(upperName.length * 8.6) + 16)
    cells.push(
      `        <mxCell id="lbl_${t}" value="${esc(upperName)}" style="text;html=1;strokeColor=none;fillColor=none;align=left;verticalAlign=bottom;fontStyle=1;fontSize=12;fontColor=#000000;spacingLeft=1;spacingBottom=2;${FONT}" vertex="1" parent="1"><mxGeometry x="${TABLE_X}" y="${titleY}" width="${titleW}" height="${TITLE_H}" as="geometry"/></mxCell>`,
    )

    // Horizontal row of light-grey attribute boxes with crisp 1px black borders
    let curX = TABLE_X
    for (const c of tCols) {
      const colName = c.column_name
      const key = `${t}.${colName}`
      const isPk = pkSet.has(key)
      const inCount = incomingByTargetKey.get(key) ?? 0
      const minForArrows = inCount > 1 ? inCount * ARROW_SLOT + 18 : 0
      const w = Math.max(baseCellWidth(colName), minForArrows)
      const id = `t_${t}_${colName}`

      const label = isPk ? `<u>${esc(colName)}</u>` : esc(colName)
      const style = `rounded=0;whiteSpace=nowrap;html=1;fillColor=#e5e5e5;strokeColor=#000000;strokeWidth=1;align=center;verticalAlign=middle;fontSize=11;fontColor=#000000;${FONT}`

      cells.push(
        `        <mxCell id="${id}" value="${esc(label)}" style="${style}" vertex="1" parent="1"><mxGeometry x="${curX}" y="${attrY}" width="${w}" height="${CELL_H}" as="geometry"/></mxCell>`,
      )
      cellGeom.set(key, { id, x: curX, y: attrY, w, h: CELL_H })
      curX += w
    }
    tableRightX.set(t, curX)

    // Reserve corridor below this table:
    //   1. Incoming approach lanes (arrows pointing UP into this table's PK)
    //   2. Outgoing exit lanes (non-self FKs exiting this table and going RIGHT)
    const inCount = incomingByTable.get(t)?.length ?? 0
    const outNonSelfCount = (outgoingByTable.get(t) ?? []).filter((f) => !f.isSelf).length

    const inStart = attrBottom + 12
    tableInLaneStartY.set(t, inStart)

    const outStart = inCount > 0 ? inStart + inCount * LANE_STEP + 6 : attrBottom + 12
    tableOutLaneStartY.set(t, outStart)

    const totalLanes = inCount + outNonSelfCount
    const corridorH =
      totalLanes === 0
        ? 24
        : 12 + totalLanes * LANE_STEP + (inCount > 0 && outNonSelfCount > 0 ? 6 : 0) + 14

    curY = attrBottom + corridorH
  }

  // Assign outgoing exit lane Y for every non-self FK (sorted right-to-left so ZERO exit crossings)
  const fkExitY = new Map()
  for (const t of orderedTables) {
    const outNonSelf = (outgoingByTable.get(t) ?? []).filter((f) => !f.isSelf)
    outNonSelf.sort((a, b) => {
      const ga = cellGeom.get(`${a.srcTable}.${a.srcCol}`)
      const gb = cellGeom.get(`${b.srcTable}.${b.srcCol}`)
      return (gb?.x ?? 0) - (ga?.x ?? 0)
    })
    const startY = tableOutLaneStartY.get(t)
    outNonSelf.forEach((fk, idx) => {
      fkExitY.set(fk.id, startY + idx * LANE_STEP)
    })
  }

  // Compute non-overlapping right-side vertical rail X for every non-self FK.
  // Each arrow clears all tables strictly between tgtRow and srcRow (plus srcRow itself,
  // and tgtRow itself only when going downward past tgtRow).
  const nonSelfFks = resolvedFks.filter((f) => !f.isSelf)

  // First compute the minimum X each FK needs to clear intervening tables
  const fkMinRailX = new Map()
  const fkRowSpan = new Map()
  for (const fk of nonSelfFks) {
    const sIdx = rowIndex.get(fk.srcTable)
    const tIdx = rowIndex.get(fk.tgtTable)
    const lo = Math.min(sIdx, tIdx)
    const hi = Math.max(sIdx, tIdx)
    fkRowSpan.set(fk.id, hi - lo)

    // Intervening tables whose right edge this vertical segment passes beside:
    // - If going UP (sIdx > tIdx): passes beside rows (tIdx + 1) .. sIdx
    // - If going DOWN (sIdx < tIdx): passes beside rows (sIdx + 1) .. tIdx
    // Also must be to the right of the source FK column center!
    const sg = cellGeom.get(`${fk.srcTable}.${fk.srcCol}`)
    let minX = (sg ? sg.x + sg.w / 2 : TABLE_X) + RAIL_PAD
    const passFrom = sIdx > tIdx ? tIdx + 1 : sIdx + 1
    const passTo = sIdx > tIdx ? sIdx : tIdx
    for (let r = passFrom; r <= passTo; r++) {
      const rx = tableRightX.get(orderedTables[r]) ?? TABLE_X
      if (rx + RAIL_PAD > minX) minX = rx + RAIL_PAD
    }
    // Snap up to RAIL_STEP grid
    fkMinRailX.set(fk.id, Math.ceil(minX / RAIL_STEP) * RAIL_STEP)
  }

  // Sort non-self FKs: shorter spans placed first (closer to the tables, like Figure 7.2!),
  // longer spans placed further right.
  const sortedForRails = [...nonSelfFks].sort(
    (a, b) =>
      fkRowSpan.get(a.id) - fkRowSpan.get(b.id) ||
      fkMinRailX.get(a.id) - fkMinRailX.get(b.id) ||
      rowIndex.get(a.tgtTable) - rowIndex.get(b.tgtTable) ||
      rowIndex.get(a.srcTable) - rowIndex.get(b.srcTable),
  )

  // Track occupied Y-intervals per vertical rail X (using exact row-level conservative Y bounds)
  const occupiedByX = new Map() // x -> Array<[yLo, yHi]>
  const fkRailX = new Map()

  for (const fk of sortedForRails) {
    const y1 = fkExitY.get(fk.id)
    const y2 = tableInLaneStartY.get(fk.tgtTable) + (incomingByTable.get(fk.tgtTable)?.length ?? 1) * LANE_STEP
    const segLo = Math.min(y1, y2) - 4
    const segHi = Math.max(y1, y2) + 4

    let x = fkMinRailX.get(fk.id)
    while (true) {
      const segs = occupiedByX.get(x)
      const clashes = segs && segs.some(([a, b]) => !(segHi < a || segLo > b))
      if (!clashes) break
      x += RAIL_STEP
    }
    if (!occupiedByX.has(x)) occupiedByX.set(x, [])
    occupiedByX.get(x).push([segLo, segHi])
    fkRailX.set(fk.id, x)
  }

  // Assign incoming approach lane Y and entryX on the bottom edge of each target PK cell.
  // Order incoming arrows by railX ASC (self-FKs first, as they sit right under the row!):
  //   - Smallest railX (innermost) gets TOPMOST approach lane and RIGHTMOST entryX on the PK box
  //   - Largest railX (outermost) gets BOTTOMMOST approach lane and LEFTMOST entryX on the PK box
  // This guarantees ZERO crossings at the arrowhead fan-in (exact Figure 7.2 pattern!).
  const fkApproachY = new Map()
  const fkEntryRelX = new Map()

  for (const t of orderedTables) {
    const inc = incomingByTable.get(t) ?? []
    if (inc.length === 0) continue

    inc.sort((a, b) => {
      if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1
      return (fkRailX.get(a.id) ?? 0) - (fkRailX.get(b.id) ?? 0)
    })

    const startY = tableInLaneStartY.get(t)
    const n = inc.length
    inc.forEach((fk, idx) => {
      fkApproachY.set(fk.id, startY + idx * LANE_STEP)
      // Spread entryX cleanly across [0.14 .. 0.86] from RIGHT to LEFT as idx increases
      const rel = n === 1 ? 0.5 : 0.86 - (idx / (n - 1)) * 0.72
      fkEntryRelX.set(fk.id, Number(rel.toFixed(3)))
    })
  }

  // Emit all 67 FK edges with sharp 90-degree black lines (Figure 7.2 style)
  for (const fk of resolvedFks) {
    const sg = cellGeom.get(`${fk.srcTable}.${fk.srcCol}`)
    const tg = cellGeom.get(`${fk.tgtTable}.${fk.tgtCol}`)
    if (!sg || !tg) continue

    const entryRel = fkEntryRelX.get(fk.id) ?? 0.5
    const entryAbsX = Math.round(tg.x + tg.w * entryRel)
    const startAbsX = Math.round(sg.x + sg.w / 2)
    const approachY = Math.round(fkApproachY.get(fk.id))

    const style = `edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;exitX=0.5;exitY=1;exitDx=0;exitDy=0;entryX=${entryRel};entryY=1;entryDx=0;entryDy=0;startArrow=none;endArrow=block;endFill=1;endSize=6;strokeColor=#000000;strokeWidth=1;${FONT}`

    if (fk.isSelf) {
      // Direct U-turn underneath the row (like EMPLOYEE.Super_ssn -> EMPLOYEE.Ssn)
      cells.push(
        `        <mxCell id="${fk.id}" value="" style="${style}" edge="1" parent="1" source="${sg.id}" target="${tg.id}"><mxGeometry relative="1" as="geometry"><Array as="points"><mxPoint x="${startAbsX}" y="${approachY}"/><mxPoint x="${entryAbsX}" y="${approachY}"/></Array></mxGeometry></mxCell>`,
      )
    } else {
      const exitY = Math.round(fkExitY.get(fk.id))
      const railX = Math.round(fkRailX.get(fk.id))
      cells.push(
        `        <mxCell id="${fk.id}" value="" style="${style}" edge="1" parent="1" source="${sg.id}" target="${tg.id}"><mxGeometry relative="1" as="geometry"><Array as="points"><mxPoint x="${startAbsX}" y="${exitY}"/><mxPoint x="${railX}" y="${exitY}"/><mxPoint x="${railX}" y="${approachY}"/><mxPoint x="${entryAbsX}" y="${approachY}"/></Array></mxGeometry></mxCell>`,
      )
    }
  }

  return `<mxfile host="TechSync schema:diagrams">
  <diagram id="p0" name="Schema">
    <mxGraphModel dx="1600" dy="1000" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="0" pageScale="1" math="0" shadow="0">
      <root>
        <mxCell id="0"/>
        <mxCell id="1" parent="0"/>
${cells.join('\n')}
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>
`
}

/**
 * Parse tables, columns, PKs, and FKs directly from an existing schema.drawio
 * (supports both the old swimlane format and the horizontal-row format).
 */
function parseFromExistingDrawio(xml) {
  const tables = []
  const cols = []
  const pks = []
  const fks = []
  const idToTableCol = new Map()

  const swimlanes = [...xml.matchAll(/<mxCell id="t_([^"]+)" value="([^"]+)" style="swimlane/g)]
  if (swimlanes.length > 0) {
    for (const m of swimlanes) tables.push(m[2])
    const colMatches = [
      ...xml.matchAll(/<mxCell id="t_([^"]+)" value="([^"]+)" style="text;[^"]*" vertex="1" parent="t_([^"]+)"/g),
    ]
    for (const m of colMatches) {
      const fullId = `t_${m[1]}`
      const rawVal = m[2]
      const tableName = m[3]
      const colName = m[1].slice(tableName.length + 1)
      cols.push({ table_name: tableName, column_name: colName })
      idToTableCol.set(fullId, { t: tableName, c: colName })
      if (rawVal.includes('&lt;u&gt;') || rawVal.includes('PK')) pks.push({ t: tableName, c: colName })
    }
  } else {
    // Parse horizontal-row format (lbl_<table> + t_<table>_<col>)
    const lbls = [...xml.matchAll(/<mxCell id="lbl_([^"]+)"/g)]
    for (const m of lbls) tables.push(m[1])
    // Sort table names longest-first for unambiguous prefix matching of id="t_<table>_<col>"
    const byLen = [...tables].sort((a, b) => b.length - a.length)
    const colMatches = [...xml.matchAll(/<mxCell id="(t_[^"]+)" value="([^"]+)" style="rounded=0;[^"]*" vertex="1"/g)]
    for (const m of colMatches) {
      const fullId = m[1]
      const rawVal = m[2]
      const rest = fullId.slice(2)
      const tableName = byLen.find((t) => rest.startsWith(`${t}_`))
      if (!tableName) continue
      const colName = rest.slice(tableName.length + 1)
      cols.push({ table_name: tableName, column_name: colName })
      idToTableCol.set(fullId, { t: tableName, c: colName })
      if (rawVal.includes('&lt;u&gt;')) pks.push({ t: tableName, c: colName })
    }
  }

  const edgeMatches = [...xml.matchAll(/<mxCell id="fk\d+"[^>]+source="([^"]+)" target="([^"]+)"/g)]
  for (const m of edgeMatches) {
    const src = idToTableCol.get(m[1])
    const tgt = idToTableCol.get(m[2])
    if (src && tgt) fks.push({ t: src.t, cols: [src.c], rt: tgt.t })
  }

  return { tables, cols, pks, fks }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL('../../../', import.meta.url)
  const schemaPath = new URL('docs/schema/diagrams/schema.drawio', root)
  const xml = readFileSync(schemaPath, 'utf8')
  const catalog = parseFromExistingDrawio(xml)
  if (catalog.tables.length !== 40) {
    throw new Error(`Expected 40 tables from schema.drawio, found ${catalog.tables.length}`)
  }
  const out = buildRelationalSchema(catalog)
  writeFileSync(schemaPath, out)
  console.log(
    `[schema-layout] wrote Figure 7.2 Elmasri & Navathe schema.drawio (${catalog.tables.length} tables, ${catalog.cols.length} columns, ${catalog.fks.length} FKs)`,
  )
}
