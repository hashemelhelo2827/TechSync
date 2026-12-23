import { useId, useState } from 'react'
import { Link } from 'react-router'
import FrameArt from '../../components/ui/FrameArt.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { api } from '../../lib/api.js'
import { dateShort, money, statusLabel } from '../../lib/format.js'
import { displayName, undecided } from '../../lib/staff.js'
import { useApi } from '../../lib/useApi.js'

// Admin functionality 6 and Support functionality 3 (report §2.5, §2.6): disputes over a payment, the job
// behind it, or both (report §4 "disputes"). Each dispute is a threaded bolt, the vertical sheet's job timeline
// (DECISIONS D-063): its title in the head, and down the shank what happened, then the decision.
// GET /staff/disputes, PATCH /staff/disputes/:id; statuses report §3.12.2.

const FILTERS = [['undecided', 'To decide'], ['decided', 'Decided'], ['all', 'All']]

export default function Disputes() {
  const res = useApi('/staff/disputes')
  const [show, setShow] = useState('undecided')
  if (res.error && !res.data) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data) return <Loading label="Loading disputes…" />

  const all = res.data.disputes
  const pick = (f) => all.filter((d) => f === 'all' || (f === 'undecided') === undecided(d))
  const shown = pick(show)
  const replace = (dispute) => res.setData((d) => ({ disputes: d.disputes.map((x) => (x.dispute_id === dispute.dispute_id ? dispute : x)) }))

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-sm text-muted">A customer or buyer disputes a payment or a job. Look at what happened, then resolve it for them or reject it, saying why.</p>
        <Segmented label="Show" value={show} onChange={setShow} options={FILTERS.map(([value, label]) => ({ value, label, count: pick(value).length }))} />
      </div>
      {shown.length === 0 ? <p className="py-10 text-center text-sm text-muted">{show === 'undecided' ? 'No dispute is waiting for a decision.' : 'Nothing to show.'}</p> : (
        <ul className="grid grid-cols-1 items-start gap-6 md:grid-cols-2 2xl:grid-cols-3">
          {shown.map((d) => <li key={d.dispute_id} className="min-w-0"><DisputeBolt dispute={d} onChange={replace} /></li>)}
        </ul>
      )}
    </div>
  )
}

// What the dispute is about, in steps, oldest first. A dispute has no date of its own (report §3.12 row 38).
function steps(d) {
  const out = []
  if (d.order) out.push({ label: `Order #${d.order.order_id} placed with ${displayName(d.order.company)}`, at: d.order.order_date })
  if (d.payment) out.push({ label: `${money(d.payment.amount)} paid by ${d.payment.method}, now ${d.payment.status}`, at: d.payment.created_at })
  if (d.request) d.request.events.filter((e) => e.status !== 'open').forEach((e) => out.push({ label: `Job ${statusLabel(e.status).toLowerCase()}`, at: e.happened_at }))
  if (d.order && d.order.status !== 'placed') out.push({ label: `Order ${d.order.status}`, at: null })
  out.sort((a, b) => {
    if (a.at && b.at) return a.at.localeCompare(b.at)
    if (a.at) return -1
    if (b.at) return 1
    return 0
  })
  out.push({ label: `Dispute raised by ${displayName(d.raised_by)}`, at: null, mark: true })
  if (d.status !== 'open') out.push({ label: d.status === 'investigating' ? 'Staff are investigating' : `${statusLabel(d.status)}: ${d.resolution}`, at: d.resolved_at, mark: true })
  return out
}

function DisputeBolt({ dispute: d, onChange }) {
  const titleId = useId()
  const noteId = useId()
  const [note, setNote] = useState('')
  const [paymentAction, setPaymentAction] = useState('none')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState({ text: '', failed: false })
  const about = d.request ? `${d.request.service}, request #${d.request.service_request_id}` : d.order ? `Order #${d.order.order_id}` : `Payment #${d.payment.payment_id}`
  const against = d.payment?.payee ?? d.order?.company
  const canRefundPayment = d.payment && ['pending', 'held'].includes(d.payment.status)
  const canReleasePayment = d.payment && d.payment.status === 'held'

  const move = async (status) => {
    setBusy(true)
    try {
      const { dispute } = await api(`/staff/disputes/${d.dispute_id}`, {
        method: 'PATCH',
        body: { status, resolution: note, payment_action: status === 'investigating' ? 'none' : paymentAction },
      })
      onChange(dispute)
      if (status !== 'investigating') {
        setNote('')
        setPaymentAction('none')
      }
      setNotice({ text: status === 'investigating' ? 'Marked as being investigated.' : `Dispute ${status}.`, failed: false })
    } catch (e) {
      setNotice({ text: e.message, failed: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <article aria-labelledby={titleId} className={`${frame.bolt} flex flex-col`}>
      <FrameArt kind="bolt" />
      {/* the hex head: 58px tall (FrameArt bolt) */}
      <div className="flex h-[54px] items-center justify-between gap-3 px-6">
        <h2 id={titleId} className="min-w-0 truncate text-[15px] font-semibold">#{d.dispute_id} {about}</h2>
        <StatusBadge status={d.status} />
      </div>
      <div className="flex flex-col gap-4 px-10 pt-5 pb-8">
        <p className="text-sm">
          {displayName(d.raised_by)} disputes {d.payment ? money(d.payment.amount) : 'this job'}
          {against ? <> paid to <span className="font-medium">{displayName(against)}</span></> : null}.
          {' '}<Link to={`/staff/users?user=${d.raised_by.user_id}`} className="text-[13px] font-medium underline underline-offset-2">See their account</Link>
        </p>
        <ol className="flex flex-col gap-2 border-l border-line pl-4">
          {steps(d).map((s, i) => (
            <li key={i} className="relative text-[13px]">
              <span className={`absolute top-1.5 -left-[21px] size-2 rounded-full ${s.mark ? 'bg-accent' : 'bg-line'}`} aria-hidden="true" />
              <span className={s.mark ? 'font-medium' : ''}>{s.label}</span>
              {s.at && <span className="text-muted">, {dateShort(s.at)}</span>}
            </li>
          ))}
        </ol>
        {undecided(d) && (
          <div className="flex flex-col gap-2">
            <label htmlFor={noteId} className="text-[13px] font-medium">What was decided</label>
            <textarea id={noteId} rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: refunded in full, the part never arrived."
              className="w-full rounded-md border border-line bg-card px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink" />
            {(canRefundPayment || canReleasePayment) && (
              <div className="flex flex-wrap gap-3 text-xs">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="radio" name={`pay-${d.dispute_id}`} checked={paymentAction === 'none'} onChange={() => setPaymentAction('none')} className="accent-[var(--accent)]" />
                  Leave escrow unchanged
                </label>
                {canRefundPayment && (
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input type="radio" name={`pay-${d.dispute_id}`} checked={paymentAction === 'refund'} onChange={() => setPaymentAction('refund')} className="accent-[var(--accent)]" />
                    Refund payment
                  </label>
                )}
                {canReleasePayment && (
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input type="radio" name={`pay-${d.dispute_id}`} checked={paymentAction === 'release'} onChange={() => setPaymentAction('release')} className="accent-[var(--accent)]" />
                    Release escrow
                  </label>
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => move('resolved')} className={button.smallAccent}>Resolve for {displayName(d.raised_by).split(' ')[0]}</button>
              <button type="button" disabled={busy} onClick={() => move('rejected')} className={button.small}>Reject</button>
              {d.status === 'open' && <button type="button" disabled={busy} onClick={() => move('investigating')} className={button.small}>Start investigating</button>}
            </div>
          </div>
        )}
        <Notice text={notice.text} failed={notice.failed} />
      </div>
    </article>
  )
}
