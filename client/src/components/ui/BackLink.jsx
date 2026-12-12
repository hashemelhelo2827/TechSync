import { Link } from 'react-router'
import { ArrowLeft } from 'lucide-react'

// The way back from a sub-page (a request, a profile) to the sidebar page it sits under.
export default function BackLink({ to, children }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-1.5 self-start rounded-md text-[13px] font-medium text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      {children}
    </Link>
  )
}
