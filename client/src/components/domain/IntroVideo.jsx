import { useEffect, useRef } from 'react'
import { prefersReducedMotion } from '../../lib/theme.js'

// media/techsync-intro.mp4: take 1 of "tech sync intro 2.mp4" with the wordmark redrawn in Orbitron.
// Black artwork on white; CSS blends it into either theme (.intro-video in styles/index.css).
export default function IntroVideo({ className = '' }) {
  const ref = useRef(null)
  useEffect(() => {
    const video = ref.current
    if (!video) return
    if (prefersReducedMotion()) {
      video.pause()              // hold the opening logo
      return
    }
    video.play?.()?.catch?.(() => {})   // autoplay can be refused; the first frame is still the logo
  }, [])
  return (
    <div className={`intro-video ${className}`} data-keepout>
      <video
        ref={ref}
        src="/media/techsync-intro.mp4"
        muted
        loop
        playsInline
        preload="auto"
        aria-label="TechSync intro: the logo becomes a technician, a delivery truck and a company building"
      />
    </div>
  )
}
