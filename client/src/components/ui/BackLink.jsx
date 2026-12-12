import { Link, useNavigate, useOutletContext } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { pageLabel } from '../layout/nav.js'

// The way back from a sub-page: returns to the page you came from, or falls back to `to` when opened directly.
export default function BackLink({ to, children }) {
  const navigate = useNavigate()
  const { area, previous } = useOutletContext() ?? {}
  const fallbackPath = typeof to === 'string' ? to.split(/[?#]/)[0] : ''
  const target = previous ? previous.to : to
  const label = previous
    ? (previous.pathname === fallbackPath ? children : (pageLabel(area, previous.pathname) ?? 'Back'))
    : children

  const onClick = previous
    ? (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
        e.preventDefault()
        navigate(previous.delta)
      }
    : undefined

  return (
    <Link
      to={target}
      onClick={onClick}
      className="inline-flex items-center gap-1.5 self-start rounded-md text-[13px] font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      {label}
    </Link>
  )
}
