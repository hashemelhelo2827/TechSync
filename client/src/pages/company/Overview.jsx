import { Link } from 'react-router'
import RoleArt from '../../components/domain/RoleArt.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import StatCard from '../../components/ui/StatCard.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import { useAuth } from '../../lib/auth/context.js'
import { isLow, isOpenOrder } from '../../lib/company.js'
import { dateShort, fullName, money, moneyWhole, number } from '../../lib/format.js'
import { employsTechnicians, sellsParts } from '../../lib/roles.js'
import { useApi } from '../../lib/useApi.js'

// Company functionality C3 (report §2.7): what needs attention across the company's orders, inventory and
// technicians. Built from the existing Company endpoints, because /companies/me/dashboard is not in
// PLAN.md §4 (DECISIONS Q-004).

const linkClass = 'text-[13px] font-semibold text-ink underline underline-offset-2 hover:no-underline'

function Panel({ title, to, linkLabel, children }) {
  return (
    <section className="rounded-[20px] bg-card shadow-tile dark:shadow-none dark:ring-1 dark:ring-line">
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
        <div className="grid gap-4 sm:grid-cols-2">
          {sells && (
            <>
              <StatCard label="Orders to fulfil" value={number(open.length)} attention={toShip.length ? `${toShip.length} waiting to ship` : undefined} note="All shipped" />
              <StatCard label="Parts running low" value={number(low.length)} attention={low.some((i) => i.stock_qty === 0) ? `${low.filter((i) => i.stock_qty === 0).length} out of stock` : undefined} note="At or under the reorder level" />
              <StatCard label="Revenue this month" value={moneyWhole(thisMonth?.revenue ?? 0)} note={`${number(thisMonth?.orders ?? 0)} orders shipped or delivered`} />
            </>
          )}
          {employs && (
            <>
              <StatCard label="Asking to join" value={number(requests.length)} attention={requests.length ? 'Waiting for your answer' : undefined} note="No one waiting" />
              {!sells && <StatCard label="Technicians" value={number(members.length)} note="Working for your company" />}
            </>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        {sells && (
          <Panel title="Orders to fulfil" to="/company/orders" linkLabel="All orders">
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
          <Panel title="Running low" to="/company/inventory" linkLabel="Inventory">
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
          <Panel title="Your technicians" to="/company/technicians" linkLabel={requests.length ? `Answer ${requests.length} ${requests.length === 1 ? 'request' : 'requests'}` : 'Technicians'}>
            {members.length === 0 ? <Empty>No technicians work for you yet.</Empty> : (
              <ul>
                {members.map((t) => (
                  <li key={t.user_id} className="flex items-center justify-between gap-3 border-b border-line px-5 py-3 text-sm last:border-b-0">
                    <div className="min-w-0">
                      <p className="font-medium">{fullName(t)}</p>
                      <p className="truncate text-xs text-muted">{t.skills.join(', ')}</p>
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
