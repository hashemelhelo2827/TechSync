import { useMemo, useState } from 'react'
import { Star } from 'lucide-react'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import StatCard from '../../components/ui/StatCard.jsx'
import { useAuth } from '../../lib/auth/context.js'
import { date, fullName } from '../../lib/format.js'
import { employsTechnicians, sellsParts } from '../../lib/roles.js'
import { useApi } from '../../lib/useApi.js'

// Company functionality C4 (report §2.7): reviews of the company, of its technicians and of the parts it
// sells. Each review has exactly one subject (report §5 item 16). GET /companies/me/reviews.

const SUBJECTS = { company: 'Your company', technician: 'Technician', part: 'Part' }

function Stars({ rating }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`size-4 ${n <= rating ? 'fill-current text-ink' : 'text-line'}`} aria-hidden="true" />
      ))}
    </span>
  )
}

const average = (list) => (list.length ? (list.reduce((s, r) => s + r.rating, 0) / list.length).toFixed(1) : '—')
const basis = (list) => (list.length === 1 ? 'From 1 review' : list.length ? `Average of ${list.length} reviews` : 'No reviews yet')

export default function Reviews() {
  const { user } = useAuth()
  const { data, error, loading, reload } = useApi('/companies/me/reviews')
  const [show, setShow] = useState('all')
  const reviews = useMemo(() => data?.reviews ?? [], [data])
  const visible = show === 'all' ? reviews : reviews.filter((r) => r.subject.type === show)

  if (error && !data) return <LoadError error={error} onRetry={reload} />
  if (loading && !data) return <Loading label="Loading reviews…" />

  const of = (type) => reviews.filter((r) => r.subject.type === type)
  // Only the subjects this company can have, by companies.company_type.
  const kinds = [
    { type: 'company', label: 'Company', stat: 'Your company, out of 5' },
    employsTechnicians(user) && { type: 'technician', label: 'Technicians', stat: 'Your technicians, out of 5' },
    sellsParts(user) && { type: 'part', label: 'Parts', stat: 'Your parts, out of 5' },
  ].filter(Boolean)
  return (
    <div className="flex flex-col gap-5">
      <div className={`grid gap-3 ${kinds.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        {kinds.map((k) => <StatCard key={k.type} label={k.stat} value={average(of(k.type))} note={basis(of(k.type))} />)}
      </div>

      <Segmented
        label="Show reviews about"
        value={show}
        onChange={setShow}
        options={[{ value: 'all', label: 'All', count: reviews.length }, ...kinds.map((k) => ({ value: k.type, label: k.label, count: of(k.type).length }))]}
      />

      {visible.length === 0 ? (
        <p className="rounded-[20px] border-2 border-dashed border-line px-5 py-10 text-center text-sm text-muted">No reviews here yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((r) => (
            <li key={r.review_id} className="rounded-[20px] bg-card shadow-tile dark:shadow-none dark:ring-1 dark:ring-line p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Stars rating={r.rating} />
                <p className="text-xs text-muted">{date(r.review_date)}</p>
              </div>
              {r.comment && <p className="mt-2.5 max-w-prose text-[15px] leading-relaxed">{r.comment}</p>}
              <p className="mt-3 text-[13px] text-muted">
                {fullName(r.reviewer)} about{' '}
                <span className="text-ink">{r.subject.type === 'company' ? 'your company' : `${SUBJECTS[r.subject.type].toLowerCase()} ${r.subject.name}`}</span>
                {r.order_id && <>, order #{r.order_id}</>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
