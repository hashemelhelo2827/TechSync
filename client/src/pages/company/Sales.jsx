import BarChart from '../../components/ui/BarChart.jsx'
import ChartCard from '../../components/ui/ChartCard.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import StatCard from '../../components/ui/StatCard.jsx'
import { month, monthShort, money, moneyWhole, number } from '../../lib/format.js'
import { useApi } from '../../lib/useApi.js'

// Company functionality 7 / Supplier functionality 7 (report §2.4): sales over the last six months.
// GET /companies/me/sales counts shipped and delivered orders only.

const COUNTED = 'Shipped and delivered orders. Orders still waiting to ship and cancelled orders are not counted.'

export default function Sales() {
  const { data, error, loading, reload } = useApi('/companies/me/sales')
  if (error && !data) return <LoadError error={error} onRetry={reload} />
  if (loading && !data) return <Loading label="Loading your sales…" />

  const { months, top_parts: topParts } = data
  const revenue = months.reduce((s, m) => s + m.revenue, 0)
  const orders = months.reduce((s, m) => s + m.orders, 0)
  const best = months.reduce((a, b) => (b.revenue > a.revenue ? b : a), months[0])
  const range = `${month(months[0].month)} to ${month(months.at(-1).month)}`

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted">{range}. {COUNTED}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Revenue" value={moneyWhole(revenue)} note="Last six months" />
        <StatCard label="Orders" value={number(orders)} note="Shipped or delivered" />
        <StatCard label="Average order" value={orders ? moneyWhole(revenue / orders) : '—'} note="Revenue per order" />
        <StatCard label="Best month" value={best.revenue ? month(best.month) : '—'} note={best.revenue ? moneyWhole(best.revenue) : 'No sales yet'} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[3fr_2fr]">
        <ChartCard
          title="Revenue by month, EGP"
          caveat="Shipped and delivered orders"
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
          <BarChart data={months} category="month" value="revenue" formatValue={money} formatCategory={monthShort} />
        </ChartCard>

        <ChartCard
          title="Top parts by revenue, EGP"
          caveat="Your five best sellers in the same period"
          table={{
            columns: [
              { key: 'p', header: 'Part', cell: (r) => r.name },
              { key: 'q', header: 'Units', align: 'right', cell: (r) => number(r.qty) },
              { key: 'r', header: 'Revenue', align: 'right', cell: (r) => money(r.revenue) },
            ],
            rows: topParts,
            rowKey: (r) => r.part_id,
            empty: 'No sales in this period.',
          }}
        >
          {topParts.length ? (
            <BarChart data={topParts} category="name" value="revenue" layout="bars" formatValue={money} formatLabel={moneyWhole} height={Math.max(160, topParts.length * 44)} />
          ) : (
            <p className="py-10 text-center text-sm text-muted">No sales in this period.</p>
          )}
        </ChartCard>
      </div>
    </div>
  )
}
