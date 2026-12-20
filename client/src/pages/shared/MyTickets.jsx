import { useState } from 'react'
import { LifeBuoy, Send } from 'lucide-react'
import Field, { SelectField } from '../../components/ui/Field.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { api } from '../../lib/api.js'
import { dateShort, fullName } from '../../lib/format.js'
import { useApi } from '../../lib/useApi.js'

// Shared ticket submission page for Customers, Technicians, and Companies (D-128).
// GET /tickets/mine, POST /tickets -> reviewed by Admins & Support on /staff/tickets.

const KINDS = [
  { value: 'support', label: 'Support question' },
  { value: 'complaint', label: 'Complaint' },
]

export default function MyTickets() {
  const res = useApi('/tickets/mine')
  const [form, setForm] = useState({ ticket_kind: 'support', subject: '', body: '' })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  if (res.error && !res.data) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data) return <Loading label="Loading your tickets…" />

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    setNotice('')
    try {
      const { ticket } = await api('/tickets', { method: 'POST', body: form })
      res.setData((d) => ({ tickets: [ticket, ...d.tickets] }))
      setForm({ ticket_kind: 'support', subject: '', body: '' })
      setNotice(`Ticket #${ticket.ticket_id} submitted. TechSync admins and support have been notified.`)
    } catch (err) {
      setErrors(err.fields ?? { root: err.message })
    } finally {
      setBusy(false)
    }
  }

  const tickets = res.data.tickets

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start">
      <section aria-labelledby="my-tickets-title" className={`${frame.clipboard} is-deep`}>
        <FrameArt kind="clipboard" />
        <TileHeader id="my-tickets-title" title="Your support tickets" count={tickets.length} />
        <div className="px-6 pb-2"><Notice text={notice} /></div>
        {tickets.length === 0 ? (
          <p className="px-6 pb-6 text-sm text-muted">No tickets submitted yet. Use the form on the right to report an issue or ask TechSync admins for help.</p>
        ) : (
          <ul className="flex flex-col gap-2.5 px-4 pb-5">
            {tickets.map((t) => (
              <li key={t.ticket_id} className="rounded-[14px] bg-panel-solid px-4 py-3.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">#{t.ticket_id} · {t.subject}</p>
                  <div className="flex items-center gap-1.5">
                    <Tag tone={t.ticket_kind === 'complaint' ? 'critical' : 'accent'}>
                      {t.ticket_kind === 'complaint' ? 'Complaint' : 'Question'}
                    </Tag>
                    <StatusBadge status={t.status} />
                  </div>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-[13px] text-ink/90">{t.body}</p>
                <p className="mt-2 text-xs text-muted">
                  Opened {dateShort(t.created_at)}
                  {t.assigned_to ? ` · Assigned to ${fullName(t.assigned_to)}` : ' · Waiting for review'}
                  {t.is_escalated ? ' · Escalated to admins' : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={submit} noValidate className={`${frame.tower} is-deep px-6 py-6`}>
        <FrameArt kind="tower" />
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <LifeBuoy className="size-5 text-accent-text" aria-hidden="true" />
          Submit a ticket
        </h2>
        <p className="mt-1 mb-4 text-xs text-muted">Send a support question or complaint directly to TechSync admins and support.</p>
        <SelectField label="Type" options={KINDS} value={form.ticket_kind} onChange={set('ticket_kind')} error={errors.ticket_kind} />
        <Field label="Subject" placeholder="Short summary of your issue" value={form.subject} onChange={set('subject')} error={errors.subject} />
        <label className="mb-4 block">
          <span className="mb-1.5 block text-[13px]">Details</span>
          <textarea
            rows={4}
            value={form.body}
            onChange={set('body')}
            placeholder="Describe what happened, including any order or request numbers…"
            className={`w-full rounded-md border bg-card px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ink ${errors.body ? 'border-danger' : 'border-line'}`}
          />
          {errors.body && <span className="mt-1 block text-xs text-danger">{errors.body}</span>}
        </label>
        {errors.root && <p role="alert" className="mb-3 text-sm text-danger">{errors.root}</p>}
        <button type="submit" disabled={busy} className={`${button.accent} w-full rounded-full`}>
          <Send className="size-4" aria-hidden="true" />{busy ? 'Submitting…' : 'Submit ticket'}
        </button>
      </form>
    </div>
  )
}
