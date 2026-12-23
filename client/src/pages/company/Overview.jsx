import { Link } from 'react-router'
import RoleArt from '../../components/domain/RoleArt.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import { BoltShape, HardHatShape, OilCanShape, ParcelShape, ShapeStat, ToolboxShape } from '../../components/ui/Shapes.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import { useAuth } from '../../lib/auth/context.js'
import { isLow, isOpenOrder } from '../../lib/company.js'
import { dateShort, fullName, money, moneyWhole, number } from '../../lib/format.js'
import { employsTechnicians, sellsParts } from '../../lib/roles.js'
import { useApi } from '../../lib/useApi.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Company functionality C3 (report §2.7): what needs attention across the company's orders, inventory and
// technicians. Built from the existing Company endpoints, because /companies/me/dashboard is not in
// PLAN.md §4 (DECISIONS Q-004).

const linkClass = 'text-[13px] font-semibold text-ink underline underline-offset-2 hover:no-underline'

// kind: the long frame it is drawn as (components/ui/frame.js, D-056)
function Panel({ title, to, linkLabel, kind, children }) {
  return (
    <section className={frame[kind]}>
      <FrameArt kind={kind} />
      <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-3">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {to && <Link to={to} className={linkClass}>{linkLabel}</Link>}
      </div>
      {children}
    </section>
  )
}

const Empty = ({ children }) => <p className="px-5 py-8 text-center text-sm text-muted">{children}</p>

export default function Overview() {
  const { user } = useAuth()
  const sells = sellsParts(user)
  const employs = employsTechnicians(user)
  const orders = useApi(sells ? '/companies/me/orders' : null)
  const inventory = useApi(sells ? '/companies/me/inventory' : null)
  const sales = useApi(sells ? '/companies/me/sales' : null)
  const team = useApi(employs ? '/companies/me/technicians' : null)

  const parts = [orders, inventory, sales, team]
  const failed = parts.find((p) => p.error)
  if (failed) return <LoadError error={failed.error} onRetry={() => parts.forEach((p) => p.reload())} />
  if (parts.some((p) => p.loading)) return <Loading label="Loading your overview…" />

  const open = orders.data?.orders.filter(isOpenOrder) ?? []
  const toShip = open.filter((o) => o.status === 'placed')
  const low = (inventory.data?.items.filter(isLow) ?? []).sort((a, b) => a.stock_qty - b.stock_qty)
  const thisMonth = sales.data?.months.at(-1)
  const requests = team.data?.requests ?? []
  const members = team.data?.members ?? []

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:items-center">
        <div className="py-2 xl:pr-6">
          <RoleArt area="company" className="mb-3 w-33 sm:w-42" />
          <p className="text-[34px] leading-[1.1] font-semibold tracking-tight sm:text-[44px]">Hi, {user.first_name}!</p>
          <p className="mt-2 text-[22px] leading-snug font-semibold tracking-tight text-muted sm:text-[28px]">Here is what needs you at {user.company_name} today.</p>
        </div>
        <div className="grid items-center gap-x-6 gap-y-8 sm:grid-cols-2">
          {sells && (
            <>
              <ParcelShape label="Orders to fulfil" className="mx-auto max-w-[15rem]">
                <ShapeStat label="Orders to fulfil" value={number(open.length)} attention={toShip.length ? `${toShip.length} waiting to ship` : undefined} note={open.length ? 'All shipped' : 'Nothing waiting'} />
                <p className="shape-rule shape-note pt-1.5"><Link to="/company/orders">Fulfil orders</Link></p>
              </ParcelShape>
              <BoltShape label="Parts running low" className="mx-auto max-w-[9.5rem]" head={<p className="shape-label">Parts running low</p>}>
                <ShapeStat className="my-auto" value={number(low.length)} attention={low.some((i) => i.stock_qty === 0) ? `${low.filter((i) => i.stock_qty === 0).length} out of stock` : undefined} note="At or under the reorder level" />
                <p className="shape-note"><Link to="/company/inventory">Restock</Link></p>
              </BoltShape>
              <OilCanShape label="Revenue this month" className="mx-auto max-w-[14rem]">
                <ShapeStat label="Revenue this month" value={moneyWhole(thisMonth?.revenue ?? 0)} note={`${number(thisMonth?.orders ?? 0)} orders shipped or delivered`} />
                <p className="shape-note"><Link to="/company/sales">See sales</Link></p>
              </OilCanShape>
            </>
          )}
          {employs && (
            <>
              <HardHatShape label="Asking to join" className="mx-auto max-w-[17rem]">
                <ShapeStat label="Asking to join" value={number(requests.length)} attention={requests.length ? 'Waiting for your answer' : undefined} note="No one waiting" />
                <p className="shape-note"><Link to="/company/technicians">Review requests</Link></p>
              </HardHatShape>
              {!sells && (
                <ToolboxShape label="Technicians" className="mx-auto max-w-[17rem]" lid={<p className="shape-label">Technicians</p>}>
                  <ShapeStat value={number(members.length)} note="Working for your company" />
                  <p className="shape-note"><Link to="/company/technicians">See your team</Link></p>
                </ToolboxShape>
              )}
            </>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        {sells && (
          <Panel kind="conveyor" title="Orders to fulfil" to="/company/orders" linkLabel="All orders">
            {open.length === 0 ? <Empty>Nothing to fulfil right now.</Empty> : (
              <ul>
                {open.slice(0, 5).map((o) => (
                  <li key={o.order_id} className="flex items-center justify-between gap-3 border-b border-line px-5 py-3 text-sm last:border-b-0">
                    <div className="min-w-0">
                      <p className="font-medium">#{o.order_id} <span className="font-normal text-muted">from {fullName(o.placed_by)}</span></p>
                      <p className="truncate text-xs text-muted">{dateShort(o.order_date)}, {o.items.length === 1 ? '1 item' : `${o.items.length} items`}, {money(o.total_price)}</p>
                    </div>
                    <StatusBadge status={o.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
        {sells && (
          <Panel kind="track" title="Running low" to="/company/inventory" linkLabel="Inventory">
            {low.length === 0 ? <Empty>Every part is above its reorder level.</Empty> : (
              <ul>
                {low.slice(0, 5).map((i) => (
                  <li key={i.part_id} className="flex items-center justify-between gap-3 border-b border-line px-5 py-3 text-sm last:border-b-0">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{i.name}</p>
                      <p className="text-xs text-muted">{number(i.stock_qty)} in stock, reorder at {number(i.reorder_level)}</p>
                    </div>
                    <StatusBadge label={i.stock_qty === 0 ? 'Out of stock' : 'Low'} tone={i.stock_qty === 0 ? 'critical' : 'warning'} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
        {employs && (
          <Panel kind="caliper" title="Your technicians" to="/company/technicians" linkLabel={requests.length ? `Answer ${requests.length} ${requests.length === 1 ? 'request' : 'requests'}` : 'Technicians'}>
            {members.length === 0 ? <Empty>No technicians work for you yet.</Empty> : (
              <ul>
                {members.map((t) => (
                  <li key={t.user_id} className="flex items-center justify-between gap-3 border-b border-line px-5 py-3 text-sm last:border-b-0">
                    <div className="min-w-0">
                      <p className="font-medium">{fullName(t)}</p>
                      <p className="truncate text-xs text-muted">{t.skills.join(', ') || '—'}</p>
                    </div>
                    <p className="shrink-0 text-[13px] text-muted">{t.rating_cache != null ? `${Number(t.rating_cache).toFixed(1)} out of 5` : 'No reviews yet'}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>
    </div>
  )
}
