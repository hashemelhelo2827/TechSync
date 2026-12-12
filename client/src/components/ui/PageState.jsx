import FrameArt from './FrameArt.jsx'
import { button } from './button.js'
import { frame } from './frame.js'

// What a page shows before its data arrives, and when loading fails.
export function Loading({ label = 'Loading…' }) {
  return <p role="status" className="py-16 text-center text-sm text-muted">{label}</p>
}

export function LoadError({ error, onRetry }) {
  return (
    <div role="alert" className={`${frame.track} flex flex-col items-center gap-3 px-6 py-12 text-center`}>
      <FrameArt kind="track" />
      <p className="text-sm font-semibold">This page couldn't load.</p>
      <p className="max-w-md text-sm text-muted">{error.message}</p>
      {onRetry && <button type="button" onClick={onRetry} className={button.secondary}>Try again</button>}
    </div>
  )
}
