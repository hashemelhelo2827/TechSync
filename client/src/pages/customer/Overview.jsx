import { Link } from 'react-router'
import RoleArt from '../../components/domain/RoleArt.jsx'
import AddTile from '../../components/ui/AddTile.jsx'
import MiniBar from '../../components/ui/MiniBar.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Spotlight from '../../components/ui/Spotlight.jsx'
import { DroneShape, HexNutShape, ShapeStat } from '../../components/ui/Shapes.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button } from '../../components/ui/button.js'
import { useAuth } from '../../lib/auth/context.js'
import { dateShort, money, number } from '../../lib/format.js'
import { customerNext, rowProgress, technicianLine, waitingFor } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Customer functionality 6 (report §2.2): the customer's requests at a glance, what needs them next, and their
// latest parts orders. GET /requests/mine, GET /orders/mine, GET /payments/mine.

const NEXT_PATH = { choose: '', pay: '/pay', review: '/review' }

export default function Overview() {
  const { user } = useAuth()
  const requests = useApi('/requests/mine')
  const orders = useApi('/orders/mine')
  const payments = useApi('/payments/mine')
  const parts = [requests, orders, payments]
  const failed = parts.find((p) => p.error && !p.data)
  if (failed) return <LoadError error={failed.error} onRetry={() => parts.forEach((p) => p.reload())} />
  if (parts.some((p) => !p.data)) return <Loading label="Loading your overview…" />

  const all = requests.data.requests
  const active = all.filter((r) => !['completed', 'cancelled'].includes(r.status))
  const needs = all.filter((r) => customerNext(r))
  // the list: what needs the customer first (a review is due even after completion), then the rest under way
  const listed = [...needs, ...active.filter((r) => !needs.includes(r))]
  const first = needs[0]
  const next = first && customerNext(first)
  const held = payments.data.payments.filter((p) => p.status === 'held' && p.direction === 'out').reduce((s, p) => s + p.amount, 0)
  const onTheWay = orders.data.orders.filter((o) => ['placed', 'shipped'].includes(o.status))

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:items-center">
        <div className="py-2 xl:pr-6">
          <RoleArt area="customer" className="mb-3 w-33 sm:w-42" />
          <p className="text-[34px] leading-[1.1] font-semibold tracking-tight sm:text-[44px]">Hi, {user.first_name}!</p>
          <p className="mt-2 text-[22px] leading-snug font-semibold tracking-tight text-muted sm:text-[28px]">
            {needs.length ? `${needs.length} ${needs.length === 1 ? 'request needs' : 'requests need'} you today.` : 'Everything is moving. Nothing needs you right now.'}
          </p>
        </div>
        <div className="grid items-center gap-x-6 gap-y-8 sm:grid-cols-2">
          <DroneShape label="Requests under way" className="mx-auto max-w-[19rem]" cargo={<p className="shape-note leading-tight">{number(all.filter((r) => r.status === 'completed').length)} completed so far</p>}>
            <ShapeStat label="Requests under way" value={number(active.length)} />
          </DroneShape>
          <HexNutShape label="In escrow" className="mx-auto max-w-[16rem]">
            <ShapeStat label="In escrow" value={money(held)} note="Released when the work is completed" />
          </HexNutShape>
          <AddTile to="/customer/requests/new" title="New request" note="Describe the job, get bids" />
          <AddTile to="/customer/technicians" title="Book a technician" note="Pick a free time" />
        </div>
      </div>

      {next && (
        <Spotlight title={`${next.label}: ${first.service.name}`} action={<Link to={`/customer/requests/${first.service_request_id}${NEXT_PATH[next.key]}`} className={button.onSpotlight}>{next.key === 'pay' ? 'Pay now' : next.key === 'review' ? 'Write a review' : 'See the bids'}</Link>}>
          {technicianLine(first)}. {waitingFor(first, 'customer')}.
        </Spotlight>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        {/* side by side at xl: same height, and the conveyor drops by the clipboard's clip so the two boards line up */}
        <section aria-labelledby="active-title" className={frame.clipboard}>
          <FrameArt kind="clipboard" />
          <TileHeader id="active-title" title="Your requests" count={listed.length}>
            <Link to="/customer/requests" className={button.chip}>All requests</Link>
          </TileHeader>
          {listed.length === 0 ? <p className="px-6 pt-2 pb-8 text-center text-sm text-muted">No requests under way. Post one to get bids from technicians.</p> : (
            <ul className="flex flex-col gap-1.5 px-3 pb-3">
              {listed.slice(0, 6).map((r) => {
                const step = customerNext(r)
                const p = rowProgress(r)
                return (
                  <li key={r.service_request_id}>
                    <Link to={`/customer/requests/${r.service_request_id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-[14px] px-3 py-2.5 hover:bg-select focus-visible:outline-2 focus-visible:outline-accent">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{r.service.name}</span>
                        <span className="block truncate text-xs text-muted">{waitingFor(r, 'customer')}</span>
                      </span>
                      {step ? <Tag tone="brass">{step.label}</Tag> : <StatusBadge status={r.status} />}
                      {p && <MiniBar value={p.done} max={p.total} />}
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="orders-title" className={`${frame.conveyor} xl:mt-[22px]`}>
          <FrameArt kind="conveyor" />
          <TileHeader id="orders-title" title="Parts on the way" count={onTheWay.length}>
            <Link to="/customer/orders" className={button.chip}>All orders</Link>
          </TileHeader>
          {onTheWay.length === 0 ? <p className="px-6 pt-2 pb-8 text-center text-sm text-muted">No parts on the way.</p> : (
            <ul className="flex flex-col gap-1.5 px-3 pb-3">
              {onTheWay.map((o) => (
                <li key={o.order_id}>
                  <Link to="/customer/orders" className="flex items-center justify-between gap-3 rounded-[14px] px-3 py-2.5 hover:bg-select focus-visible:outline-2 focus-visible:outline-accent">
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">Order {o.order_id} from {o.company.company_name}</span>
                      <span className="block text-xs text-muted">{dateShort(o.order_date)}, {money(o.total_price)}</span>
                    </span>
                    <StatusBadge status={o.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
