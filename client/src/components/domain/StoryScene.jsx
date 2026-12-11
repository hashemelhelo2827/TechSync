import { useEffect, useRef } from 'react'
import { AirVent, CarFront, Cloud, Droplet, Shirt, Sun, TriangleAlert, WashingMachine, createElement } from 'lucide'
import { animate, inView } from 'motion'
import { prefersReducedMotion } from '../../lib/theme.js'
import markSvg from '../../assets/brand/techsync-mark.svg?raw'

// Small animated scenes for the sign-up story, built from lucide icons and animated with Motion.
// Each plays only while it is on screen, and not at all when the visitor asked for reduced motion.
const LINE = 2.4                     // on-screen line weight in px, whatever the icon size
const loop = { repeat: Infinity }

function put(stage, icon, size, x, y, extraClass = '') {
  const svg = createElement(icon)
  svg.setAttribute('stroke-width', ((LINE * 24) / size).toFixed(3))
  svg.setAttribute('class', `piece ${extraClass}`.trim())
  Object.assign(svg.style, { left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px` })
  stage.append(svg)
  return svg
}

const SCENES = {
  // Vehicle failing in the worst possible spot: the car sputters, smoke rises, hazard blinks.
  car(stage) {
    const car = put(stage, CarFront, 150, 45, 80)
    const alert = put(stage, TriangleAlert, 46, 172, 22)
    const smoke = [0, 1, 2].map(() => put(stage, Cloud, 34, 103, 92))
    return () => [
      animate(car, { x: [0, -3, 3, -2, 2, 0] }, { duration: 0.6, ...loop, repeatDelay: 1.4 }),
      animate(alert, { opacity: [1, 0.15, 1] }, { duration: 1.1, ...loop }),
      ...smoke.map((s, i) => animate(s,
        { y: [0, -80], x: [0, i === 1 ? 0 : i === 0 ? -16 : 16], opacity: [0, 0.75, 0], scale: [0.6, 1.35] },
        { duration: 2.4, delay: i * 0.8, ...loop, ease: 'easeOut' })),
    ]
  },

  // AC broken in the summer heat: the sun burns, the unit shudders and drips.
  ac(stage) {
    const sun = put(stage, Sun, 84, 6, 6)
    const unit = put(stage, AirVent, 140, 86, 58)
    const unitBottom = 58 + (12 / 24) * 140
    const drips = [124, 152, 180].map((x) => put(stage, Droplet, 18, x, unitBottom))
    return () => [
      animate(sun, { rotate: [0, 360], scale: [1, 1.1, 1] },
        { rotate: { duration: 16, ...loop, ease: 'linear' }, scale: { duration: 2.4, ...loop, ease: 'easeInOut' } }),
      animate(unit, { rotate: [0, -1.5, 1.5, -1, 0] }, { duration: 0.5, ...loop, repeatDelay: 2 }),
      ...drips.map((d, i) => animate(d, { y: [0, 64], opacity: [0, 1, 1, 0] },
        { duration: 1.5, delay: i * 0.5, ...loop, ease: 'easeIn' })),
    ]
  },

  // Broken washing machine: the drum spins, jams and rattles; the favourite shirt waits on its hanger.
  washer(stage) {
    const machine = put(stage, WashingMachine, 150, 24, 66)
    const swirl = machine.lastElementChild          // the S-curve inside the drum
    swirl.classList.add('drum')
    const shirt = put(stage, Shirt, 66, 166, 34, 'hang')
    return () => [
      animate(swirl, { rotate: [0, 540, 515, 540] }, { duration: 2.2, times: [0, 0.6, 0.78, 1], ...loop, repeatDelay: 0.6 }),
      animate(machine, { x: [0, -3, 3, -3, 3, 0] }, { duration: 0.45, delay: 1.3, ...loop, repeatDelay: 2.35 }),
      animate(shirt, { rotate: [-7, 7] }, { duration: 2.4, ...loop, repeatType: 'mirror', ease: 'easeInOut' }),
    ]
  },

  // We got you covered: the TechSync nut tightens, one flat at a time.
  covered(stage) {
    stage.innerHTML = markSvg                       // our own static brand file, never user input
    const mark = stage.firstElementChild
    mark.classList.add('mark')
    const values = [0]
    const times = [0]
    const ease = []
    for (let k = 1; k <= 6; k++) {
      values.push(k * 60, k * 60)
      times.push((k - 0.6) / 6, k / 6)
      ease.push('backOut', 'linear')
    }
    return () => [animate(mark, { rotate: values }, { duration: 7.2, times, ease, ...loop })]
  },
}

export default function StoryScene({ scene, className = '' }) {
  const ref = useRef(null)
  useEffect(() => {
    const stage = ref.current
    const start = SCENES[scene](stage)
    let stopInView = () => {}
    if (!prefersReducedMotion()) {
      stopInView = inView(stage, () => {
        const running = start()
        return () => running.forEach((a) => a.stop())     // stop when it scrolls out of view
      }, { amount: 0.3 })
    }
    return () => { stopInView(); stage.replaceChildren() }
  }, [scene])
  return <div ref={ref} className={`scene scene-${scene} ${className}`} data-keepout aria-hidden="true" />
}
