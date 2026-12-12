import { Link } from 'react-router'
import ChartCard from '../../components/ui/ChartCard.jsx'
import CogLineChart from '../../components/ui/CogLineChart.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import { ClipboardShape, CogShape, HexNutShape, ParcelShape, TruckShape, WrenchShape } from '../../components/ui/Shapes.jsx'
import { month, monthShort, money, moneyWhole, number, numberCompact } from '../../lib/format.js'
import { useApi } from '../../lib/useApi.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Company functionality 7 / Supplier functionality 7 (report §2.4): sales over the last six months.
// GET /companies/me/sales counts shipped and delivered orders only; GET /companies/me/orders adds what is on
// the road and the units sold. Laid out in shape containers (DECISIONS D-050).

const COUNTED = 'Shipped and delivered orders. Orders still waiting to ship and cancelled orders are not counted.'
const SOLD = ['shipped', 'delivered']
const plural = (n, one, many) => `${number(n)} ${n === 1 ? one : many}`

export default function Sales() {
  const sales = useApi('/companies/me/sales')
  const orderList = useApi('/companies/me/orders')
  const failed = [sales, orderList].find((p) => p.error && !p.data)
  if (failed) return <LoadError error={failed.error} onRetry={() => { sales.reload(); orderList.reload() }} />
  if (!sales.data || !orderList.data) return <Loading label="Loading your sales…" />

  const { months, top_parts: topParts } = sales.data
  const revenue = months.reduce((s, m) => s + m.revenue, 0)
  const orders = months.reduce((s, m) => s + m.orders, 0)
  const best = months.reduce((a, b) => (b.revenue > a.revenue ? b : a), months[0])
  const range = `${month(months[0].month)} to ${month(months.at(-1).month)}`

  const inRange = orderList.data.orders.filter((o) => SOLD.includes(o.status) && months.some((m) => o.order_date.startsWith(m.month)))
  const lines = inRange.flatMap((o) => o.items)
  const units = lines.reduce((s, i) => s + i.qty, 0)
  const partsSold = new Set(lines.map((i) => i.part_id)).size
  const onRoad = orderList.data.orders.filter((o) => o.status === 'shipped')
  const unitsOnRoad = onRoad.flatMap((o) => o.items).reduce((s, i) => s + i.qty, 0)
  const topMax = Math.max(1, ...topParts.map((p) => p.revenue))

  const bestShare = revenue ? Math.round((best.revenue / revenue) * 100) : 0
  const bestLine = best.revenue ? `${moneyWhole(best.revenue)} from ${plural(best.orders, 'order', 'orders')}` : 'No sales in this period'

  return (
    <div className="flex flex-col gap-8">
      <p className="max-w-prose text-sm text-muted">{range}. {COUNTED}</p>

      <div className="grid items-center gap-x-10 gap-y-8 sm:grid-cols-2 xl:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_minmax(0,15rem)]">
        <HexNutShape label="Revenue" className="mx-auto max-w-[17rem]">
          <p className="shape-label">Revenue</p>
          <p className="shape-figure mt-1">{moneyWhole(revenue)}</p>
          <p className="shape-note mt-1">Last six months</p>
        </HexNutShape>

        <WrenchShape
          label="Best month"
          className="hidden sm:order-last sm:col-span-2 sm:block xl:order-none xl:col-span-1"
          head={<p className="text-[clamp(10px,2.1cqw,13px)] font-semibold">Best month</p>}
          ring={best.revenue ? (
            <>
              <p className="text-[clamp(13px,2.8cqw,18px)] font-semibold tabular-nums">{bestShare}%</p>
              <p className="text-[clamp(10px,1.7cqw,11px)] text-ink/75">of revenue</p>
            </>
          ) : <p className="text-ink/75">None</p>}
        >
          <strong className="shrink-0 text-[clamp(12px,2.6cqw,17px)]">{best.revenue ? month(best.month) : 'None yet'}</strong>
          <span className="truncate text-[clamp(11px,2.2cqw,14px)] text-ink/75">{bestLine}</span>
        </WrenchShape>
        {/* Below sm the wrench is too thin to hold its text; the same figures in a track frame. */}
        <section aria-label="Best month (compact)" className={`${frame.track} p-5 sm:hidden`}>
          <FrameArt kind="track" />
          <p className="text-[13px] text-muted">Best month</p>
          <p className="mt-1 text-xl font-semibold">{best.revenue ? month(best.month) : 'None yet'}</p>
          <p className="mt-1 text-xs text-muted">{bestLine}{best.revenue ? `, ${bestShare}% of revenue` : ''}</p>
        </section>

        <ParcelShape label="Orders sold" className="mx-auto max-w-[17rem]">
          <div>
            <p className="shape-label">Orders sold</p>
            <p className="shape-figure mt-0.5">{number(orders)}</p>
          </div>
          <p className="shape-note">Average order {orders ? moneyWhole(revenue / orders) : 'none yet'}</p>
          <p className="shape-rule shape-note pt-1.5"><Link to="/company/orders" className="text-ink">See all orders</Link></p>
        </ParcelShape>
      </div>

      <ChartCard
        title="Revenue by month, EGP"
        caveat="Shipped and delivered orders. Each cog holds that month's revenue."
        table={{
          columns: [
            { key: 'm', header: 'Month', cell: (r) => month(r.month) },
            { key: 'o', header: 'Orders', align: 'right', cell: (r) => number(r.orders) },
            { key: 'r', header: 'Revenue', align: 'right', cell: (r) => money(r.revenue) },
          ],
          rows: months,
          rowKey: (r) => r.month,
        }}
      >
        <CogLineChart data={months} category="month" value="revenue" formatValue={money} formatNode={numberCompact} formatCategory={monthShort} />
      </ChartCard>

      <div className="grid items-center gap-x-10 gap-y-8 md:grid-cols-2 xl:grid-cols-3">
        <TruckShape label="On the road" className="mx-auto max-w-[24rem]">
          <div>
            <p className="shape-label">On the road</p>
            <p className="shape-figure mt-0.5 text-[clamp(18px,7.5cqw,28px)]">{plural(onRoad.length, 'order', 'orders')}</p>
          </div>
          <p className="shape-note">{onRoad.length ? `${plural(unitsOnRoad, 'part', 'parts')} shipped, not yet delivered` : 'Nothing is out for delivery.'}</p>
          <p className="shape-note"><Link to="/company/orders" className="text-ink">Track orders</Link></p>
        </TruckShape>

        <CogShape label="Units sold" className="mx-auto max-w-[17rem]">
          <p className="shape-label">Units sold</p>
          <p className="shape-figure mt-1">{number(units)}</p>
          <p className="shape-note mt-1">{plural(partsSold, 'different part', 'different parts')}</p>
        </CogShape>

        <ClipboardShape label="Top parts by revenue" className="mx-auto max-w-[17rem] md:col-span-2 xl:col-span-1">
          <p className="shape-label">Top parts by revenue</p>
          {topParts.length ? (
            <ul className="mt-2 flex flex-1 flex-col justify-between">
              {topParts.map((p) => (
                <li key={p.part_id} className="text-[clamp(11.5px,5cqw,13px)]">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate">{p.name}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{moneyWhole(p.revenue)}</span>
                  </div>
                  <span className="mt-1 block h-1 rounded-full bg-series-1" style={{ width: `${(p.revenue / topMax) * 100}%` }} aria-hidden="true" />
                </li>
              ))}
            </ul>
          ) : <p className="shape-note mt-2">No sales in this period.</p>}
        </ClipboardShape>
      </div>
    </div>
  )
}
