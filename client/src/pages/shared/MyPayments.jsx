import { useState } from 'react'
import { Link } from 'react-router'
import { ArrowDownLeft, ArrowUpRight, FileText, Scale } from 'lucide-react'
import Modal from '../../components/ui/Modal.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import { CogShape, DroneShape, HexNutShape, ParcelShape, ShapeStat } from '../../components/ui/Shapes.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Table from '../../components/ui/Table.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { useAuth } from '../../lib/auth/context.js'
import { dateShort, fullName, money, statusLabel } from '../../lib/format.js'
import { useApi } from '../../lib/useApi.js'

// Customer functionalities 7 and 9 (report §2.2): every payment the person made, for a job or a parts order,
// and the invoice behind a job's payment. A technician also sees the money paid to them. GET /payments/mine.
// Held = in escrow until the job is confirmed or the parts arrive (D-047).

// What the person moved: a buyer pays the amount less any reward (D-075); a technician is paid the full amount.
const sum = (list) => list.reduce((s, p) => s + p.amount - (p.direction === 'out' ? p.discount ?? 0 : 0), 0)

export default function MyPayments() {
  const { user } = useAuth()
  const { data, error, loading, reload } = useApi('/payments/mine')
  const [shown, setShown] = useState(null)
  const [disputing, setDisputing] = useState(null)
  const [notice, setNotice] = useState({ text: '', failed: false })

  if (error && !data) return <LoadError error={error} onRetry={reload} />
  if (loading && !data) return <Loading label="Loading your payments…" />

  const area = user.user_type
  const payments = data.payments
  const out = payments.filter((p) => p.direction === 'out')
  const incoming = payments.filter((p) => p.direction === 'in')
  const invoice = shown && payments.find((p) => p.payment_id === shown)

  const subjectLink = (p) => p.subject.type === 'request'
    ? <Link to={`/${area}/${area === 'customer' ? 'requests' : 'jobs'}/${p.subject.id}`} className="font-medium underline-offset-2 hover:underline">{p.subject.name}</Link>
    : <Link to={`/${area}/orders`} className="font-medium underline-offset-2 hover:underline">Parts from {p.subject.name}</Link>

  const columns = [
    { key: 'date', header: 'Date', cell: (p) => dateShort(p.created_at), sort: (p) => p.created_at },
    {
      key: 'what', header: 'For', cell: (p) => (
        <span className="flex items-center gap-2.5">
          <span className={`grid size-7 shrink-0 place-items-center rounded-full ${p.direction === 'in' ? 'bg-good/12 text-good' : 'bg-accent-soft text-accent-text'}`}>
            {p.direction === 'in' ? <ArrowDownLeft className="size-3.5" aria-label="Paid to you" /> : <ArrowUpRight className="size-3.5" aria-label="You paid" />}
          </span>
          <span className="min-w-0">
            <span className="block">{subjectLink(p)}</span>
            {p.subject.counterpart && <span className="block text-xs text-muted">{p.direction === 'in' ? 'from' : 'to'} {fullName(p.subject.counterpart)}</span>}
          </span>
        </span>
      ),
    },
    { key: 'method', header: 'Method', cell: (p) => (
      <span className="flex flex-col items-start gap-1">
        <Tag tone="neutral">{statusLabel(p.method)}</Tag>
        {p.reference_number && <span className="font-mono text-[11px] text-muted">{p.reference_number}</span>}
      </span>
    ) },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
    {
      key: 'invoice', header: 'Invoice', cell: (p) => p.invoice
        ? <button type="button" onClick={() => setShown(p.payment_id)} className="inline-flex cursor-pointer items-center gap-1 text-[13px] font-medium text-accent-text hover:underline" aria-label={`Invoice for ${p.subject.name}`}><FileText className="size-3.5" aria-hidden="true" />View</button>
        : <span className="text-xs text-muted">None</span>,
    },
    { key: 'amount', header: 'Amount', align: 'right', sort: (p) => p.amount, cell: (p) => p.direction === 'out' && p.discount > 0
      ? <span className="flex flex-col items-end"><span className="font-semibold">{money(p.amount - p.discount)}</span><span className="text-xs text-muted">{money(p.discount)} off with a reward</span></span>
      : <span className="font-semibold">{p.direction === 'in' ? '+' : ''}{money(p.amount)}</span> },
    {
      key: 'dispute', header: <span className="sr-only">Dispute</span>, align: 'right',
      cell: (p) => ['held', 'released'].includes(p.status)
        ? (
          <button
            type="button"
            onClick={() => setDisputing(p)}
            className="inline-flex cursor-pointer items-center gap-1 text-[12px] font-medium text-muted hover:text-ink"
            aria-label={`Open dispute for payment ${p.payment_id}`}
          >
            <Scale className="size-3.5" aria-hidden="true" />Dispute
          </button>
        )
        : null,
    },
  ]

  const pendingOut = out.filter((p) => p.status === 'pending')
  const escrowOut = out.filter((p) => p.status === 'held' && p.method !== 'cash')
  return (
    <div className="flex flex-col gap-5">
      {/* Paid money turns the cog, escrow holds the nut, refunds go back in the parcel, pay comes in by drone (D-055). */}
      <div className="grid items-center gap-x-6 gap-y-8 sm:grid-cols-3">
        <CogShape label="Paid" className="mx-auto max-w-[15rem]">
          <ShapeStat label="Paid" value={money(sum(out.filter((p) => p.status === 'released')))} note="Jobs confirmed and parts delivered" />
        </CogShape>
        <HexNutShape label="In escrow" className="mx-auto max-w-[15rem]">
          <ShapeStat
            label="In escrow"
            value={money(sum(escrowOut))}
            note={pendingOut.length ? `${money(sum(pendingOut))} awaiting verification` : 'Released when the work or parts arrive'}
          />
        </HexNutShape>
        {area === 'technician' ? (
          <DroneShape label="Paid to you" className="mx-auto max-w-[17rem]" cargo={<p className="shape-note leading-tight">{money(sum(incoming.filter((p) => p.status === 'held' && p.method !== 'cash')))} in escrow</p>}>
            <ShapeStat label="Paid to you" value={money(sum(incoming.filter((p) => p.status === 'released')))} />
          </DroneShape>
        ) : (
          <ParcelShape label="Refunded" className="mx-auto max-w-[14rem]">
            <ShapeStat label="Refunded" value={money(sum(out.filter((p) => p.status === 'refunded')))} note="Cancelled orders and jobs" />
          </ParcelShape>
        )}
      </div>
      <Notice {...notice} />
      <Table caption="Your payments" columns={columns} rows={payments} rowKey={(p) => p.payment_id} initialSort={{ key: 'date', dir: 'desc' }} empty="No payments yet. They show up here once you pay for a job or an order." />
      <Modal
        open={Boolean(invoice)}
        title={invoice ? `Invoice ${invoice.invoice.invoice_id}` : ''}
        description={invoice ? `${invoice.subject.name}, request ${invoice.subject.id}` : undefined}
        onClose={() => setShown(null)}
      >
        {invoice && <InvoiceCard payment={invoice} onClose={() => setShown(null)} />}
      </Modal>
      <Modal
        open={Boolean(disputing)}
        title={disputing ? `Open a dispute on payment #${disputing.payment_id}?` : ''}
        description={disputing ? `Staff will review ${money(disputing.amount)} for ${disputing.subject.name} and can refund or release escrow.` : undefined}
        onClose={() => setDisputing(null)}
      >
        {disputing && (
          <OpenDisputeForm
            payment={disputing}
            onCancel={() => setDisputing(null)}
            onDone={(id) => { setDisputing(null); setNotice({ text: `Dispute #${id} opened. TechSync staff will review it.`, failed: false }) }}
          />
        )}
      </Modal>
    </div>
  )
}

function OpenDisputeForm({ payment: p, onCancel, onDone }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { dispute } = await api('/disputes', {
        method: 'POST',
        body: {
          payment_id: p.payment_id,
          ...(p.subject.type === 'request' ? { request_id: p.subject.id } : {}),
          reason: reason.trim() || undefined,
        },
      })
      onDone(dispute.dispute_id)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">What went wrong? (optional)</span>
        <textarea
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Describe the issue for TechSync staff…"
          className="w-full rounded-md border border-line bg-card px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-accent"
        />
      </label>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={button.secondary}>Cancel</button>
        <button type="submit" disabled={busy} className={button.danger}>{busy ? 'Opening…' : 'Open dispute'}</button>
      </div>
    </form>
  )
}

function InvoiceCard({ payment: p, onClose }) {
  const i = p.invoice
  const hasDiscount = p.direction === 'out' && p.discount > 0
  return (
    <div>
      <div className="mb-4 flex justify-end">
        <StatusBadge status={i.status} />
      </div>
      <dl className="grid grid-cols-2 gap-y-3 text-sm">
        <dt className="text-muted">Sent</dt><dd className="text-right">{dateShort(i.submitted_at)}</dd>
        <dt className="text-muted">{p.direction === 'in' ? 'Customer' : 'Technician'}</dt><dd className="text-right">{p.subject.counterpart ? fullName(p.subject.counterpart) : '—'}</dd>
        <dt className="text-muted">Paid by</dt><dd className="text-right">{statusLabel(p.method)}</dd>
        {p.reference_number && <><dt className="text-muted">Reference</dt><dd className="text-right font-mono text-xs">{p.reference_number}</dd></>}
        {hasDiscount && <><dt className="text-muted">Reward</dt><dd className="text-right tabular-nums">−{money(p.discount)}</dd></>}
        <dt className="border-t border-dashed border-line pt-3 font-semibold">{hasDiscount ? 'You paid' : 'Total'}</dt>
        <dd className="border-t border-dashed border-line pt-3 text-right text-lg font-semibold tabular-nums">{money(hasDiscount ? i.amount - p.discount : i.amount)}</dd>
      </dl>
      <div className="mt-5 flex justify-end">
        <button type="button" onClick={onClose} className="cursor-pointer text-[13px] font-medium text-accent-text hover:underline">Close invoice</button>
      </div>
    </div>
  )
}
