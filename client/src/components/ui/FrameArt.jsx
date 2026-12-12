import { useId, useLayoutEffect, useRef, useState } from 'react'
import { gearPath } from '../../lib/shapes.js'
import { Piece } from './Shapes.jsx'

// Long frames (DECISIONS D-056), after Moaz's "Flexbox long ones horizontally / vertically" sheets: a box of any
// size drawn as a workshop object. Unlike the fixed-ratio shapes (D-050), the drawing is recomputed in pixels at
// the box's measured size, so it never warps and the box still grows with its content (tables, forms, lists).
// Fixed parts (a bolt's head, a clip, a handle) keep their size; long parts (threads, rollers, ticks) repeat.
//
// Use: <section className={`${frame.bolt} p-6`}><FrameArt kind="bolt" />…</section>  (frame from ./frame.js)
// The host's border (styles/index.css, .frame-*) is transparent and reserves the room the fixed parts need;
// FrameArt sits behind the content and paints over the whole border box. Outline, fill and gradient work as in
// the shapes (outline under fill, gradient at its `textSafe` strength); every moving part is one group (D-054).

const M = 2.5 // half the outline's width, so the stroke stays inside the box
const n1 = (v) => Math.round(v * 10) / 10
const poly = (pts) => `M${pts.map(([x, y]) => `${n1(x)} ${n1(y)}`).join(' L')} Z`
const rrect = (x1, y1, x2, y2, r) =>
  `M${n1(x1 + r)} ${n1(y1)} H${n1(x2 - r)} A${r} ${r} 0 0 1 ${n1(x2)} ${n1(y1 + r)} V${n1(y2 - r)} A${r} ${r} 0 0 1 ${n1(x2 - r)} ${n1(y2)} ` +
  `H${n1(x1 + r)} A${r} ${r} 0 0 1 ${n1(x1)} ${n1(y2 - r)} V${n1(y1 + r)} A${r} ${r} 0 0 1 ${n1(x1 + r)} ${n1(y1)} Z`
const hex = (cx, cy, r) => poly(Array.from({ length: 6 }, (_, i) => [cx + r * Math.cos((Math.PI / 3) * i), cy + r * Math.sin((Math.PI / 3) * i)]))
const range = (from, to, step) => {
  const out = []
  for (let v = from; v <= to; v += step) out.push(v)
  return out
}

// Each kind draws itself at w × h px. tint: the default gradient pair (styles/gradients.js).
const KINDS = {
  // Hex-notched modular track: two full-height end modules joined by a slimmer middle with chamfered steps;
  // a hex rivet on each end turns slowly.
  track: {
    tint: { light: 'glacier', dark: 'moonlit' },
    draw: ({ w, h, tint }) => {
      const L = M, R = w - M, T = M, B = h - M
      const c = 14, d = 7, E = Math.min(150, Math.max(44, w * 0.18))
      const body = poly([[L + c, T], [L + E, T], [L + E + d, T + d], [R - E - d, T + d], [R - E, T], [R - c, T], [R, T + c], [R, B - c], [R - c, B], [R - E, B], [R - E - d, B - d], [L + E + d, B - d], [L + E, B], [L + c, B], [L, B - c], [L, T + c]])
      return (
        <>
          <Piece tint={tint} w={w} h={h}><path d={body} /></Piece>
          <g className="shape-detail">
            <path d={`M${n1(L + E + d)} ${T + d} v10 M${n1(R - E - d)} ${T + d} v10 M${n1(L + E + d)} ${B - d} v-10 M${n1(R - E - d)} ${B - d} v-10`} />
            {h > 44 && <path className="solid rivet-turn" d={hex(L + 10, h / 2, 5)} />}
            {h > 44 && <path className="solid rivet-turn is-reverse" d={hex(R - 10, h / 2, 5)} />}
          </g>
        </>
      )
    },
  },

  // Conveyor: a chamfered deck with a belt along the bottom; the rollers spin and the belt runs.
  conveyor: {
    tint: { light: 'shore', dark: 'clearsky' },
    draw: ({ w, h, tint }) => {
      const L = M, R = w - M, T = M, B = h - M
      const c = 12
      const body = poly([[L + c, T], [R - c, T], [R, T + c], [R, B - c], [R - c, B], [L + c, B], [L, B - c], [L, T + c]])
      const rollers = range(L + 30, R - 30, 26)
      return (
        <>
          <Piece tint={tint} w={w} h={h}><path d={body} /></Piece>
          <g className="shape-detail">
            <path className="solid" d={rrect(L + 16, B - 25, R - 16, B - 9, 8)} />
            {rollers.map((x) => (
              <g key={x} className="roller-turn"><circle cx={n1(x)} cy={B - 17} r="5" /><path d={`M${n1(x - 5)} ${B - 17} h10`} /></g>
            ))}
            <path className="belt-run" d={`M${L + 22} ${B - 25} H${n1(R - 22)}`} />
          </g>
        </>
      )
    },
  },

  // Toolbox: a carry handle on top (it lifts now and then), latches across the lid's edge, corner brackets.
  toolbox: {
    tint: { light: 'meadow', dark: 'aurora' },
    draw: ({ w, h, tint }) => {
      const L = M, R = w - M, T = M, B = h - M
      const top = T + 22, cx = w / 2, hw = Math.min(150, Math.max(84, w * 0.28)) / 2
      const handle = `M${n1(cx - hw)} ${top + 8} V${T + 8} Q${n1(cx - hw)} ${T} ${n1(cx - hw + 8)} ${T} H${n1(cx + hw - 8)} Q${n1(cx + hw)} ${T} ${n1(cx + hw)} ${T + 8} V${top + 8} H${n1(cx + hw - 10)} V${T + 12} H${n1(cx - hw + 10)} V${top + 8} Z`
      const lx = Math.max(L + 30, w * 0.2)
      const k = 7, a = 15 // bracket inset and arm length
      return (
        <>
          <Piece className="handle-lift" w={w} h={h}><path d={handle} /></Piece>
          <Piece tint={tint} w={w} h={h}><path d={rrect(L, top, R, B, 14)} /></Piece>
          <g className="shape-detail">
            <rect className="solid" x={n1(lx - 7)} y={top - 6} width="14" height="18" rx="3" />
            <rect className="solid" x={n1(w - lx - 7)} y={top - 6} width="14" height="18" rx="3" />
            <path d={`M${L + k} ${top + k + a} V${top + k} H${L + k + a} M${R - k - a} ${top + k} H${R - k} V${top + k + a} M${R - k} ${B - k - a} V${B - k} H${R - k - a} M${L + k + a} ${B - k} H${L + k} V${B - k - a}`} />
          </g>
        </>
      )
    },
  },

  // Service clipboard: a ticket with notched sides and a scalloped tear-off edge, held by a clip whose wire swings.
  clipboard: {
    tint: { light: 'parchment', dark: 'royal' },
    draw: ({ w, h, tint }) => {
      const L = M, R = w - M, T = M, B = h - M
      const Tb = T + 22, r = 14, n = 9, s = 5, cx = w / 2
      const ny = Tb + (B - Tb) / 2
      const notch = B - Tb > 2 * (r + n) + 24
      let d = `M${L + r} ${Tb} H${n1(R - r)} A${r} ${r} 0 0 1 ${n1(R)} ${Tb + r}`
      if (notch) d += ` V${n1(ny - n)} A${n} ${n} 0 0 0 ${n1(R)} ${n1(ny + n)}`
      d += ` V${n1(B - r)} A${r} ${r} 0 0 1 ${n1(R - r)} ${n1(B)}`
      const span = R - L - 2 * r
      const k = Math.max(1, Math.round(span / 24))
      for (let i = 0; i < k; i++) {
        const mid = R - r - (span / k) * (i + 0.5)
        d += ` H${n1(mid + s)} A${s} ${s} 0 0 0 ${n1(mid - s)} ${n1(B)}`
      }
      d += ` H${L + r} A${r} ${r} 0 0 1 ${L} ${n1(B - r)}`
      if (notch) d += ` V${n1(ny + n)} A${n} ${n} 0 0 0 ${L} ${n1(ny - n)}`
      d += ` V${Tb + r} A${r} ${r} 0 0 1 ${L + r} ${Tb} Z`
      const cw = Math.min(84, Math.max(56, w * 0.3)) / 2
      return (
        <>
          <Piece tint={tint} w={w} h={h}><path d={d} /></Piece>
          <g className="shape-detail"><path className="tear-line" d={`M${L + 16} ${n1(B - 11)} H${n1(R - 16)}`} /></g>
          <g className="clip-swing" style={{ transformOrigin: `${n1(cx)}px ${T + 20}px` }}>
            <path className="frame-wire" d={`M${n1(cx - 16)} ${T + 20} C${n1(cx - 16)} ${T - 6} ${n1(cx + 16)} ${T - 6} ${n1(cx + 16)} ${T + 20}`} />
          </g>
          <Piece w={w} h={h}><path d={rrect(cx - cw, T + 13, cx + cw, Tb + 14, 6)} /></Piece>
        </>
      )
    },
  },

  // Threaded bolt: a hex head holding the title, a shank whose threads screw upward, a chamfered tip.
  bolt: {
    tint: { light: 'shore', dark: 'oceanic' },
    draw: ({ w, h, tint, id }) => {
      const L = M, R = w - M, T = M, B = h - M
      const Hh = 58, S = 22, p = 20, c = 12
      const head = poly([[L + c, T], [R - c, T], [R, T + c], [R, T + Hh - c], [R - c, T + Hh], [L + c, T + Hh], [L, T + Hh - c], [L, T + c]])
      const shank = poly([[L + S, T + Hh - 4], [R - S, T + Hh - 4], [R - S, B - 16], [R - S - 14, B], [L + S + 14, B], [L + S, B - 16]])
      const y0 = T + Hh + 4, y1 = B - 18
      const teeth = y1 - y0 > 24 ? range(y0, y1 + p, p) : []
      const clip = `thread-${id}`
      return (
        <>
          <Piece tint={tint} w={w} h={h}><path d={shank} /><path d={head} /></Piece>
          <g className="shape-detail">
            <path d={`M${L + 16} ${T + 8} V${T + Hh - 8} M${R - 16} ${T + 8} V${T + Hh - 8}`} />
            <defs><clipPath id={clip}><rect x="0" y={y0} width={w} height={Math.max(0, y1 - y0)} /></clipPath></defs>
            <g clipPath={`url(#${clip})`}>
              <g className="thread-run">
                {teeth.map((y) => (
                  <g key={y}>
                    <path className="solid" d={`M${L + S} ${y} L${L + S - 6} ${y + 5} L${L + S} ${y + 10} Z M${R - S} ${y} L${R - S + 6} ${y + 5} L${R - S} ${y + 10} Z`} />
                    <path d={`M${L + S} ${y + 10} L${L + S + 10} ${y + 4} M${R - S} ${y + 10} L${R - S - 10} ${y + 4}`} />
                  </g>
                ))}
              </g>
            </g>
          </g>
        </>
      )
    },
  },

  // Vertical vernier caliper: the beam holds the content, the scale runs down its right edge. The fixed jaw sits
  // at the top; the sliding jaw starts closed against it (flat measuring faces touching) and opens down the scale.
  caliper: {
    tint: { light: 'holo', dark: 'frost' },
    draw: ({ w, h, tint, gutter }) => {
      const L = M, R = w - M, T = M, B = h - M
      const bx = R - Math.max(18, gutter - 24), y0 = T + 42 // the jaws fill the right border, less the scale's room
      const travel = Math.max(0, Math.min(220, B - y0 - 74 - 40))
      const ticks = range(T + 50, B - 36, 8)
      return (
        <>
          <Piece tint={tint} w={w} h={h}>
            <path d={rrect(L, T, bx, B - 16, 10)} />
            <path d={rrect(bx - 46, B - 22, bx - 34, B, 3)} />
            <path d={poly([[bx - 8, T], [R - (R - bx) * 0.45, T], [R, T + 37], [R - 2, T + 42], [bx - 8, T + 42]])} />
          </Piece>
          <g className="shape-detail">
            {ticks.map((y, i) => <path key={y} d={`M${n1(bx)} ${n1(y)} h-${i % 5 ? 6 : 12}`} />)}
          </g>
          <Piece className="caliper-run" style={{ '--travel': `${travel}px` }} tint={tint} w={w} h={h}>
            <path d={rrect(bx - 20, y0 - 2, bx + 6, y0 + 74, 5)} />
            <path d={poly([[bx + 2, y0], [R - 2, y0], [R, y0 + 5], [R - (R - bx) * 0.45, y0 + 42], [bx + 2, y0 + 42]])} />
          </Piece>
        </>
      )
    },
  },

  // Parts bin, front view: a scooped front lip, stacking ribs and feet. Now and then a nut drops into the scoop
  // and bounces (each bin at its own moment, so a grid of bins never moves in step).
  bin: {
    tint: { light: 'skywhite', dark: 'cobalt' },
    draw: ({ w, h, tint, id }) => {
      const L = M, R = w - M, T = M, B = h - M - 5
      const r = 12, cx = w / 2, D = 16, s = w * 0.14, k = w * 0.12, q = w * 0.18
      const body = `M${L} ${T + r} A${r} ${r} 0 0 1 ${L + r} ${T} H${n1(L + s)} C${n1(L + s + k)} ${T} ${n1(cx - q)} ${T + D} ${n1(cx)} ${T + D} ` +
        `C${n1(cx + q)} ${T + D} ${n1(R - s - k)} ${T} ${n1(R - s)} ${T} H${n1(R - r)} A${r} ${r} 0 0 1 ${n1(R)} ${T + r} V${n1(B - r)} ` +
        `A${r} ${r} 0 0 1 ${n1(R - r)} ${n1(B)} H${L + r} A${r} ${r} 0 0 1 ${L} ${n1(B - r)} Z`
      const delay = `${-([...id].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 90) / 10}s`
      return (
        <>
          <Piece w={w} h={h}><path d={rrect(L + 14, B - 4, L + 40, h - M, 3)} /><path d={rrect(R - 40, B - 4, R - 14, h - M, 3)} /></Piece>
          <Piece tint={tint} w={w} h={h}><path d={body} /></Piece>
          <g className="shape-detail">
            <path className="solid" d={rrect(cx - 20, T + D + 4, cx + 20, T + D + 10, 3)} />
            <path d={`M${L + 7} ${T + 14} v14 M${R - 7} ${T + 14} v14`} />
            <path className="solid nut-drop" style={{ animationDelay: delay }} d={hex(cx + w * 0.1, T + D - 2, 5)} />
          </g>
        </>
      )
    },
  },

  // Cog tower: a column with gears along both edges, half showing, turning like clockwork. For time and bookings.
  tower: {
    tint: { light: 'holo', dark: 'midnight' },
    draw: ({ w, h, tint }) => {
      const L = M, R = w - M, T = M, B = h - M
      const g = 22, rg = 20
      const ys = range(T + 46, B - 34, 92)
      return (
        <>
          {ys.map((y, i) => [
            <Piece key={`l${y}`} className={`tower-turn${i % 2 ? ' is-reverse' : ''}`} w={w} h={h}><path d={gearPath(L + g, n1(y), rg, 15, 10)} /></Piece>,
            <Piece key={`r${y}`} className={`tower-turn${i % 2 ? '' : ' is-reverse'}`} w={w} h={h}><path d={gearPath(R - g, n1(y), rg, 15, 10)} /></Piece>,
          ])}
          <Piece tint={tint} w={w} h={h}><path d={rrect(L + g, T, R - g, B, 16)} /></Piece>
        </>
      )
    },
  },

  // Stacked cog tower (the vertical sheet's concept 4): one flattened cog per tier of content, stacked and fused
  // into one silhouette, with small gears turning where two tiers meet. The host marks each tier with
  // data-tier; every cog is sized to its tier's measured box, so the tower grows with its content (unlike a row
  // of round gears, which would need a fixed height, D-057). Without tiers the height is split evenly.
  cogstack: {
    tint: { light: 'glacier', dark: 'clearsky' },
    draw: ({ w, h, tint, tiers }) => {
      const L = M, R = w - M, T = M, B = h - M
      const t = 7, cx = w / 2, rx = (R - L) / 2 - t
      const n = Math.max(1, Math.round((B - T) / 130))
      const boxes = tiers?.length ? tiers : Array.from({ length: n }, (_, i) => [T + ((B - T) / n) * i, (B - T) / n])
      const cog = ([top, height], i) => {
        const first = i === 0, last = i === boxes.length - 1
        const y1 = first ? T + t : top - 8, y2 = last ? B - t : top + height + 8
        const cy = (y1 + y2) / 2, ry = (y2 - y1) / 2
        const teeth = Math.max(14, Math.round((rx + ry) / 9)), steps = teeth * 4
        const pts = Array.from({ length: steps }, (_, k) => {
          const a = (Math.PI * 2 * k) / steps
          const c = Math.cos(a), s = Math.sin(a)
          const e = 0.8 // squarer than an ellipse, so a tier's text has room at its corners
          const y = cy + ry * Math.sign(s) * Math.abs(s) ** e
          // no teeth where a cog meets its neighbour: interlocking teeth would leave small unfilled holes
          const joined = (!first && y < y1 + 24) || (!last && y > y2 - 24)
          const r = !joined && (k % 4 === 1 || k % 4 === 2) ? t : 0 // root, rise, crest, fall
          return [cx + (rx + r) * Math.sign(c) * Math.abs(c) ** e, cy + (ry + r) * Math.sign(s) * Math.abs(s) ** e]
        })
        return poly(pts)
      }
      const joins = boxes.slice(1).map(([top]) => n1(top - 4))
      return (
        <>
          {joins.map((y, i) => [
            <Piece key={`l${y}`} className={`tower-turn${i % 2 ? ' is-reverse' : ''}`} w={w} h={h}><path d={gearPath(L + 12, y, 11, 8, 8)} /></Piece>,
            <Piece key={`r${y}`} className={`tower-turn${i % 2 ? '' : ' is-reverse'}`} w={w} h={h}><path d={gearPath(R - 12, y, 11, 8, 8)} /></Piece>,
          ])}
          <Piece tint={tint} w={w} h={h}>{boxes.map((b, i) => <path key={i} d={cog(b, i)} />)}</Piece>
          <g className="shape-detail">
            {joins.map((y) => <circle key={y} cx={n1(cx)} cy={y + 4} r="2.5" />)}
          </g>
        </>
      )
    },
  },

  // Gear rack under a chart: teeth along the bottom edge run sideways, turning a small pinion.
  rack: {
    tint: { light: 'prism', dark: 'midnight' },
    draw: ({ w, h, tint, id }) => {
      const L = M, R = w - M, T = M, B = h - M
      const c = 12, base = B - 8, p = 16
      const body = poly([[L + c, T], [R - c, T], [R, T + c], [R, base - c], [R - c, base], [L + c, base], [L, base - c], [L, T + c]])
      const clip = `rack-${id}`
      return (
        <>
          <Piece tint={tint} w={w} h={h}><path d={body} /></Piece>
          <g className="shape-detail">
            <defs><clipPath id={clip}><rect x={L + 14} y={base - 2} width={Math.max(0, R - L - 28)} height="12" /></clipPath></defs>
            <g clipPath={`url(#${clip})`}>
              <path className="solid rack-run" d={range(L + 14 - p, R, p).map((x) => `M${n1(x)} ${base} L${n1(x + 3)} ${B} H${n1(x + 9)} L${n1(x + 12)} ${base} Z`).join(' ')} />
            </g>
            <path className="solid rack-gear" d={gearPath(n1(R - 40), base - 12, 12, 9, 8)} />
            <circle cx={n1(R - 40)} cy={base - 12} r="3" />
          </g>
        </>
      )
    },
  },
}

export default function FrameArt({ kind, tint }) {
  const ref = useRef(null)
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const [box, setBox] = useState(null)

  useLayoutEffect(() => {
    const host = ref.current?.parentElement
    if (!host) return undefined
    const read = () => {
      const cs = getComputedStyle(host)
      const t = parseFloat(cs.borderTopWidth) || 0
      // tiers (cogstack): each [data-tier] child's top and height in the drawing's coordinates
      const tiers = [...host.children].filter((el) => el.hasAttribute('data-tier')).map((el) => `${t + el.offsetTop},${el.offsetHeight}`).join(';')
      const next = { w: host.offsetWidth, h: host.offsetHeight, t, l: parseFloat(cs.borderLeftWidth) || 0, r: parseFloat(cs.borderRightWidth) || 0, tiers }
      setBox((b) => (b && ['w', 'h', 't', 'l', 'r', 'tiers'].every((k) => b[k] === next[k]) ? b : next))
    }
    read()
    if (typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(read)
    watch.observe(host)
    return () => watch.disconnect()
  }, [])

  const k = KINDS[kind]
  const ready = box && box.w > 0 && box.h > 0
  return (
    <span ref={ref} aria-hidden="true" className="frame-art" style={ready ? { top: -box.t, left: -box.l, width: box.w, height: box.h } : undefined}>
      {ready && (
        <svg width={box.w} height={box.h} viewBox={`0 0 ${box.w} ${box.h}`}>
          {k.draw({ w: box.w, h: box.h, gutter: box.r, tint: tint ?? k.tint, id, tiers: box.tiers ? box.tiers.split(';').map((x) => x.split(',').map(Number)) : null })}
        </svg>
      )}
    </span>
  )
}
