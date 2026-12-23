import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { CalendarClock } from 'lucide-react'
import Field from '../../components/ui/Field.jsx'
import MiniBar from '../../components/ui/MiniBar.jsx'
import Modal from '../../components/ui/Modal.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Table from '../../components/ui/Table.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button } from '../../components/ui/button.js'
import { useAuth } from '../../lib/auth/context.js'
import { api } from '../../lib/api.js'
import { fullName, money } from '../../lib/format.js'
import { rowProgress, slotLabel, technicianNext, waitingFor, where } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'
import { bookingAnswerSchema } from '../../lib/validation/jobs.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Technician functionalities 5, 6 and 9 (report §2.3): bookings to accept or decline (sp_respond_booking,
// POST /requests/:id/accept|decline) and every job the technician holds. GET /requests/mine.

const FILTERS = {
  todo: (r) => ['assigned', 'in_progress'].includes(r.status),
  completed: (r) => r.status === 'completed',
  cancelled: (r) => r.status === 'cancelled',
  all: () => true,
}

export default function MyJobs() {
  const { data, error, loading, reload } = useApi('/requests/mine')
  const [show, setShow] = useState('todo')
  const [answering, setAnswering] = useState(null) // { request, accept: boolean }
  const [notice, setNotice] = useState({ text: '', failed: false })

  const all = useMemo(() => data?.requests ?? [], [data])
  const bookings = all.filter((r) => r.status === 'open' && r.request_type === 'direct')
  const jobs = all.filter((r) => !bookings.includes(r))
  const visible = jobs.filter(FILTERS[show])
  const count = (key) => jobs.filter(FILTERS[key]).length

  if (error && !data) return <LoadError error={error} onRetry={reload} />
  if (loading && !data) return <Loading label="Loading your jobs…" />

  const answered = (text) => {
    setAnswering(null)
    setNotice({ text, failed: false })
    reload()
  }

  const columns = [
    {
      key: 'job', header: 'Job', sort: (r) => r.created_at,
      cell: (r) => (
        <div className="min-w-44">
          <Link to={`/technician/jobs/${r.service_request_id}`} className="font-medium underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">{r.service.name}</Link>
          <p className="text-xs text-muted">#{r.service_request_id}, {where(r)}</p>
        </div>
      ),
    },
    {
      key: 'progress', header: 'Progress', sort: (r) => rowProgress(r)?.done ?? -1,
      cell: (r) => {
        const p = rowProgress(r)
        return p ? <MiniBar value={p.done} max={p.total} label={`${p.done} of ${p.total} steps done`} /> : <span className="text-xs text-muted">Stopped</span>
      },
    },
    { key: 'customer', header: 'Customer', sort: (r) => fullName(r.customer), cell: (r) => <span className="text-[13px] whitespace-nowrap">{fullName(r.customer)}</span> },
    { key: 'price', header: 'Price', align: 'right', sort: (r) => r.accepted_price ?? 0, cell: (r) => <span className="whitespace-nowrap">{r.accepted_price ? money(r.accepted_price) : '—'}</span> },
    {
      key: 'status', header: 'Status',
      cell: (r) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={r.status} />
          <span className="text-xs whitespace-nowrap text-muted">{waitingFor(r, 'technician')}</span>
        </div>
      ),
    },
    {
      key: 'next', header: <span className="sr-only">Next step</span>, align: 'right',
      cell: (r) => {
        const next = technicianNext(r)
        return next ? (
          <Link to={`/technician/jobs/${r.service_request_id}${next.key === 'invoice' ? '/invoice' : ''}`} aria-label={`${next.label} for job ${r.service_request_id}`} className={`${button.smallAccent} whitespace-nowrap`}>
            {next.label}
          </Link>
        ) : null
      },
    },
  ]

  return (
    <div className="flex flex-col gap-6">
      <Notice {...notice} />
      {bookings.length > 0 && (
        <section aria-labelledby="bookings-title" className={`${frame.clipboard} max-w-3xl pb-5`}>
          <FrameArt kind="clipboard" />
          <TileHeader id="bookings-title" title="Booked with you" count={bookings.length} note="Customers picked one of your free times. Accept with your price, or decline to free the time." />
          <ul className="flex flex-col gap-3 px-6">
            {bookings.map((r) => (
              <li key={r.service_request_id} className="relative flex flex-col gap-3 rounded-[18px] bg-card p-5 shadow-float ring-1 ring-accent/20">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{r.service.name} <span className="font-normal text-muted">for {fullName(r.customer)}</span></p>
                    <p className="text-[13px] text-muted">#{r.service_request_id}, {where(r)}{r.budget ? `, budget ${money(r.budget)}` : ''}</p>
                  </div>
                  {r.priority_level === 'urgent' && <Tag tone="brass">Urgent</Tag>}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-line pt-3">
                {r.slot ? <Tag tone="accent"><CalendarClock className="size-3.5" aria-hidden="true" />{slotLabel(r.slot)}</Tag> : <span className="text-xs text-muted">No slot</span>}
                <div className="flex gap-2">
                  <button type="button" onClick={() => setAnswering({ request: r, accept: true })} className={button.smallAccent} aria-label={`Accept booking ${r.service_request_id}`}>Accept</button>
                  <button type="button" onClick={() => setAnswering({ request: r, accept: false })} className={button.small} aria-label={`Decline booking ${r.service_request_id}`}>Decline</button>
                </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="jobs-title" className="flex flex-col gap-3">
        <h2 id="jobs-title" className="sr-only">Your jobs</h2>
        <Segmented
          label="Show jobs"
          value={show}
          onChange={setShow}
          options={[
            { value: 'todo', label: 'To do', count: count('todo') },
            { value: 'completed', label: 'Completed', count: count('completed') },
            { value: 'cancelled', label: 'Cancelled', count: count('cancelled') },
            { value: 'all', label: 'All', count: jobs.length },
          ]}
        />
        <Table
          caption="Your jobs"
          columns={columns}
          rows={visible}
          rowKey={(r) => r.service_request_id}
          initialSort={{ key: 'job', dir: 'desc' }}
          empty={show === 'todo' ? 'No jobs to do. Bid on open requests, or keep your free times up to date.' : 'No jobs here yet.'}
        />
      </section>

      <Modal
        open={Boolean(answering)}
        title={answering ? `${answering.accept ? 'Accept' : 'Decline'} ${fullName(answering.request.customer)}'s booking?` : ''}
        description={answering?.accept ? 'Name your price. The customer then pays it into escrow.' : answering ? 'The customer is told, and the time is free again.' : undefined}
        onClose={() => setAnswering(null)}
      >
        {answering?.accept && <AcceptForm request={answering.request} onDone={answered} />}
        {answering && !answering.accept && <DeclineButtons request={answering.request} onDone={answered} onCancel={() => setAnswering(null)} />}
      </Modal>
    </div>
  )
}

function AcceptForm({ request, onDone }) {
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(bookingAnswerSchema),
    defaultValues: { proposed_price: String(request.service.base_price), estimated_minutes: '' },
  })
  const err = (n) => errors[n]?.message
  const onSubmit = async (values) => {
    try {
      await api(`/requests/${request.service_request_id}/accept`, { method: 'POST', body: values })
      onDone(`Booking accepted at ${money(values.proposed_price)}. ${request.customer.first_name} can pay now.`)
    } catch (e) {
      const fields = Object.entries(e.fields ?? {})
      if (fields.length) fields.forEach(([k, message]) => setError(k, { message }))
      else setError('root', { message: e.message })
    }
  }
  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label="Your price in EGP" inputMode="decimal" hint={`The service starts at ${money(request.service.base_price)}.`} error={err('proposed_price')} {...register('proposed_price')} />
        <Field label="Time needed (minutes)" inputMode="numeric" error={err('estimated_minutes')} {...register('estimated_minutes')} />
      </div>
      {errors.root && <p role="alert" className="mb-4 text-sm text-danger">{errors.root.message}</p>}
      <div className="flex justify-end">
        <button type="submit" disabled={isSubmitting} className={`${button.accent} rounded-full`}>{isSubmitting ? 'Accepting…' : 'Accept booking'}</button>
      </div>
    </form>
  )
}

function DeclineButtons({ request, onDone, onCancel }) {
  const { user } = useAuth()
  const isCompanyTech = Boolean(user?.company_id)
  const [state, setState] = useState({ busy: false, error: '' })
  const decline = async () => {
    setState({ busy: true, error: '' })
    try {
      await api(`/requests/${request.service_request_id}/decline`, { method: 'POST' })
      onDone(
        isCompanyTech
          ? `You declined ${request.customer.first_name}'s booking. If a colleague is available, it was reassigned automatically.`
          : `You declined ${request.customer.first_name}'s booking. That time is free again.`,
      )
    } catch (e) {
      setState({ busy: false, error: e.message })
    }
  }
  return (
    <>
      {isCompanyTech && <p className="mb-3 text-xs text-muted">Since you work for a company, TechSync will automatically reassign this booking to an available colleague if one exists.</p>}
      {state.error && <p role="alert" className="mb-4 text-sm text-danger">{state.error}</p>}
      <div className="flex justify-end gap-3">
        <button type="button" onClick={onCancel} className={button.secondary}>Keep it</button>
        <button type="button" disabled={state.busy} onClick={decline} className={button.danger}>Decline booking</button>
      </div>
    </>
  )
}
