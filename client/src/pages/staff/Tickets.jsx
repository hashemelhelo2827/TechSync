import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Plus } from 'lucide-react'
import MessageLink from '../../components/domain/MessageLink.jsx'
import Field, { SelectField } from '../../components/ui/Field.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { api } from '../../lib/api.js'
import { useAuth } from '../../lib/auth/context.js'
import { date, dateShort, statusLabel } from '../../lib/format.js'
import { displayName, TYPE_LABEL, unfinished } from '../../lib/staff.js'
import { useApi } from '../../lib/useApi.js'

// Support functionalities 1, 2 and 5 (report §2.6): the ticket queue. The queue hangs on the tall clipboard, the
// vertical sheet's "checklist" frame (DECISIONS D-063); the open ticket sits beside it. GET /support/tickets,
// PATCH /support/tickets/:id; statuses and kinds report §3.12.2. ?ticket= names the open ticket.

const KIND = { complaint: 'Complaint', support: 'Question' }

export default function Tickets() {
  const { user: me } = useAuth()
  const [params, setParams] = useSearchParams()
  const openId = Number(params.get('ticket')) || null
  const [show, setShow] = useState('open')
  const [composing, setComposing] = useState(false)
  const [draft, setDraft] = useState({ ticket_kind: 'support', subject: '', body: '' })
  const [draftErr, setDraftErr] = useState({})
  const [sending, setSending] = useState(false)
  const res = useApi('/support/tickets')
  if (res.error && !res.data) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data) return <Loading label="Loading tickets…" />

  const submitStaffTicket = async (e) => {
    e.preventDefault()
    setSending(true)
    setDraftErr({})
    try {
      const { ticket: created } = await api('/tickets', { method: 'POST', body: draft })
      res.setData((d) => ({ tickets: [created, ...d.tickets] }))
      setDraft({ ticket_kind: 'support', subject: '', body: '' })
      setComposing(false)
      select(created.ticket_id)
    } catch (err) {
      setDraftErr(err.fields ?? { root: err.message })
    } finally {
      setSending(false)
    }
  }

  const all = res.data.tickets
  const FILTERS = [
    ['open', 'Open', unfinished],
    ['mine', 'Mine', (t) => unfinished(t) && t.assigned_to?.user_id === me.user_id],
    ['escalated', 'Escalated', (t) => unfinished(t) && t.is_escalated],
    ['finished', 'Done', (t) => !unfinished(t)],
    ['all', 'All', () => true],
  ]
  const test = FILTERS.find(([k]) => k === show)[2]
  const shown = all.filter(test)
  const ticket = all.find((t) => t.ticket_id === openId)
  const select = (id) => setParams((p) => { if (id) p.set('ticket', id); else p.delete('ticket'); return p }, { replace: true })
  const replace = (next) => res.setData((d) => ({ tickets: d.tickets.map((t) => (t.ticket_id === next.ticket_id ? next : t)) }))

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[26rem_minmax(0,1fr)] lg:items-start">
      <section aria-labelledby="queue-title" className={`${frame.clipboard} flex flex-col lg:min-h-[36rem]`}>
        <FrameArt kind="clipboard" tint={{ light: 'glacier', dark: 'royal' }} />
        <TileHeader id="queue-title" title="Ticket queue" count={shown.length}>
          <button type="button" onClick={() => { setDraftErr({}); setComposing((v) => !v) }} className={button.chip}>
            <Plus className="size-3.5" aria-hidden="true" />{composing ? 'Close' : 'New ticket'}
          </button>
        </TileHeader>
        {composing && (
          <form onSubmit={submitStaffTicket} noValidate className="mx-3 mb-3 rounded-[14px] border border-line bg-panel-solid p-3.5 text-sm">
            <p className="mb-2 text-xs font-semibold text-muted">Submit a ticket for admins to review</p>
            <SelectField
              label="Type"
              options={[{ value: 'support', label: 'Question' }, { value: 'complaint', label: 'Complaint' }]}
              value={draft.ticket_kind}
              onChange={(e) => setDraft((f) => ({ ...f, ticket_kind: e.target.value }))}
              error={draftErr.ticket_kind}
            />
            <Field label="Subject" value={draft.subject} onChange={(e) => setDraft((f) => ({ ...f, subject: e.target.value }))} error={draftErr.subject} />
            <label className="mb-3 block">
              <span className="mb-1 block text-[13px]">Details</span>
              <textarea rows={3} value={draft.body} onChange={(e) => setDraft((f) => ({ ...f, body: e.target.value }))} className="w-full rounded-md border border-line bg-card px-3 py-2 text-sm" />
              {draftErr.body && <span className="mt-1 block text-xs text-danger">{draftErr.body}</span>}
            </label>
            {draftErr.root && <p role="alert" className="mb-2 text-xs text-danger">{draftErr.root}</p>}
            <button type="submit" disabled={sending} className={`${button.accent} w-full rounded-full`}>
              {sending ? 'Submitting…' : 'Submit for admin review'}
            </button>
          </form>
        )}
        <div className="px-3 pb-3">
          <Segmented label="Show" value={show} onChange={setShow} options={FILTERS.map(([value, label, f]) => ({ value, label, count: all.filter(f).length }))} />
        </div>
        {shown.length === 0 ? <p className="px-6 py-6 text-sm text-muted">{show === 'open' ? 'Every ticket is answered.' : 'Nothing to show.'}</p> : (
          <ul className="flex flex-col gap-1 px-3 pb-4">
            {shown.map((t) => (
              <li key={t.ticket_id}>
                <button type="button" onClick={() => select(t.ticket_id)} aria-current={t.ticket_id === openId ? 'true' : undefined}
                  className={`flex w-full cursor-pointer flex-col gap-1 rounded-[14px] px-3 py-2.5 text-left hover:bg-select focus-visible:outline-2 focus-visible:outline-accent ${t.ticket_id === openId ? 'bg-select' : ''}`}>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-sm font-medium">{t.subject}</span>
                    <span className="shrink-0 text-xs text-muted tabular-nums">{dateShort(t.created_at)}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                    {displayName(t.author)}
                    <StatusBadge status={t.status} />
                    {t.is_escalated && unfinished(t) && <Tag tone="critical">Escalated</Tag>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {ticket ? <TicketDetail key={ticket.ticket_id} ticket={ticket} me={me} onChange={replace} onClose={() => select(null)} /> : (
        <section aria-label="Ticket" className={`${frame.track} px-7 py-8`}>
          <FrameArt kind="track" />
          <p className="font-semibold">Pick a ticket</p>
          <p className="mt-1 text-sm text-muted">What the person wrote, who is handling it, and the next step appear here.</p>
        </section>
      )}
    </div>
  )
}

function TicketDetail({ ticket: t, me, onChange, onClose }) {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState({ text: '', failed: false })
  const mine = t.assigned_to?.user_id === me.user_id
  const open = unfinished(t)

  const send = async (body, done) => {
    setBusy(true)
    try {
      const { ticket } = await api(`/support/tickets/${t.ticket_id}`, { method: 'PATCH', body })
      onChange(ticket)
      setNotice({ text: done, failed: false })
    } catch (e) {
      setNotice({ text: e.message, failed: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="ticket-title" className={`${frame.track} px-7 py-6`}>
      <FrameArt kind="track" />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="ticket-title" className="text-lg font-semibold">{t.subject}</h2>
          <p className="mt-0.5 text-xs text-muted">Ticket #{t.ticket_id}, sent {date(t.created_at)}{t.closed_at ? `, finished ${date(t.closed_at)}` : ''}</p>
        </div>
        <button type="button" onClick={onClose} className={button.chip}>Close</button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <StatusBadge status={t.status} />
        <Tag tone="accent">{KIND[t.ticket_kind] ?? statusLabel(t.ticket_kind)}</Tag>
        {t.is_escalated && <Tag tone="critical">Escalated</Tag>}
      </div>

      <blockquote className="mt-5 max-w-prose border-l-2 border-accent pl-4 text-[15px] leading-relaxed">{t.body}</blockquote>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
        <span>
          From {displayName(t.author)} ({TYPE_LABEL[t.author.user_type].toLowerCase()}).{' '}
          <Link to={`/staff/users?user=${t.author.user_id}`} className="font-medium text-ink underline underline-offset-2">See their account</Link>
        </span>
        <MessageLink person={t.author} />
      </p>
      <p className="mt-1 text-sm text-muted">
        {t.assigned_to ? <>Handled by <span className="font-medium text-ink">{mine ? 'you' : displayName(t.assigned_to)}</span>.</> : 'Nobody has taken it yet.'}
      </p>

      {t.status !== 'closed' && (
        <div className="mt-5 flex flex-wrap gap-2">
          {open && !mine && <button type="button" disabled={busy} className={button.smallAccent} onClick={() => send({ assign_to_me: true }, 'The ticket is yours.')}>Take it</button>}
          {t.status === 'open' && <button type="button" disabled={busy} className={button.small} onClick={() => send({ status: 'in_progress' }, 'Marked as in progress.')}>Start working on it</button>}
          {open && <button type="button" disabled={busy} className={mine ? button.smallAccent : button.small} onClick={() => send({ status: 'resolved' }, 'Ticket resolved.')}>Resolve</button>}
          <button type="button" disabled={busy} className={button.small} onClick={() => send({ status: 'closed' }, 'Ticket closed.')}>Close ticket</button>
          {open && (
            <button type="button" disabled={busy} className={button.small}
              onClick={() => send({ is_escalated: !t.is_escalated }, t.is_escalated ? 'No longer escalated.' : 'Escalated to an admin.')}>
              {t.is_escalated ? 'Remove escalation' : 'Escalate'}
            </button>
          )}
        </div>
      )}
      <Notice text={notice.text} failed={notice.failed} className="mt-2" />
    </section>
  )
}
