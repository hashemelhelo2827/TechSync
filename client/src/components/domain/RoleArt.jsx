import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../../lib/theme.js'
import customerIntro from '../../assets/roles/customer-intro.mp4'

// One illustration per area, cut from Users.mp4 (DECISIONS D-038, D-041). The drawing itself is a still (one
// frame of the video), so it never wobbles. Only the parts that really move are animated: each patch is a strip
// of frames, stepped by CSS at 24 fps, played forward then backward so it loops without a jump, and faded into
// the still at its edges. Positions are on the 480 x 410 stage. Rebuilt by client/scripts/build_role_art.py.
const files = import.meta.glob('../../assets/roles/*.webp', { eager: true, import: 'default' })
const url = (name) => files[`../../assets/roles/${name}.webp`]

const ART = {
  // [x, y, width, height] of each moving patch; frames = frames in one forward-and-back cycle
  customer: { frames: 18, intro: customerIntro, patches: [[165, 195, 140, 215], [345, 160, 65, 65]] },
  technician: { frames: 36, patches: [[15, 60, 148, 172], [440, 190, 40, 60]] },
  company: {
    frames: 28,
    patches: [[364, 100, 91, 88], [225, 15, 100, 72], [0, 76, 135, 46], [168, 42, 40, 40], [322, 72, 42, 48], [90, 122, 40, 30], [45, 153, 70, 28]],
  },
  // The admin drawing holds still in the video, so its motion is generated from the still (D-043): bars rise and
  // fall, the line chart drifts, the sync arrows turn and data dots travel the network. It repeats exactly every
  // 72 frames, so it plays forward only.
  admin: { frames: 72, patches: [[106, 97, 74, 56], [181, 216, 29, 28], [338, 215, 34, 24], [100, 207, 48, 33], [224, 70, 38, 38], [292, 70, 152, 120]] },
  support: { frames: 42, patches: [[45, 50, 115, 290], [330, 172, 105, 168], [180, 40, 125, 70], [355, 100, 100, 70]] },
}

const pct = (value, of) => `${(value / of) * 100}%`

// Decorative: the page's text says the same, so screen readers skip it. Reduced motion shows only the still.
export default function RoleArt({ area, className = '' }) {
  if (!ART[area]) return null
  return <Art key={area} area={area} className={className} />
}

function Art({ area, className }) {
  const art = ART[area]
  const still = prefersReducedMotion()
  const box = useRef(null)
  const [introDone, setIntroDone] = useState(still || !art.intro)
  const [visible, setVisible] = useState(true)

  // Start the draw-in; if the browser refuses to play it, go straight to the finished drawing.
  const intro = useRef(null)
  useEffect(() => {
    if (introDone) return
    Promise.resolve().then(() => intro.current.play()).catch(() => setIntroDone(true))
  }, [introDone])

  // Pause while scrolled out of view.
  useEffect(() => {
    if (still || typeof IntersectionObserver !== 'function') return
    const watcher = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    watcher.observe(box.current)
    return () => watcher.disconnect()
  }, [still])

  return (
    <div ref={box} className={`role-art ${className}`} aria-hidden="true" data-keepout>
      <div className="role-art-stack" data-playing={introDone && visible ? '' : undefined}>
        {/* the still is the loop's first frame; it waits behind the draw-in, which ends one frame before it */}
        <img src={url(area)} alt="" style={introDone ? undefined : { visibility: 'hidden' }} />
        {!still && art.patches.map(([x, y, w, h], k) => (
          <span key={k} className="role-art-patch" style={{
            left: pct(x, 480), top: pct(y, 410), width: pct(w, 480), height: pct(h, 410),
            backgroundImage: `url(${url(`${area}-p${k}`)})`, '--frames': art.frames,
            visibility: introDone ? undefined : 'hidden',
          }} />
        ))}
        {!introDone && (
          <video ref={intro} src={art.intro} muted playsInline preload="auto" disablePictureInPicture
            onEnded={() => setIntroDone(true)} onError={() => setIntroDone(true)} />
        )}
      </div>
    </div>
  )
}
