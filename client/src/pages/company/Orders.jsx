import { useMemo, useState } from 'react'
import { Check, Truck } from 'lucide-react'
import MessageLink from '../../components/domain/MessageLink.jsx'
import Modal from '../../components/ui/Modal.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Table from '../../components/ui/Table.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { isOpenOrder } from '../../lib/company.js'
import { dateShort, fullName, money, statusLabel } from '../../lib/format.js'
import { fullAddress } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'

// Company functionality 6 / Supplier functionality 6 (report §2.4): orders placed with this company and
// their fulfilment. GET /companies/me/orders, PATCH /companies/me/orders/:id (DECISIONS D-035).

const FILTERS = {
  open: (o) => isOpenOrder(o),
  delivered: (o) => o.status === 'delivered',
  cancelled: (o) => o.status === 'cancelled',
  all: () => true,
}

const ACTION_DONE = { shipped: 'marked as shipped', delivered: 'marked as delivered', cancelled: 'cancelled' }

export default function Orders() {
  const { data, error, loading, reload, setData } = useApi('/companies/me/orders')
  const [show, setShow] = useState('open')
  const [busy, setBusy] = useState(null)
  const [confirmCancel, setConfirmCancel] = useState(null)
  const [notice, setNotice] = useState({ text: '', failed: false })

  const orders = useMemo(() => data?.orders ?? [], [data])
  const visible = useMemo(() => orders.filter(FILTERS[show]), [orders, show])
  const count = (key) => orders.filter(FILTERS[key]).length

  if (error && !data) return <LoadError error={error} onRetry={reload} />
  if (loading && !data) return <Loading label="Loading your orders…" />

  const move = async (order, status) => {
    setBusy(order.order_id)
    try {
      const { order: saved } = await api(`/companies/me/orders/${order.order_id}`, { method: 'PATCH', body: { status } })
      setData((d) => ({ orders: d.orders.map((o) => (o.order_id === saved.order_id ? saved : o)) }))
      setNotice({ text: `Order ${order.order_id} ${ACTION_DONE[status]}.${saved.bonus > 0 ? ` Your ${money(saved.bonus)} payout bonus was added to its payment.` : ''}`, failed: false })
    } catch (e) {
      setNotice({ text: e.message, failed: true })
    } finally {
      setBusy(null)
    }
  }

  const columns = [
    {
      key: 'order', header: 'Order', sort: (o) => o.order_date,
      cell: (o) => (
        <div className="whitespace-nowrap">
          <p className="font-medium">#{o.order_id}</p>
          <p className="text-xs text-muted">{dateShort(o.order_date)}</p>
        </div>
      ),
    },
    {
      key: 'buyer', header: 'Buyer', sort: (o) => fullName(o.placed_by),
      cell: (o) => (
        <div className="flex items-center gap-2 whitespace-nowrap">
          <div>
            <p>{fullName(o.placed_by)}</p>
            <p className="text-xs text-muted">
              {o.placed_by?.user_type ? statusLabel(o.placed_by.user_type) : '—'}
              {o.placed_by?.phone_number ? ` · ${o.placed_by.phone_number}` : ''}
            </p>
          </div>
          {o.placed_by && <MessageLink person={o.placed_by} />}
        </div>
      ),
    },
    {
      key: 'items', header: 'Items',
      cell: (o) => (
        <ul className="min-w-44 text-[13px]">
          {o.items.map((i) => <li key={i.part_id}>{i.name} <span className="text-muted">× {i.qty}</span></li>)}
        </ul>
      ),
    },
    {
      key: 'to', header: 'Deliver to',
      cell: (o) => <span className="text-[13px]">{fullAddress(o)}</span>,
    },
    { key: 'total', header: 'Total', align: 'right', sort: (o) => o.total_price, cell: (o) => <span className="whitespace-nowrap">{money(o.total_price)}</span> },
    {
      key: 'status', header: 'Status',
      cell: (o) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={o.status} />
          {o.payment_status && (
            <Tag tone={o.payment_status === 'released' ? 'good' : o.payment_status === 'held' ? 'accent' : o.payment_status === 'pending' ? 'brass' : 'neutral'}>
              {statusLabel(o.payment_status)}
            </Tag>
          )}
        </div>
      ),
    },
    {
      key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right',
      cell: (o) => (
        <div className="flex justify-end gap-2 whitespace-nowrap">
          {o.status === 'placed' && (
            <>
              <button
                type="button"
                disabled={busy === o.order_id || o.payment_status === 'pending'}
                title={o.payment_status === 'pending' ? 'Waiting for staff payment verification' : undefined}
                onClick={() => move(o, 'shipped')}
                className={button.smallPrimary}
                aria-label={`Mark order ${o.order_id} as shipped`}
              >
                <Truck aria-hidden="true" /> Mark shipped
              </button>
              <button type="button" disabled={busy === o.order_id} onClick={() => setConfirmCancel(o)} className={button.small} aria-label={`Cancel order ${o.order_id}`}>
                Cancel
              </button>
            </>
          )}
          {o.status === 'shipped' && (
            <button type="button" disabled={busy === o.order_id} onClick={() => move(o, 'delivered')} className={button.smallPrimary} aria-label={`Mark order ${o.order_id} as delivered`}>
              <Check aria-hidden="true" /> Mark delivered
            </button>
          )}
        </div>
      ),
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <Segmented
        label="Show orders"
        value={show}
        onChange={setShow}
        options={[
          { value: 'open', label: 'To fulfil', count: count('open') },
          { value: 'delivered', label: 'Delivered', count: count('delivered') },
          { value: 'cancelled', label: 'Cancelled', count: count('cancelled') },
          { value: 'all', label: 'All', count: orders.length },
        ]}
      />
      <p role="status" className={`text-sm empty:hidden ${notice.failed ? 'text-danger' : 'text-muted'}`}>{notice.text}</p>
      <Table
        frame="conveyor"
        caption="Orders"
        columns={columns}
        rows={visible}
        rowKey={(o) => o.order_id}
        initialSort={{ key: 'order', dir: 'desc' }}
        empty={show === 'open' ? 'Nothing to fulfil. New orders appear here.' : 'No orders here yet.'}
      />

      <Modal
        open={Boolean(confirmCancel)}
        title={confirmCancel ? `Cancel order #${confirmCancel.order_id}?` : ''}
        description="The buyer sees the order as cancelled. You can't undo this."
        onClose={() => setConfirmCancel(null)}
      >
        <div className="flex justify-end gap-3">
          <button type="button" onClick={() => setConfirmCancel(null)} className={button.secondary}>Keep order</button>
          <button
            type="button"
            onClick={() => { const o = confirmCancel; setConfirmCancel(null); move(o, 'cancelled') }}
            className={button.danger}
          >
            Cancel order
          </button>
        </div>
      </Modal>
    </div>
  )
}
