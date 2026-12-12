import { useId } from 'react'
import { gearPath, starPath } from '../../lib/shapes.js'
import { GRADIENTS } from '../../styles/gradients.js'

// Shape containers (DECISIONS D-050), after Moaz's reference sheets "Flexboxes design" and "Dashboard concepts":
// a card drawn as a workshop object (hex nut, wrench, parcel, truck, cog, clipboard) with its content laid out
// by flexbox inside the object's open area. Each shape keeps a fixed aspect ratio, so the drawing never warps;
// the text scales with the shape's width (container query units, styles/index.css `.shape`).
//
// How the outline is drawn: every solid part is painted twice, first as a thick stroke, then as a fill on top.
// The fill covers the inner half of each stroke, so overlapping parts (a wrench's head and handle) read as one
// outline with no seams. `detail` lines (tape, rings, windows) are drawn last, thinner.
//
// tone: 'accent' (machinist blue), 'brass', or 'steel' colours the outline. Pick by meaning, not for variety (D-050).
// tint: { light, dark } names from styles/gradients.js; the body is filled with that gradient (D-053) at the
// gradient's `textSafe` strength, so the text on top stays readable. Each shape has a default; pass `tint` to change it.

// The gradient fill, drawn once per theme (CSS shows the current one). The gradient spans the whole drawing
// (userSpaceOnUse, following the CSS angle), so a shape made of several parts reads as one gradient.
export function Tint({ tint, w, h, children }) {
  const id = useId().replace(/[^a-z0-9]/gi, '')
  return ['light', 'dark'].map((mode) => {
    const g = GRADIENTS[mode][tint[mode]]
    const a = (g.angle * Math.PI) / 180
    const sin = Math.sin(a)
    const cos = Math.cos(a)
    const half = (Math.abs(w * sin) + Math.abs(h * cos)) / 2
    const gid = `tint-${mode}-${id}`
    return (
      <g key={mode} className={`shape-tint is-${mode}`} fill={`url(#${gid})`} opacity={g.textSafe}>
        <defs>
          <linearGradient id={gid} gradientUnits="userSpaceOnUse" x1={w / 2 - sin * half} y1={h / 2 + cos * half} x2={w / 2 + sin * half} y2={h / 2 - cos * half}>
            {g.stops.map(([color, at]) => <stop key={at} offset={`${at}%`} style={{ stopColor: color }} />)}
          </linearGradient>
        </defs>
        {children}
      </g>
    )
  })
}

// One solid piece: outline, fill and gradient layers. `className` animates the piece as a whole, so its layers
// can never fall out of step, e.g. when the theme switches and the other theme's gradient layer appears (D-054).
// `tint={null}` leaves the gradient out (small moving parts whose layers each carry their own animation).
export function Piece({ className, style, tint, w, h, children }) {
  return (
    <g className={className} style={style}>
      <g className="shape-outline">{children}</g>
      <g className="shape-fill">{children}</g>
      {tint && <Tint tint={tint} w={w} h={h}>{children}</Tint>}
      <g className="shape-shade">{children}</g>
    </g>
  )
}

// spin: animation class for the whole body. moving: separate pieces drawn over the body, each with its own outline
// and animation ([{ className, el, tint: false }]). slots: extra content boxes ([{ box, className, content }]).
function Shape({ label, tone, tint, viewBox, solid, detail, body, bodyClass = '', spin, moving = [], slots = [], className = '', children }) {
  const [, , w, h] = viewBox.split(' ').map(Number)
  return (
    <section aria-label={label} data-tone={tone} className={`shape ${className}`} style={{ aspectRatio: `${w} / ${h}` }}>
      <svg viewBox={viewBox} className="shape-art" aria-hidden="true">
        <Piece className={spin} tint={tint} w={w} h={h}>{solid}</Piece>
        <g className="shape-detail">{detail}</g>
        {moving.map((m) => <Piece key={m.className} className={m.className} tint={m.tint === false ? null : tint} w={w} h={h}>{m.el}</Piece>)}
      </svg>
      {slots.map((slot, i) => <div key={i} className={`shape-body ${slot.className ?? ''}`} style={inset(slot.box, w, h)}>{slot.content}</div>)}
      <div className={`shape-body ${bodyClass}`} style={inset(body, w, h)}>{children}</div>
    </section>
  )
}

// The content box in drawing units [x1, y1, x2, y2], turned into percentages of the shape.
const inset = ([x1, y1, x2, y2], w, h) => ({
  left: `${(x1 / w) * 100}%`, top: `${(y1 / h) * 100}%`, right: `${((w - x2) / w) * 100}%`, bottom: `${((h - y2) / h) * 100}%`,
})

// ---------- the shapes ----------

// Flat-top hex nut with its chamfer ring, as in the logo (D-028). Content centred inside the ring.
export function HexNutShape({ label, tone = 'accent', tint = { light: 'mist', dark: 'cobalt' }, className, children }) {
  return (
    <Shape
      label={label} tone={tone} tint={tint} className={className} viewBox="0 0 240 208" body={[40, 36, 200, 172]}
      spin="nut-turn"
      solid={<path d="M61 2 H179 L238 104 L179 206 H61 L2 104 Z" />}
      detail={<circle cx="120" cy="104" r="94" />}
    >
      <div className="flex size-full flex-col items-center justify-center text-center">{children}</div>
    </Shape>
  )
}

// Combination spanner: open jaw on the left, a slot along the handle, a ring with a socket on the right.
// Three slots for content: `head` (beside the jaw), `children` (the handle's slot, one row), `ring` (in the socket).
const HEAD = 'M24.6 47 A64 64 0 1 1 24.6 103 L56 103 A28 28 0 0 0 56 47 Z'
export function WrenchShape({ label, tone = 'steel', tint = { light: 'meadow', dark: 'signal' }, head, ring, className = '', children }) {
  const parts = (
    <>
      <path d={HEAD} transform="rotate(-20 82 75)" />
      <rect x="120" y="50" width="400" height="50" rx="25" />
      <circle cx="570" cy="75" r="64" />
    </>
  )
  return (
    <section aria-label={label} data-tone={tone} className={`shape ${className}`} style={{ aspectRatio: '640 / 150' }}>
      <svg viewBox="0 0 640 150" className="shape-art" aria-hidden="true">
        <g className="shape-outline">{parts}</g>
        <g className="shape-fill">{parts}</g>
        <Tint tint={tint} w={640} h={150}>{parts}</Tint>
        {/* the socket turns on its own (D-051, D-052) */}
        <g className="shape-socket"><path className="socket-turn" d={starPath(570, 75, 40, 34)} /></g>
        <g className="shape-detail"><rect x="162" y="58" width="322" height="34" rx="17" /></g>
      </svg>
      <div className="shape-body flex flex-col justify-center text-center leading-tight" style={inset([84, 40, 146, 110], 640, 150)}>{head}</div>
      <div className="shape-body flex items-center justify-between gap-3 px-[1.2cqw]" style={inset([170, 58, 476, 92], 640, 150)}>{children}</div>
      <div className="shape-body flex flex-col items-center justify-center text-center leading-tight" style={inset([536, 44, 604, 106], 640, 150)}>{ring}</div>
    </section>
  )
}

// Parcel: lid, tape with a notched end, and the front panel holding the content (a column, spaced apart).
export function ParcelShape({ label, tone = 'brass', tint = { light: 'winterneva', dark: 'frost' }, className, children }) {
  return (
    <Shape
      label={label} tone={tone} tint={tint} className={className} viewBox="0 0 240 230" body={[26, 92, 214, 214]}
      solid={(
        <>
          <path d="M12 62 L40 12 H200 L228 62 Z" />
          <rect x="12" y="62" width="216" height="160" rx="6" />
        </>
      )}
      detail={(
        <>
          <path d="M12 62 H228" />
          <path className="solid" d="M106 12 H134 V84 L120 75 L106 84 Z" />
        </>
      )}
    >
      <div className="flex size-full flex-col justify-between">{children}</div>
    </Shape>
  )
}

// Delivery truck facing left: cab, cargo box (the content), chassis and wheels.
export function TruckShape({ label, tone = 'steel', tint = { light: 'tide', dark: 'signal' }, className, children }) {
  return (
    <Shape
      label={label} tone={tone} tint={tint} className={className} viewBox="0 0 420 232" body={[168, 22, 396, 146]}
      solid={(
        <>
          <rect x="150" y="8" width="260" height="152" rx="8" />
          <path d="M150 62 H74 Q60 62 53 74 L22 124 Q16 134 16 144 V160 H150 Z" />
          <rect x="10" y="156" width="404" height="26" rx="7" />
          <circle cx="88" cy="194" r="30" />
          <circle cx="338" cy="194" r="30" />
        </>
      )}
      detail={(
        <>
          <path d="M80 76 H136 V110 H54 Z" strokeLinejoin="round" />
          <g className="wheel-turn" style={{ transformOrigin: '88px 194px' }}>
            <circle cx="88" cy="194" r="11" />
            {[0, 120, 240].map((a) => <path key={a} d={`M ${88 + 11 * Math.cos((a * Math.PI) / 180)} ${194 + 11 * Math.sin((a * Math.PI) / 180)} L ${88 + 21 * Math.cos((a * Math.PI) / 180)} ${194 + 21 * Math.sin((a * Math.PI) / 180)}`} />)}
          </g>
          <g className="wheel-turn" style={{ transformOrigin: '338px 194px' }}>
            <circle cx="338" cy="194" r="11" />
            {[0, 120, 240].map((a) => <path key={a} d={`M ${338 + 11 * Math.cos((a * Math.PI) / 180)} ${194 + 11 * Math.sin((a * Math.PI) / 180)} L ${338 + 21 * Math.cos((a * Math.PI) / 180)} ${194 + 21 * Math.sin((a * Math.PI) / 180)}`} />)}
          </g>
        </>
      )}
    >
      <div className="flex size-full flex-col justify-between">{children}</div>
    </Shape>
  )
}

// Ten-tooth cog with an inner ring; content centred in the ring.
export function CogShape({ label, tone = 'accent', tint = { light: 'mist', dark: 'cobalt' }, className, children }) {
  return (
    <Shape
      label={label} tone={tone} tint={tint} className={className} viewBox="0 0 240 240" body={[58, 62, 182, 178]}
      spin="cog-turn"
      solid={<path d={gearPath(120, 120, 117, 97, 10)} />}
      detail={<circle cx="120" cy="120" r="78" />}
    >
      <div className="flex size-full flex-col items-center justify-center text-center">{children}</div>
    </Shape>
  )
}

// Clipboard with its clip and a sheet with a folded corner; the sheet holds the content.
export function ClipboardShape({ label, tone = 'brass', tint = { light: 'stpetersburg', dark: 'royal' }, className, children }) {
  return (
    <Shape
      label={label} tone={tone} tint={tint} className={className} viewBox="0 0 240 292" body={[38, 62, 202, 262]}
      solid={(
        <>
          <rect x="10" y="26" width="220" height="260" rx="18" />
          <rect x="80" y="6" width="80" height="40" rx="10" />
        </>
      )}
      detail={(
        <>
          <path d="M28 52 H190 L212 74 V268 H28 Z" strokeLinejoin="round" />
          <path className="solid fold-wiggle" d="M190 52 V74 H212 Z" strokeLinejoin="round" />
          <circle cx="120" cy="22" r="6" />
        </>
      )}
    >
      <div className="flex size-full flex-col">{children}</div>
    </Shape>
  )
}

// The usual content of a shape that replaces a stat card (D-055): label, figure, and a note. `attention` marks a
// figure that needs action with a warning dot and a phrase (the word carries the meaning, D-036).
export function ShapeStat({ label, value, note, attention, className = '' }) {
  return (
    <div className={className}>
      {label && <p className="shape-label">{label}</p>}
      <p className="shape-figure mt-1">{value}</p>
      {(note || attention) && (
        <p className="shape-note mt-1 inline-flex items-center gap-1.5">
          {attention && <span className="size-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />}
          {attention ?? note}
        </p>
      )}
    </div>
  )
}

// ---------- second set, after "Flexbox concepts 2" (D-055) ----------

// Vernier caliper: label and figure on the beam, right of the sliding jaw; `reading` (a note) under the scale,
// right of the jaws. The sliding jaw travels along the beam (its own piece, so it is drawn over the scale).
export function CaliperShape({ label, tone = 'accent', tint = { light: 'shore', dark: 'oceanic' }, reading, className, children }) {
  return (
    <Shape
      label={label} tone={tone} tint={tint} className={className} viewBox="0 0 560 226" body={[300, 50, 522, 130]}
      bodyClass="flex flex-col justify-center"
      solid={(
        <>
          <rect x="36" y="44" width="496" height="100" rx="10" />
          <path d="M36 140 H104 V160 L70 218 Q66 224 60 220 L42 208 Q36 204 36 198 Z" />
          <path d="M44 48 V10 Q44 4 50 6 L80 28 V48 Z" />
          <rect x="528" y="84" width="26" height="20" rx="3" />
        </>
      )}
      detail={Array.from({ length: 41 }, (_, i) => <path key={i} d={`M${110 + i * 10} 144 V${i % 5 ? 139 : 133}`} />)}
      moving={[{
        className: 'caliper-slide',
        el: (
          <>
            <rect x="116" y="34" width="112" height="120" rx="8" />
            <path d="M116 150 H176 V164 L146 218 Q142 224 136 220 L122 210 Q116 206 116 200 Z" />
            <path d="M124 38 V8 Q124 2 130 4 L156 24 V38 Z" />
            <rect x="164" y="22" width="18" height="14" rx="2" />
          </>
        ),
      }]}
      slots={reading ? [{ box: [250, 152, 530, 206], className: 'flex items-center', content: reading }] : []}
    >
      <div className="flex size-full flex-col justify-center">{children}</div>
    </Shape>
  )
}

// Safety hard hat: dome with a crest and side clips on a brim. Content centred in the dome.
export function HardHatShape({ label, tone = 'brass', tint = { light: 'winterneva', dark: 'royal' }, className, children }) {
  return (
    <Shape
      label={label} tone={tone} tint={tint} className={className} viewBox="0 0 260 190" body={[64, 60, 196, 146]}
      solid={(
        <>
          <path d="M28 150 C28 74 76 22 130 22 C184 22 232 74 232 150 Z" />
          <path d="M6 146 H254 Q260 146 257 154 L249 173 Q245 181 235 181 H25 Q15 181 11 173 L3 154 Q0 146 6 146 Z" />
        </>
      )}
      detail={(
        <>
          <path d="M6 146 H254" />
          <path d="M114 25 V54 Q130 59 146 54 V25" />
          <rect className="solid" x="40" y="118" width="20" height="24" rx="3" />
          <rect className="solid" x="200" y="118" width="20" height="24" rx="3" />
        </>
      )}
    >
      <div className="flex size-full flex-col items-center justify-center text-center">{children}</div>
    </Shape>
  )
}

// Threaded bolt, standing: `head` sits in the hex head, the rest down the shank between the thread crests.
export function BoltShape({ label, tone = 'brass', tint = { light: 'happyfisher', dark: 'frost' }, head, className, children }) {
  const crests = Array.from({ length: 11 }, (_, i) => 104 + i * 16)
  return (
    <Shape
      label={label} tone={tone} tint={tint} className={className} viewBox="0 0 170 300" body={[42, 92, 128, 264]}
      solid={(
        <>
          <path d="M10 42 L24 14 Q27 8 34 8 H136 Q143 8 146 14 L160 42 V58 L146 80 H24 L10 58 Z" />
          <rect x="26" y="76" width="118" height="198" />
          <path d="M26 270 H144 L130 294 H40 Z" />
        </>
      )}
      detail={(
        <>
          <path d="M34 9 V80 M136 9 V80" />
          {crests.map((y) => <path key={y} d={`M26 ${y} L40 ${y - 5} M130 ${y - 5} L144 ${y}`} />)}
        </>
      )}
      slots={[{ box: [38, 14, 132, 76], className: 'flex flex-col items-center justify-center text-center', content: head }]}
    >
      <div className="flex size-full flex-col items-center justify-between text-center">{children}</div>
    </Shape>
  )
}

// Toolbox: carry handle, lid with latches (`lid` sits between them, e.g. the label), body holding the content.
export function ToolboxShape({ label, tone = 'steel', tint = { light: 'tide', dark: 'aurora' }, lid, className, children }) {
  return (
    <Shape
      label={label} tone={tone} tint={tint} className={className} viewBox="0 0 300 214" body={[30, 100, 270, 200]}
      solid={(
        <>
          <path d="M104 52 V26 Q104 8 122 8 H178 Q196 8 196 26 V52 H182 V28 Q182 22 176 22 H124 Q118 22 118 28 V52 Z" />
          <path d="M30 48 Q30 42 36 42 H264 Q270 42 270 48 V78 H30 Z" />
          <rect x="12" y="74" width="276" height="134" rx="10" />
        </>
      )}
      detail={(
        <>
          <path d="M12 78 H288" />
          <rect className="solid" x="64" y="64" width="20" height="30" rx="3" />
          <rect className="solid" x="216" y="64" width="20" height="30" rx="3" />
        </>
      )}
      slots={lid ? [{ box: [90, 44, 210, 78], className: 'flex items-center justify-center text-center', content: lid }] : []}
    >
      <div className="flex size-full flex-col justify-between">{children}</div>
    </Shape>
  )
}

// Delivery drone carrying a parcel: `children` in the pod, `cargo` in the hanging parcel. The rotors spin.
export function DroneShape({ label, tone = 'accent', tint = { light: 'shore', dark: 'oceanic' }, cargo, className, children }) {
  return (
    <Shape
      label={label} tone={tone} tint={tint} className={className} viewBox="0 0 340 246" body={[84, 50, 256, 134]}
      solid={(
        <>
          <path d="M44 48 L54 42 L80 72 L70 82 Z M296 48 L286 42 L260 72 L270 82 Z" />
          <rect x="28" y="30" width="24" height="20" rx="5" />
          <rect x="288" y="30" width="24" height="20" rx="5" />
          <path d="M118 136 L98 186 H112 L134 140 Z M222 136 L242 186 H228 L206 140 Z" />
          <rect x="60" y="40" width="220" height="104" rx="44" />
          <rect x="118" y="160" width="104" height="76" rx="6" />
        </>
      )}
      detail={<path d="M170 144 V160 M40 30 V22 M300 30 V22" />}
      moving={[{
        className: 'drone-rotors',
        tint: false,
        el: (
          <>
            <ellipse className="rotor-spin" cx="40" cy="18" rx="36" ry="5" />
            <ellipse className="rotor-spin" cx="300" cy="18" rx="36" ry="5" />
          </>
        ),
      }]}
      slots={[{ box: [124, 164, 216, 232], className: 'flex flex-col items-center justify-center text-center', content: cargo }]}
    >
      <div className="flex size-full flex-col items-center justify-center text-center">{children}</div>
    </Shape>
  )
}

// Oil can (jerrycan) with spout and handle; content down the body, aligned left.
export function OilCanShape({ label, tone = 'steel', tint = { light: 'meadow', dark: 'signal' }, className, children }) {
  return (
    <Shape
      label={label} tone={tone} tint={tint} className={className} viewBox="0 0 240 280" body={[60, 122, 204, 262]}
      solid={(
        <>
          <path d="M70 88 L22 40 Q16 34 22 28 L28 24 Q34 20 40 26 L88 74 Z" />
          <path d="M56 112 L76 80 L104 94 L86 124 Z" />
          <path d="M126 96 V56 Q126 40 142 40 H196 Q212 40 212 56 V96 H196 V60 Q196 56 192 56 H146 Q142 56 142 60 V96 Z" />
          <path d="M40 252 V150 Q40 112 72 102 L100 94 H198 Q220 94 220 116 V252 Q220 274 198 274 H62 Q40 274 40 252 Z" />
        </>
      )}
      detail={<path d="M62 102 L92 116 M68 94 L98 108" />}
    >
      <div className="flex size-full flex-col items-start justify-between">{children}</div>
    </Shape>
  )
}
