// er-layout.mjs — the ER overview's layout (D-110): entities on a grid, relationships on the line between their ends.
//
// A force layout (Graphviz) tangles this diagram: 34 entity types, 54 relationship types, a hub (`user`) with a
// third of them. So the entities (and the specialization circles) go on a grid, and a seeded simulated annealing run
// moves them between grid cells to cut crossings, lines that pass through a box, and long lines. Each relationship
// diamond then sits on the straight line between its two entities, so the drawn lines stay straight; the diamond and
// its attributes are nudged into free space. Deterministic: the same model gives the same picture.

const CW = 300, CH = 210         // grid cell, px
const COLS = 9, ROWS = 8         // 72 cells for 36 grid nodes, about the shape of an A3 landscape page

function rng(seed) {             // mulberry32
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const cross = (ax, ay, bx, by, cx, cy, dx, dy) => {
  const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx)
  const d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx)
  const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
  const d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax)
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
}
function distToSeg(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, l = vx * vx + vy * vy
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l)) : 0
  return Math.hypot(px - ax - t * vx, py - ay - t * vy)
}

/**
 * Grid placement of `nodes` (ids) linked by `links` ([a, b, weight]); returns { id → {col, row} }.
 * Units: one row = 1, one column = CW / CH, so distances match the drawn picture.
 */
function placeOnGrid(nodes, links, { seed = 15, restarts = 6, steps = 120000, pinned = {} } = {}) {
  const n = nodes.length, idx = Object.fromEntries(nodes.map((id, i) => [id, i]))
  const segs = links.map(([a, b, w]) => [idx[a], idx[b], w])
  const bySeg = nodes.map(() => [])
  segs.forEach(([a, b], s) => { bySeg[a].push(s); bySeg[b].push(s) })
  const sx = CW / CH
  const X = new Float64Array(n), Y = new Float64Array(n)

  const segCost = (s, other) => {              // the cost one segment owes alone, plus its crossings with `other`
    const [a, b, w] = segs[s]
    const len = Math.hypot(X[a] - X[b], Y[a] - Y[b])
    let c = w * (2 * len + 0.35 * len * len)
    for (let k = 0; k < n; k++) {
      if (k === a || k === b) continue
      if (distToSeg(X[k], Y[k], X[a], Y[a], X[b], Y[b]) < 0.42) c += 60
    }
    for (const t of other) {
      if (t === s) continue
      const [p, q, v] = segs[t]
      if (p === a || p === b || q === a || q === b) continue
      if (cross(X[a], Y[a], X[b], Y[b], X[p], Y[p], X[q], Y[q])) c += 14 * Math.min(w, v)
    }
    return c
  }
  const all = segs.map((_, s) => s)
  const total = () => { let c = 0; for (const s of all) c += segCost(s, all); return c / 1 }
  // Partial cost touched by moving nodes `m`: their segments (all their crossings counted, pairs among them once),
  // and every other segment's "passes through a moved node" penalty.
  const partial = (m) => {
    const mine = [...new Set(m.flatMap((k) => bySeg[k]))]
    const mineSet = new Set(mine)
    let c = 0
    mine.forEach((s, i) => {
      const [a, b, w] = segs[s]
      const len = Math.hypot(X[a] - X[b], Y[a] - Y[b])
      c += w * (2 * len + 0.35 * len * len)
      for (let k = 0; k < n; k++) if (k !== a && k !== b && distToSeg(X[k], Y[k], X[a], Y[a], X[b], Y[b]) < 0.42) c += 60
      for (const t of all) {
        if (t === s || (mineSet.has(t) && mine.indexOf(t) < i)) continue
        const [p, q, v] = segs[t]
        if (p === a || p === b || q === a || q === b) continue
        if (cross(X[a], Y[a], X[b], Y[b], X[p], Y[p], X[q], Y[q])) c += 14 * Math.min(w, v)
      }
    })
    for (const t of all) {
      if (mineSet.has(t)) continue
      const [p, q] = segs[t]
      for (const k of m) if (k !== p && k !== q && distToSeg(X[k], Y[k], X[p], Y[p], X[q], Y[q]) < 0.42) c += 60
    }
    return c
  }

  let best = null, bestCost = Infinity
  for (let r = 0; r < restarts; r++) {
    const rand = rng(seed + r * 7919)
    const cellOf = new Int32Array(n), occ = new Int32Array(COLS * ROWS).fill(-1)
    const free = [...Array(COLS * ROWS).keys()]
    for (let i = 0; i < n; i++) {
      const pin = pinned[nodes[i]]
      const cell = pin ? pin[1] * COLS + pin[0] : free[Math.floor(rand() * free.length)]
      free.splice(free.indexOf(cell), 1)
      cellOf[i] = cell; occ[cell] = i
    }
    const put = (i, cell) => { cellOf[i] = cell; X[i] = (cell % COLS) * sx; Y[i] = Math.floor(cell / COLS) }
    for (let i = 0; i < n; i++) put(i, cellOf[i])
    let cost = total()
    const movable = nodes.map((id, i) => i).filter((i) => !pinned[nodes[i]])
    for (let step = 0; step < steps; step++) {
      const T = 40 * Math.pow(0.02 / 40, step / steps)
      const i = movable[Math.floor(rand() * movable.length)]
      const to = Math.floor(rand() * COLS * ROWS), j = occ[to], from = cellOf[i]
      if (to === from || (j >= 0 && pinned[nodes[j]])) continue
      const m = j >= 0 ? [i, j] : [i]
      const before = partial(m)
      put(i, to); if (j >= 0) put(j, from)
      const delta = partial(m) - before
      if (delta <= 0 || rand() < Math.exp(-delta / T)) {
        occ[to] = i; occ[from] = j; cost += delta
      } else {
        put(i, from); if (j >= 0) put(j, to)
      }
    }
    cost = total()
    if (cost < bestCost) { bestCost = cost; best = Array.from(cellOf) }
  }
  const at = {}
  nodes.forEach((id, i) => { at[id] = { col: best[i] % COLS, row: Math.floor(best[i] / COLS) } })
  return { at, cost: bestCost }
}

/** Drop empty grid rows and columns, then convert cells to pixel centres. */
function toPixels(at) {
  const cols = [...new Set(Object.values(at).map((p) => p.col))].sort((a, b) => a - b)
  const rows = [...new Set(Object.values(at).map((p) => p.row))].sort((a, b) => a - b)
  const out = {}
  for (const [id, p] of Object.entries(at)) out[id] = { x: 120 + cols.indexOf(p.col) * CW, y: 80 + rows.indexOf(p.row) * CH }
  return out
}

const overlaps = (a, b, pad = 10) =>
  Math.abs(a.x - b.x) * 2 < a.w + b.w + 2 * pad && Math.abs(a.y - b.y) * 2 < a.h + b.h + 2 * pad
function segHitsBox(ax, ay, bx, by, r, pad = 4) {
  const x0 = r.x - r.w / 2 - pad, x1 = r.x + r.w / 2 + pad, y0 = r.y - r.h / 2 - pad, y1 = r.y + r.h / 2 + pad
  const inside = (x, y) => x > x0 && x < x1 && y > y0 && y < y1
  if (inside(ax, ay) || inside(bx, by)) return true
  return cross(ax, ay, bx, by, x0, y0, x1, y0) || cross(ax, ay, bx, by, x1, y0, x1, y1) ||
    cross(ax, ay, bx, by, x1, y1, x0, y1) || cross(ax, ay, bx, by, x0, y1, x0, y0)
}

/**
 * Lay out the overview. `grid`: [{id, w, h}] entities and specialization circles. `rels`: [{id, w, h, ends: [ids],
 * attrs: [{id, w, h}]}] diamonds (ends has one id twice for a recursive relationship). `links`: [[a, b]] lines
 * between grid nodes (associative entities, specializations). Returns { id → {x, y} } top-left corners, and for
 * recursive relationships the side of the entity they sit on.
 */
export function layoutOverview(grid, rels, links, opts) {
  const weight = new Map()
  const add = (a, b) => { const k = [a, b].sort().join('\u0000'); weight.set(k, (weight.get(k) ?? 0) + 1) }
  for (const r of rels) if (r.ends[0] !== r.ends[1]) add(r.ends[0], r.ends[1])
  for (const [a, b] of links) add(a, b)
  const pairs = [...weight].map(([k, w]) => [...k.split('\u0000'), w])
  const { at: cells, cost } = placeOnGrid(grid.map((g) => g.id), pairs, opts)
  const c = toPixels(cells)

  const box = {}
  for (const g of grid) box[g.id] = { x: c[g.id].x, y: c[g.id].y, w: g.w, h: g.h }
  const lineOf = new Map()                          // owner id → its straight lines [ax, ay, bx, by, endpoint ids]
  links.forEach(([a, b], i) => lineOf.set(`link${i}`, [[box[a].x, box[a].y, box[b].x, box[b].y, [a, b]]]))
  // A box is free when it overlaps no other box and no line it is not an end of; its own lines (to `ends`) must not
  // pass through any box other than their two ends.
  const clashes = (id, cand, ends, limit = Infinity) => {
    let n = 0
    for (const [k, q] of Object.entries(box)) if (k !== id && overlaps(cand, q)) { n += 3; if (n >= limit) return n }
    for (const [k, ls] of lineOf) {
      if (k === id) continue
      for (const [ax, ay, bx, by, own] of ls) if (!own.includes(id) && segHitsBox(ax, ay, bx, by, cand, 3)) { n++; if (n >= limit) return n }
    }
    for (const e of ends) {
      const E = box[e]
      for (const [k, q] of Object.entries(box)) if (k !== id && k !== e && segHitsBox(cand.x, cand.y, E.x, E.y, q, 2)) { n++; if (n >= limit) return n }
    }
    return n
  }
  // The first candidate with no clash, else the one with the fewest.
  const choose = (id, cands, ends) => {
    let best = cands[0], fewest = Infinity
    for (const p of cands) {
      const n = clashes(id, p, ends, fewest)
      if (n === 0) return p
      if (n < fewest) { fewest = n; best = p }
    }
    return best
  }
  const setLines = (id, ends) => lineOf.set(id, [...new Set(ends)].map((e) => [box[id].x, box[id].y, box[e].x, box[e].y, [id, e]]))

  const seen = new Map(), side = {}, fanOf = {}
  for (const r of rels) if (r.ends[0] !== r.ends[1]) {
    const k = [...r.ends].sort().join('\u0000'), nth = seen.get(k) ?? 0
    seen.set(k, nth + 1); fanOf[r.id] = nth === 0 ? 0 : (nth % 2 ? 1 : -1) * Math.ceil(nth / 2) * 70
  }
  function placeRel(r) {
    const [e1, e2] = r.ends, A = box[e1], B = box[e2]
    const cands = []
    if (e1 === e2) {
      for (const d of [0, 30, 60, 100])
        for (const [sx, sy, s] of [[1, 0, 'right'], [-1, 0, 'left'], [0, 1, 'bottom'], [0, -1, 'top']])
          cands.push({ x: A.x + sx * (A.w / 2 + r.w / 2 + 50 + d), y: A.y + sy * (A.h / 2 + r.h / 2 + 45 + d), s })
    } else {
      const len = Math.hypot(B.x - A.x, B.y - A.y), nx = -(B.y - A.y) / len, ny = (B.x - A.x) / len
      for (const off of [0, 30, -30, 60, -60, 95, -95, 130, -130, 170, -170])
        for (const t of [0.5, 0.42, 0.58, 0.34, 0.66, 0.27, 0.73, 0.2, 0.8])
          cands.push({ x: A.x + (B.x - A.x) * t + nx * (fanOf[r.id] + off), y: A.y + (B.y - A.y) * t + ny * (fanOf[r.id] + off) })
    }
    delete box[r.id]; lineOf.delete(r.id)
    const pick = choose(r.id, cands.map((p) => ({ ...p, w: r.w, h: r.h })), r.ends)
    box[r.id] = { x: pick.x, y: pick.y, w: r.w, h: r.h }
    if (pick.s) side[r.id] = pick.s
    setLines(r.id, r.ends)
  }
  function placeAttr(r, a) {
    const D = box[r.id]
    delete box[a.id]; lineOf.delete(a.id)
    const cands = []
    for (const rad of [60, 80, 105, 135, 170, 210, 260, 320])
      for (let k = 0; k < 36; k++) {
        const ang = (k / 36) * 2 * Math.PI
        cands.push({ x: D.x + Math.cos(ang) * (rad + a.w / 3), y: D.y + Math.sin(ang) * rad * 0.7, w: a.w, h: a.h })
      }
    box[a.id] = choose(a.id, cands, [r.id])
    setLines(a.id, [r.id])
  }
  // First pass in order of need (relationships with attributes first), then passes that re-place every diamond and
  // oval against all the lines, which the first pass could not see yet.
  const order = [...rels].sort((a, b) => b.attrs.length - a.attrs.length)
  for (let pass = 0; pass < 4; pass++) {
    for (const r of order) placeRel(r)
    for (const r of order) for (const a of r.attrs) placeAttr(r, a)
  }
  const out = {}
  for (const [id, b] of Object.entries(box)) out[id] = { x: b.x - b.w / 2, y: b.y - b.h / 2 }
  return { at: out, side, cost }
}
