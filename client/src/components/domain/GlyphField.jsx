import { useEffect, useRef } from 'react'
import { Bolt, Truck, Wrench, createElement } from 'lucide'
import { animate } from 'motion'
import { prefersReducedMotion } from '../../lib/theme.js'

// Animated background: spinning nuts and wrenches, trucks with turning wheels, scattered at random
// over the whole page. Anything marked data-keepout (and the header) stays clear of them.
// `fixed` (the signed-in pages): the shapes fill the screen, not the page, and stay put while content
// scrolls over them. Nothing is ever re-scattered: when the page changes, only glyphs that now overlap
// content are moved (D-076), so typing, pressing a button or switching a form step never makes them jump.
// Built imperatively (as in the approved prototype): hundreds of tiny SVGs don't need React state.
const SVGNS = 'http://www.w3.org/2000/svg'
const rand = (min, max) => min + Math.random() * (max - min)
const pick = (weighted) => {
  let r = Math.random() * weighted.reduce((s, [, w]) => s + w, 0)
  for (const [v, w] of weighted) if ((r -= w) < 0) return v
  return weighted[0][0]
}

// continuous turn from a random start angle, in a random direction, so no two line up
function spin(el, seconds) {
  const from = rand(0, 360)
  const dir = Math.random() < 0.5 ? 1 : -1
  return animate(el, { rotate: [from, from + dir * 360] }, { duration: seconds, repeat: Infinity, ease: 'linear' })
}

function nut() {
  const svg = createElement(Bolt)                    // lucide "bolt": a hex nut seen from above
  svg.classList.add('spin')
  return { svg, play: () => [spin(svg, rand(7, 14))] }
}

function wrench() {
  const svg = createElement(Wrench)
  svg.classList.add('spin')
  return { svg, play: () => [spin(svg, rand(10, 20))] }
}

function truck() {
  const svg = createElement(Truck)
  // lucide draws the cab and wheels in one icon; split them so the wheels can turn
  const body = document.createElementNS(SVGNS, 'g')
  body.classList.add('body')
  const wheels = []
  for (const el of [...svg.children]) {
    if (el.tagName === 'circle') {
      const g = document.createElementNS(SVGNS, 'g')
      g.classList.add('wheel')
      const cx = +el.getAttribute('cx')
      const cy = +el.getAttribute('cy')
      const spoke = document.createElementNS(SVGNS, 'line')   // a plain circle looks still when it spins
      spoke.setAttribute('x1', cx); spoke.setAttribute('y1', cy - 1.1)
      spoke.setAttribute('x2', cx); spoke.setAttribute('y2', cy + 1.1)
      g.append(el, spoke)
      wheels.push(g)
      svg.append(g)
    } else {
      body.append(el)
    }
  }
  svg.prepend(body)
  if (Math.random() < 0.4) svg.style.transform = 'scaleX(-1)'
  const turn = rand(0.7, 1.2)
  return {
    svg,
    play: () => [
      ...wheels.map((w) => animate(w, { rotate: [0, 360] }, { duration: turn, repeat: Infinity, ease: 'linear' })),
      animate(body, { y: [0, -0.5, 0] }, { duration: turn / 2, repeat: Infinity, ease: 'easeInOut' }),
    ],
  }
}

const MAKERS = [[nut, 4], [wrench, 3.5], [truck, 2.5]]

export default function GlyphField({ fixed = false }) {
  const ref = useRef(null)

  useEffect(() => {
    const field = ref.current
    const reduce = prefersReducedMotion()
    // The layout is kept between updates: each glyph's place, size, element and animations. An update
    // only takes away the glyphs that now sit under content (or past the page's edge) and fills the free
    // space with new ones, so a button press that shows an error or a new step leaves the rest where they are.
    let placed = []

    const drop = (p) => { p.anims.forEach((a) => a.stop()); p.box.remove() }

    function measure() {
      // the field spans the whole page (or, fixed, the screen); measure it collapsed so it can shrink too
      const W = document.documentElement.clientWidth
      let H = window.innerHeight
      if (!fixed) {
        field.style.height = '0px'
        H = document.documentElement.scrollHeight
        field.style.height = `${H}px`
      }
      const PAD = 24
      const sx = fixed ? 0 : window.scrollX
      const sy = fixed ? 0 : window.scrollY
      const keepOut = [...document.querySelectorAll('[data-keepout]')].map((el) => {
        const r = el.getBoundingClientRect()
        return { x0: r.left + sx - PAD, y0: r.top + sy - PAD, x1: r.right + sx + PAD, y1: r.bottom + sy + PAD }
      })
      const header = document.querySelector('header')
      keepOut.push({ x0: -Infinity, y0: -Infinity, x1: Infinity, y1: header ? header.offsetHeight : 72 })
      return { W, H, keepOut }
    }

    function update() {
      const { W, H, keepOut } = measure()
      const blocked = (x, y, size) => keepOut.some((k) => x + size > k.x0 && x < k.x1 && y + size > k.y0 && y < k.y1)
      const outside = (x, y, size) => x > W - size * 0.7 || y > H - size * 0.7

      placed = placed.filter((p) => {
        if (!blocked(p.x, p.y, p.size) && !outside(p.x, p.y, p.size)) return true
        drop(p)
        return false
      })

      // about 43 on one 1440x900 screen; capped so a long page stays light
      const target = Math.min(140, Math.round((W * H) / 30000))
      for (let tries = 0; placed.length < target && tries < target * 80; tries++) {
        const size = rand(34, 92)
        const x = rand(-size * 0.3, W - size * 0.7)
        const y = rand(0, H - size * 0.7)
        const cx = x + size / 2
        const cy = y + size / 2
        if (blocked(x, y, size)) continue
        if (placed.some((p) => Math.hypot(p.cx - cx, p.cy - cy) < (p.size + size) * 0.62 + 14)) continue

        const glyph = pick(MAKERS)()
        const box = document.createElement('div')
        box.className = 'glyph'
        Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px` })
        // same on-screen line weight at every size, so big and small glyphs read as one set
        const k = 24 / size
        glyph.svg.setAttribute('stroke-width', (2.6 * k).toFixed(3))
        glyph.svg.querySelectorAll('line').forEach((l) => l.setAttribute('stroke-width', (2 * k).toFixed(3)))
        box.append(glyph.svg)
        field.append(box)
        placed.push({ x, y, cx, cy, size, box, anims: reduce ? [] : glyph.play() })
      }
    }

    // Update whenever the page or anything the glyphs avoid changes size or appears:
    // window resizes, a scrollbar appearing, the sign-up card switching steps.
    let timer
    const relayout = () => { clearTimeout(timer); timer = setTimeout(update, 150) }
    const sizes = new ResizeObserver(relayout)
    const watchKeepOuts = () => {
      sizes.disconnect()
      sizes.observe(document.documentElement)
      document.querySelectorAll('[data-keepout]').forEach((el) => sizes.observe(el))
    }
    const changes = new MutationObserver((records) => {
      if (records.every((r) => field.contains(r.target))) return   // our own redraw, not the page
      watchKeepOuts()
      relayout()
    })
    if (!fixed) changes.observe(document.getElementById('root') ?? document.body, { childList: true, subtree: true })
    watchKeepOuts()
    window.addEventListener('resize', relayout)
    update()

    return () => {
      clearTimeout(timer)
      sizes.disconnect()
      changes.disconnect()
      window.removeEventListener('resize', relayout)
      placed.forEach(drop)
    }
  }, [fixed])

  return <div ref={ref} className={`glyph-field ${fixed ? 'is-fixed' : ''}`} aria-hidden="true" />
}
