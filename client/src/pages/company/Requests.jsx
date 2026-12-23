import { useState } from 'react'
import { CheckCircle2, Circle, Clock, Users, Wrench } from 'lucide-react'
import MessageLink from '../../components/domain/MessageLink.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Table from '../../components/ui/Table.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { frame } from '../../components/ui/frame.js'
import { dateShort, fullName, money, number, statusLabel } from '../../lib/format.js'
import { slotLabel } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'

// Company service requests tracker (D-127): full visibility over every job assigned to
// the company's technicians, which technician owns it, and the exact stage it has reached.

const FILTERS = [
  ['all', 'All', () => true],
  ['open', 'Waiting', (r) => r.status === 'open'],
  ['assigned', 'Assigned', (r) => r.status === 'assigned'],
  ['in_progress', 'In progress', (r) => r.status === 'in_progress'],
  ['completed', 'Completed', (r) => r.status === 'completed'],
  ['cancelled', 'Cancelled', (r) => r.status === 'cancelled'],
]

const STAGES = ['open', 'assigned', 'in_progress', 'completed']
const STAGE_ORDER = { open: 0, assigned: 1, in_progress: 2, completed: 3, cancelled: 4 }
const STAGE_LABELS = { open: 'Requested', assigned: 'Assigned', in_progress: 'In progress', completed: 'Completed' }

function StageProgress({ status, paymentStatus }) {
  if (status === 'cancelled') {
    return (
      <div className="flex flex-col gap-1">
        <StatusBadge status="cancelled" />
      </div>
    )
  }
  const idx = STAGES.indexOf(status)
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <StatusBadge status={status} />
        {paymentStatus && <Tag tone={paymentStatus === 'released' ? 'good' : paymentStatus === 'held' ? 'accent' : 'brass'}>Payment: {statusLabel(paymentStatus)}</Tag>}
      </div>
      <ol className="flex items-center gap-1 text-[11px] text-muted" aria-label="Job progress">
        {STAGES.map((step, i) => {
          const done = i <= idx
          return (
            <li key={step} className={`flex items-center gap-0.5 ${done ? 'font-medium text-ink' : 'opacity-50'}`}>
              {done ? <CheckCircle2 className="size-3 text-accent" aria-hidden="true" /> : <Circle className="size-3" aria-hidden="true" />}
              <span>{STAGE_LABELS[step]}</span>
              {i < STAGES.length - 1 && <span aria-hidden="true" className="mx-0.5 text-line">→</span>}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export default function Requests() {
  const { data, error, loading, reload } = useApi('/companies/me/requests')
  const [show, setShow] = useState('all')
  const [techFilter, setTechFilter] = useState('')
  const [expandedId, setExpandedId] = useState(null)

  if (error && !data) return <LoadError error={error} onRetry={reload} />
  if (loading && !data) return <Loading label="Loading service requests…" />

  const all = data.requests
  const techMap = new Map()
  for (const r of all) {
    if (!r.technician) continue
    const entry = techMap.get(r.technician.user_id) ?? {
      technician: r.technician,
      total: 0,
      active: 0,
      completed: 0,
    }
    entry.total += 1
    if (['open', 'assigned', 'in_progress'].includes(r.status)) entry.active += 1
    if (r.status === 'completed') entry.completed += 1
    techMap.set(r.technician.user_id, entry)
  }
  const teamLoad = [...techMap.values()].sort((a, b) => b.active - a.active || b.total - a.total)

  const predicate = FILTERS.find(([k]) => k === show)[2]
  const scoped = all.filter((r) => !techFilter || String(r.technician?.user_id) === techFilter)
  const shown = scoped.filter(predicate)

  const waiting = all.filter((r) => r.status === 'open').length
  const active = all.filter((r) => ['assigned', 'in_progress'].includes(r.status)).length
  const completed = all.filter((r) => r.status === 'completed').length

  const columns = [
    {
      key: 'id', header: 'Request', sort: (r) => r.created_at,
      cell: (r) => (
        <div>
          <button
            type="button"
            onClick={() => setExpandedId((cur) => (cur === r.service_request_id ? null : r.service_request_id))}
            className="cursor-pointer text-left font-medium underline-offset-2 hover:underline"
          >
            #{r.service_request_id} · {r.service_name}
          </button>
          <p className="text-xs text-muted">{dateShort(r.created_at)} · {r.location_governorate} · {statusLabel(r.priority_level)}</p>
        </div>
      ),
    },
    {
      key: 'customer', header: 'Customer', sort: (r) => fullName(r.customer),
      cell: (r) => (
        <div className="flex items-center gap-2">
          <div>
            <p className="font-medium">{fullName(r.customer)}</p>
            {r.customer?.phone_number && <p className="text-xs text-muted">{r.customer.phone_number}</p>}
          </div>
          <MessageLink person={r.customer} />
        </div>
      ),
    },
    {
      key: 'technician', header: 'Assigned technician', sort: (r) => fullName(r.technician),
      cell: (r) => (
        <div className="flex items-center gap-2">
          <div>
            <p className="font-medium">{fullName(r.technician)}</p>
            {r.slot && <p className="text-xs text-muted">{slotLabel(r.slot)}</p>}
          </div>
          {r.technician && <MessageLink person={r.technician} />}
        </div>
      ),
    },
    {
      key: 'stage', header: 'Stage & payment', sort: (r) => STAGE_ORDER[r.status] ?? 99,
      cell: (r) => <StageProgress status={r.status} paymentStatus={r.payment_status} />,
    },
    {
      key: 'price', header: 'Price / Budget', align: 'right',
      sort: (r) => Number(r.accepted_price ?? r.budget ?? 0),
      cell: (r) => (r.accepted_price != null ? money(r.accepted_price) : r.budget != null ? money(r.budget) : <span className="text-muted">—</span>),
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-prose text-sm text-muted">
        Track every service request assigned to your company&apos;s technicians, who is handling it, and what stage it has reached.
        If a technician declines a booking or leaves your company, TechSync automatically reassigns their active jobs to the nearest available colleague.
      </p>

      <div className="grid gap-4 sm:grid-cols-4">
        <div className={`${frame.track} p-4`}>
          <FrameArt kind="track" />
          <p className="text-xs text-muted">Total requests</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{number(all.length)}</p>
        </div>
        <div className={`${frame.track} p-4`}>
          <FrameArt kind="track" />
          <p className="flex items-center gap-1 text-xs text-muted"><Clock className="size-3.5" aria-hidden="true" />Waiting</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{number(waiting)}</p>
        </div>
        <div className={`${frame.track} p-4`}>
          <FrameArt kind="track" />
          <p className="flex items-center gap-1 text-xs text-muted"><Wrench className="size-3.5" aria-hidden="true" />Assigned / In progress</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{number(active)}</p>
        </div>
        <div className={`${frame.track} p-4`}>
          <FrameArt kind="track" />
          <p className="flex items-center gap-1 text-xs text-muted"><CheckCircle2 className="size-3.5" aria-hidden="true" />Completed</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{number(completed)}</p>
        </div>
      </div>

      {teamLoad.length > 0 && (
        <section aria-labelledby="team-load-title" className={`${frame.clipboard} p-5`}>
          <FrameArt kind="clipboard" />
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="team-load-title" className="flex items-center gap-2 text-sm font-semibold">
              <Users className="size-4 text-accent-text" aria-hidden="true" />
              Assigned technicians ({teamLoad.length})
            </h2>
            {techFilter && (
              <button type="button" onClick={() => setTechFilter('')} className="cursor-pointer text-xs font-medium text-accent-text hover:underline">
                Show all technicians
              </button>
            )}
          </div>
          <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {teamLoad.map(({ technician: t, total, active: a, completed: c }) => {
              const selected = techFilter === String(t.user_id)
              return (
                <li key={t.user_id}>
                  <button
                    type="button"
                    onClick={() => setTechFilter(selected ? '' : String(t.user_id))}
                    className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-[12px] border px-3.5 py-2.5 text-left text-sm transition-colors ${
                      selected ? 'border-accent bg-accent-soft/60' : 'border-line bg-panel-solid hover:border-accent/60'
                    }`}
                  >
                    <div>
                      <p className="font-medium">{fullName(t)}</p>
                      <p className="text-xs text-muted">{t.address_governorate ?? 'Egypt'}</p>
                    </div>
                    <div className="text-right text-xs">
                      <p className="font-semibold">{a} active</p>
                      <p className="text-muted">{c} done · {total} total</p>
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Filter requests"
          value={show}
          onChange={setShow}
          options={FILTERS.map(([value, label, fn]) => ({ value, label, count: scoped.filter(fn).length }))}
        />
      </div>

      <Table
        caption="Company service requests"
        columns={columns}
        rows={shown}
        rowKey={(r) => r.service_request_id}
        initialSort={{ key: 'id', dir: 'desc' }}
        empty="No service requests match that filter."
      />
      {(() => {
        const detail = expandedId != null ? all.find((r) => r.service_request_id === expandedId) : null
        if (!detail) return null
        return (
          <section aria-labelledby="req-detail-title" className={`${frame.clipboard} p-5`}>
            <FrameArt kind="clipboard" />
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 id="req-detail-title" className="text-sm font-semibold">
                Request #{detail.service_request_id} · {detail.service_name}
              </h2>
              <button type="button" onClick={() => setExpandedId(null)} className="cursor-pointer text-xs font-medium text-accent-text hover:underline">
                Close details
              </button>
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              <div><dt className="text-xs text-muted">Address</dt><dd>{[detail.location_street, detail.location_governorate].filter(Boolean).join(', ') || '—'}</dd></div>
              <div><dt className="text-xs text-muted">Type</dt><dd>{statusLabel(detail.request_type)}</dd></div>
              <div><dt className="text-xs text-muted">Priority</dt><dd>{statusLabel(detail.priority_level)}</dd></div>
            </dl>
            {Array.isArray(detail.events) && detail.events.length > 0 && (
              <ol className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3 text-xs text-muted">
                {detail.events.map((ev, i) => (
                  <li key={`${ev.status}-${i}`} className="rounded-full bg-panel-solid px-2.5 py-1">
                    {statusLabel(ev.status)} · {dateShort(ev.happened_at)}
                  </li>
                ))}
              </ol>
            )}
          </section>
        )
      })()}
    </div>
  )
}
