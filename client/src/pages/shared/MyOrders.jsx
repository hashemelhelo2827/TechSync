import { useState } from 'react'
import { ChevronDown, Package, Star } from 'lucide-react'
import AddTile from '../../components/ui/AddTile.jsx'
import { SelectField } from '../../components/ui/Field.jsx'
import Modal from '../../components/ui/Modal.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { useAuth } from '../../lib/auth/context.js'
import { dateShort, money, number, statusLabel } from '../../lib/format.js'
import { fullAddress } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Customer functionality 9, Technician functionality 8 (report §2.2, §2.3): the spare-parts orders this person
// placed, each with its company, lines and payment. GET /orders/mine. The company moves an order from placed to
// shipped to delivered; the payment is held until it is delivered (D-047).

const STEPS = ['placed', 'shipped', 'delivered']
const FILTERS = [
  { value: 'open', label: 'On the way', test: (o) => o.status === 'placed' || o.status === 'shipped' },
  { value: 'delivered', label: 'Delivered', test: (o) => o.status === 'delivered' },
  { value: 'cancelled', label: 'Cancelled', test: (o) => o.status === 'cancelled' },
  { value: 'all', label: 'All', test: () => true },
]

export default function MyOrders() {
  const { user } = useAuth()
  const { data, error, loading, reload, setData } = useApi('/orders/mine')
  const [filter, setFilter] = useState('open')
  const [reviewing, setReviewing] = useState(null)
  const [notice, setNotice] = useState({ text: '', failed: false })

  if (error && !data) return <LoadError error={error} onRetry={reload} />
  if (loading && !data) return <Loading label="Loading your orders…" />

  const orders = data.orders
  const shown = orders.filter(FILTERS.find((f) => f.value === filter).test)
  const spent = orders
    .filter((o) => o.status !== 'cancelled')
    .reduce((s, o) => s + Number(o.total_price) - Number(o.payment?.discount ?? 0), 0)

  const handleUpdated = (updated, text) => {
    setData((d) => ({ orders: d.orders.map((o) => (o.order_id === updated.order_id ? updated : o)) }))
    setNotice({ text, failed: false })
  }

  return (
    <div className="flex flex-col gap-5">
      <AddTile to={`/${user.user_type}/parts`} title="Order parts" note="Browse what companies have in stock" className="self-start" />
      <Notice {...notice} />
      <section aria-labelledby="orders-title" className={frame.conveyor}>
        <FrameArt kind="conveyor" />
        <TileHeader id="orders-title" title="Your orders" count={shown.length} note={orders.length ? `${number(orders.length)} in all, ${money(spent)} spent` : undefined}>
          <div role="radiogroup" aria-label="Show" className="flex gap-1">
            {FILTERS.map((f) => (
              <button key={f.value} type="button" role="radio" aria-checked={filter === f.value} onClick={() => setFilter(f.value)}
                className={`h-8 cursor-pointer rounded-full px-3 text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink ${filter === f.value ? 'bg-accent text-accent-ink' : 'text-muted hover:bg-select hover:text-ink'}`}>
                {f.label}
              </button>
            ))}
          </div>
        </TileHeader>
        {shown.length === 0 ? (
          <p className="px-6 pt-4 pb-10 text-center text-sm text-muted">
            {orders.length === 0 ? 'You haven’t ordered parts yet. Order from the parts catalog and track it here.' : 'No orders here. Try another filter.'}
          </p>
        ) : (
          <ul className="flex flex-col gap-2 px-3 pb-3">
            {shown.map((o) => <OrderRow key={o.order_id} order={o} onReview={setReviewing} onUpdated={handleUpdated} onError={(text) => setNotice({ text, failed: true })} />)}
          </ul>
        )}
      </section>
      <Modal
        open={Boolean(reviewing)}
        title={reviewing ? `Review order #${reviewing.order_id}` : ''}
        description={reviewing ? `Share feedback on ${reviewing.company.company_name} or a part you received.` : undefined}
        onClose={() => setReviewing(null)}
      >
        {reviewing && (
          <OrderReviewForm
            order={reviewing}
            onDone={(msg) => { setReviewing(null); setNotice({ text: msg, failed: false }) }}
          />
        )}
      </Modal>
    </div>
  )
}

function OrderRow({ order: o, onReview, onUpdated, onError }) {
  const [open, setOpen] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [busy, setBusy] = useState(false)
  const items = o.items.reduce((s, i) => s + i.qty, 0)
  const step = STEPS.indexOf(o.status)

  const cancelOrder = async () => {
    setBusy(true)
    try {
      const { order: updated } = await api(`/orders/${o.order_id}/cancel`, { method: 'PATCH' })
      setConfirmCancel(false)
      onUpdated(updated, `Order #${o.order_id} cancelled.${updated.payment?.status === 'refunded' ? ' Your payment is refunded.' : ''}`)
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className="rounded-[16px] bg-panel-solid">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="flex w-full cursor-pointer flex-wrap items-center gap-x-4 gap-y-2 rounded-[16px] px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-accent-soft text-accent-text"><Package className="size-5" aria-hidden="true" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Order {o.order_id} from {o.company.company_name}</span>
          <span className="block text-xs text-muted">{dateShort(o.order_date)}, {items === 1 ? '1 part' : `${items} parts`}</span>
        </span>
        {o.status === 'cancelled' ? <StatusBadge status="cancelled" /> : <Steps step={step} />}
        <span className="w-28 text-right text-sm font-semibold tabular-nums">{money(o.total_price)}</span>
        <ChevronDown className={`size-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="grid gap-4 border-t border-line px-4 py-4 text-sm md:grid-cols-[minmax(0,1fr)_240px]">
          <table className="w-full text-left">
            <caption className="sr-only">Parts in order {o.order_id}</caption>
            <thead><tr className="text-xs text-muted"><th className="pb-1.5 font-medium">Part</th><th className="pb-1.5 text-right font-medium">Qty</th><th className="pb-1.5 text-right font-medium">Each</th></tr></thead>
            <tbody>
              {o.items.map((i) => (
                <tr key={i.part_id}><td className="py-1">{i.name}</td><td className="py-1 text-right tabular-nums">{i.qty}</td><td className="py-1 text-right tabular-nums">{money(i.unit_price_at_order)}</td></tr>
              ))}
            </tbody>
          </table>
          <dl className="flex flex-col gap-2 text-[13px]">
            <div><dt className="text-xs text-muted">Deliver to</dt><dd>{fullAddress(o)}</dd></div>
            {o.payment && (
              <div><dt className="text-xs text-muted">Payment</dt>
                <dd className="mt-1 flex flex-wrap items-center gap-2">
                  <Tag tone={o.payment.status === 'held' ? 'brass' : o.payment.status === 'released' ? 'good' : 'neutral'}>{statusLabel(o.payment.status)}</Tag>
                  <span className="text-muted">by {o.payment.method}</span>
                  {o.payment.discount > 0 && <span className="text-muted">, {money(o.payment.discount)} off with a reward</span>}
                </dd>
                {o.payment.reference_number && <p className="mt-1 font-mono text-xs text-muted">Ref: {o.payment.reference_number}</p>}
                {o.payment.status === 'held' && <p className="mt-1 text-xs text-muted">The company is paid when the parts arrive.</p>}
                {o.payment.status === 'pending' && <p className="mt-1 text-xs text-muted">Waiting for TechSync staff to verify your transfer reference.</p>}
                {o.payment.status === 'refunded' && <p className="mt-1 text-xs text-muted">This payment was refunded{o.payment.discount > 0 ? ' and your reward returned' : ''}.</p>}
              </div>
            )}
            {o.status === 'delivered' && (
              <div className="pt-2">
                <button type="button" onClick={() => onReview(o)} className={button.smallAccent}>
                  <Star className="size-3.5" aria-hidden="true" />Review order
                </button>
              </div>
            )}
            {o.status === 'placed' && (
              <div className="pt-2">
                {confirmCancel ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" disabled={busy} onClick={cancelOrder} className={`${button.danger} h-8 rounded-full px-3 text-xs`}>
                      {busy ? 'Cancelling…' : 'Confirm cancel'}
                    </button>
                    <button type="button" disabled={busy} onClick={() => setConfirmCancel(false)} className={`${button.chip} h-8 px-3 text-xs`}>
                      Keep
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setConfirmCancel(true)} className={`${button.small} text-danger`}>
                    Cancel order
                  </button>
                )}
              </div>
            )}
          </dl>
        </div>
      )}
    </li>
  )
}

// Placed, shipped, delivered as three joined dots; the word says where the order is.
function OrderReviewForm({ order: o, onDone }) {
  const targets = [
    { value: `company:${o.company.user_id}`, label: `Company: ${o.company.company_name}` },
    ...o.items.map((i) => ({ value: `part:${i.part_id}`, label: `Part: ${i.name}` })),
  ]
  const [target, setTarget] = useState(targets[0].value)
  const [rating, setRating] = useState('5')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const [kind, rawId] = target.split(':')
    try {
      await api('/reviews', {
        method: 'POST',
        body: {
          order_id: o.order_id,
          rating: Number(rating),
          comment: comment.trim() || undefined,
          ...(kind === 'company' ? { company_id: Number(rawId) } : { part_id: Number(rawId) }),
        },
      })
      onDone('Thanks! Your review has been posted.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <SelectField label="What are you reviewing?" options={targets} value={target} onChange={(e) => setTarget(e.target.value)} />
      <SelectField
        label="Rating"
        options={[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} ${n === 1 ? 'star' : 'stars'}` }))}
        value={rating}
        onChange={(e) => setRating(e.target.value)}
      />
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Comment (optional)</span>
        <textarea
          rows={3}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="How was the quality and delivery?"
          className="w-full rounded-md border border-line bg-card px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-accent"
        />
      </label>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="submit" disabled={busy} className={`${button.accent} rounded-full`}>{busy ? 'Sending…' : 'Post review'}</button>
      </div>
    </form>
  )
}

function Steps({ step }) {
  return (
    <span className="flex items-center gap-2">
      <span className="flex items-center" aria-hidden="true">
        {STEPS.map((s, i) => (
          <span key={s} className="flex items-center">
            {i > 0 && <span className={`h-0.5 w-4 ${i <= step ? 'bg-accent' : 'bg-line'}`} />}
            <span className={`size-2.5 rounded-full ${i <= step ? 'bg-accent' : 'bg-line'}`} />
          </span>
        ))}
      </span>
      <span className="w-16 text-xs font-medium">{statusLabel(STEPS[step])}</span>
    </span>
  )
}

