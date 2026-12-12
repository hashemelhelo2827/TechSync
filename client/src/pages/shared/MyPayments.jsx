import { useState } from 'react'
import { Link } from 'react-router'
import { ArrowDownLeft, ArrowUpRight, FileText } from 'lucide-react'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import { CogShape, DroneShape, HexNutShape, ParcelShape, ShapeStat } from '../../components/ui/Shapes.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Table from '../../components/ui/Table.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { useAuth } from '../../lib/auth/context.js'
import { dateShort, fullName, money, statusLabel } from '../../lib/format.js'
import { useApi } from '../../lib/useApi.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Customer functionalities 7 and 9 (report §2.2): every payment the person made, for a job or a parts order,
// and the invoice behind a job's payment. A technician also sees the money paid to them. GET /payments/mine.
// Held = in escrow until the job is confirmed or the parts arrive (D-047).

// What the person moved: a buyer pays the amount less any reward (D-075); a technician is paid the full amount.
const sum = (list) => list.reduce((s, p) => s + p.amount - (p.direction === 'out' ? p.discount ?? 0 : 0), 0)

export default function MyPayments() {
  const { user } = useAuth()
  const { data, error, loading, reload } = useApi('/payments/mine')
  const [shown, setShown] = useState(null)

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
    { key: 'method', header: 'Method', cell: (p) => <Tag tone="neutral">{statusLabel(p.method)}</Tag> },
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
    {
      key: 'invoice', header: 'Invoice', cell: (p) => p.invoice
        ? <button type="button" onClick={() => setShown(p.payment_id)} className="inline-flex cursor-pointer items-center gap-1 text-[13px] font-medium text-accent-text hover:underline" aria-label={`Invoice for ${p.subject.name}`}><FileText className="size-3.5" aria-hidden="true" />View</button>
        : <span className="text-xs text-muted">None</span>,
    },
    { key: 'amount', header: 'Amount', align: 'right', sort: (p) => p.amount, cell: (p) => p.direction === 'out' && p.discount > 0
      ? <span className="flex flex-col items-end"><span className="font-semibold">{money(p.amount - p.discount)}</span><span className="text-xs text-muted">{money(p.discount)} off with a reward</span></span>
      : <span className="font-semibold">{p.direction === 'in' ? '+' : ''}{money(p.amount)}</span> },
  ]

  return (
    <div className="flex flex-col gap-5">
      {/* Paid money turns the cog, escrow holds the nut, refunds go back in the parcel, pay comes in by drone (D-055). */}
      <div className="grid items-center gap-x-6 gap-y-8 sm:grid-cols-3">
        <CogShape label="Paid" className="mx-auto max-w-[15rem]">
          <ShapeStat label="Paid" value={money(sum(out.filter((p) => p.status === 'released')))} note="Jobs confirmed and parts delivered" />
        </CogShape>
        <HexNutShape label="In escrow" className="mx-auto max-w-[15rem]">
          <ShapeStat label="In escrow" value={money(sum(out.filter((p) => p.status === 'held')))} note="Released when the work or parts arrive" />
        </HexNutShape>
        {area === 'technician' ? (
          <DroneShape label="Paid to you" className="mx-auto max-w-[17rem]" cargo={<p className="shape-note leading-tight">{money(sum(incoming.filter((p) => p.status === 'held')))} in escrow</p>}>
            <ShapeStat label="Paid to you" value={money(sum(incoming.filter((p) => p.status === 'released')))} />
          </DroneShape>
        ) : (
          <ParcelShape label="Refunded" className="mx-auto max-w-[14rem]">
            <ShapeStat label="Refunded" value={money(sum(out.filter((p) => p.status === 'refunded')))} note="Cancelled orders and jobs" />
          </ParcelShape>
        )}
      </div>
      <Table caption="Your payments" columns={columns} rows={payments} rowKey={(p) => p.payment_id} initialSort={{ key: 'date', dir: 'desc' }} empty="No payments yet. They show up here once you pay for a job or an order." />
      {invoice && <InvoiceCard payment={invoice} onClose={() => setShown(null)} />}
    </div>
  )
}

function InvoiceCard({ payment: p, onClose }) {
  const i = p.invoice
  return (
    <section aria-labelledby="invoice-title" className={`${frame.clipboard} relative p-6 sm:ml-auto sm:w-[420px]`}>
      <FrameArt kind="clipboard" />
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="invoice-title" className="text-[15px] font-semibold">Invoice {i.invoice_id}</h2>
          <p className="text-[13px] text-muted">{p.subject.name}, request {p.subject.id}</p>
        </div>
        <StatusBadge status={i.status} />
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-y-3 text-sm">
        <dt className="text-muted">Sent</dt><dd className="text-right">{dateShort(i.submitted_at)}</dd>
        <dt className="text-muted">Technician</dt><dd className="text-right">{p.subject.counterpart ? fullName(p.subject.counterpart) : ''}</dd>
        <dt className="text-muted">Paid by</dt><dd className="text-right">{statusLabel(p.method)}</dd>
        {p.discount > 0 && <><dt className="text-muted">Reward</dt><dd className="text-right tabular-nums">−{money(p.discount)}</dd></>}
        <dt className="border-t border-dashed border-line pt-3 font-semibold">Total</dt><dd className="border-t border-dashed border-line pt-3 text-right text-lg font-semibold tabular-nums">{money(i.amount)}</dd>
      </dl>
      <button type="button" onClick={onClose} className="mt-5 cursor-pointer text-[13px] font-medium text-accent-text hover:underline">Close invoice</button>
    </section>
  )
}
