import { button } from './button.js'

// What a page shows before its data arrives, and when loading fails.
export function Loading({ label = 'Loading…' }) {
  return <p role="status" className="py-16 text-center text-sm text-muted">{label}</p>
}

export function LoadError({ error, onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-[20px] bg-card shadow-tile dark:shadow-none dark:ring-1 dark:ring-line px-6 py-12 text-center">
      <p className="text-sm font-semibold">This page couldn't load.</p>
      <p className="max-w-md text-sm text-muted">{error.message}</p>
      {onRetry && <button type="button" onClick={onRetry} className={button.secondary}>Try again</button>}
    </div>
  )
}
