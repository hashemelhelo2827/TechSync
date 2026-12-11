import { statusLabel } from '../../lib/format.js'

// A status value from report §3.12.2 as a labelled dot. The word always carries the meaning; the dot's
// colour only helps scanning, so the badge never relies on colour alone.
const TONES = {
  neutral: 'bg-transparent ring-1 ring-inset ring-muted',
  progress: 'bg-series-1',
  good: 'bg-good',
  warning: 'bg-warning',
  critical: 'bg-critical',
}

const TONE_OF = {
  open: 'neutral', placed: 'neutral', pending: 'neutral', submitted: 'neutral', closed: 'neutral', archived: 'neutral',
  assigned: 'progress', in_progress: 'progress', shipped: 'progress', held: 'progress', investigating: 'progress',
  completed: 'good', delivered: 'good', accepted: 'good', released: 'good', approved: 'good', paid: 'good',
  resolved: 'good', fulfilled: 'good',
  refunded: 'warning',
  cancelled: 'critical', rejected: 'critical',
}


// `tone` overrides the mapping for states that aren't a status column, e.g. "Low stock".
export default function StatusBadge({ status, label, tone }) {
  const t = tone ?? TONE_OF[status] ?? 'neutral'
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-xs font-medium whitespace-nowrap text-ink">
      <span className={`size-2 shrink-0 rounded-full ${TONES[t]}`} aria-hidden="true" />
      {label ?? statusLabel(status)}
    </span>
  )
}
