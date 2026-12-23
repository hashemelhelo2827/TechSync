import { useEffect, useId, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ChevronRight } from 'lucide-react'
import BarChart from '../../components/ui/BarChart.jsx'
import ChartCard from '../../components/ui/ChartCard.jsx'
import CogLineChart from '../../components/ui/CogLineChart.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import MiniBar from '../../components/ui/MiniBar.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Table from '../../components/ui/Table.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { frame } from '../../components/ui/frame.js'
import { date, month, monthShort, money, moneyWhole, number, numberCompact, statusLabel } from '../../lib/format.js'
import { prefersReducedMotion } from '../../lib/theme.js'
import { useApi } from '../../lib/useApi.js'

// Admin functionalities 3 and 4 (report §2.5; PLAN.md §3.3): 8 managerial and 3 detailed reports, drawn here
// from GET /reports, /reports/managerial/:key and /reports/detailed/:key (docs/api/CONTRACT.md "Reports").
// The list of reports is laid out like the reference's task list (DECISIONS D-060): one row per report with its
// headline figure and one ratio, and the open report below it. ?report=<key> names the open report.

const rating = (v) => (v === null ? 'None' : `${Number(v).toFixed(1)} of 5`)
const hours = (v) => (v === null ? 'None' : `${number(v)} hours`)
const pts = (v) => `${v > 0 ? '+' : ''}${number(v)}`
const or = (v, f) => (v === null || v === undefined ? 'None' : f(v))
const ratio = (part, whole, label) => ({ value: part, max: whole, label })
// Where a ledger row's points came from or went (points_ledger.source_type, D-075).
const SOURCE = { user_badges: 'Badges', user_challenges: 'Challenges', redemptions: 'Rewards bought' }
const sourceLabel = (s) => SOURCE[s] ?? statusLabel(s ?? 'other')
const ROLE = { customer: 'Customers', technician: 'Technicians', company: 'Companies', staff: 'Staff' }

const REPORTS = [
  {
    key: 'revenue', kind: 'managerial', title: 'Revenue',
    about: 'Money paid in for jobs and parts, held or released. Refunds are not counted.',
    headline: (d) => [moneyWhole(d.sum), 'taken in'],
    ratio: (d) => ratio(d.services_sum, d.sum, 'from jobs'),
    figures: (d) => [['Payments', number(d.count)], ['Total', money(d.sum)], ['From jobs', money(d.services_sum)], ['From parts', money(d.parts_sum)], ['Smallest', or(d.min, money)], ['Largest', or(d.max, money)], ['Average', or(d.avg, money)]],
    charts: (d) => [{
      title: 'Revenue by month, EGP', caveat: 'Each cog holds that month’s total.', cog: true,
      rows: d.months, category: 'month', value: 'sum', format: money, formatCategory: monthShort,
      columns: [['Month', (r) => month(r.month)], ['Payments', (r) => number(r.count), 'right'], ['Total', (r) => money(r.sum), 'right']],
      rowKey: (r) => r.month,
    }],
  },
  {
    key: 'jobs', kind: 'managerial', title: 'Jobs',
    about: 'Service requests by status, and how long completed jobs took from posting to completion.',
    headline: (d) => [number(d.total), 'requests'],
    ratio: (d) => ratio(d.completed, d.total, 'completed'),
    figures: (d) => [['Requests', number(d.total)], ['Completed', number(d.completed)], ['Fastest', hours(d.completion_hours.min)], ['Slowest', hours(d.completion_hours.max)], ['Average time', hours(d.completion_hours.avg)]],
    charts: (d) => [{
      title: 'Requests by status', rows: d.by_status, category: 'status', value: 'count', format: number, formatCategory: statusLabel,
      columns: [['Status', (r) => statusLabel(r.status)], ['Requests', (r) => number(r.count), 'right']], rowKey: (r) => r.status,
    }],
  },
  {
    key: 'ratings', kind: 'managerial', title: 'Ratings',
    about: 'Every review on the platform, and each technician’s average, lowest and highest rating.',
    headline: (d) => [or(d.avg, (v) => Number(v).toFixed(1)), 'average of 5'],
    ratio: (d) => ratio(d.avg ?? 0, 5, 'of a perfect score'),
    figures: (d) => [['Reviews', number(d.count)], ['Platform average', rating(d.avg)], ['Lowest', rating(d.min)], ['Highest', rating(d.max)]],
    charts: (d) => [{
      title: 'Average rating by technician', caveat: 'Out of 5. Reviews of companies and parts count in the platform figures only.',
      rows: d.technicians, category: 'name', value: 'avg', format: (v) => Number(v).toFixed(1), layout: 'bars',
      columns: [['Technician', (r) => r.name], ['Reviews', (r) => number(r.reviews), 'right'], ['Average', (r) => rating(r.avg), 'right'], ['Lowest', (r) => r.min, 'right'], ['Highest', (r) => r.max, 'right']],
      rowKey: (r) => r.technician_id,
    }],
  },
  {
    key: 'bids', kind: 'managerial', title: 'Bids',
    about: 'How many bids each request draws, what technicians ask, and how many bids win.',
    headline: (d) => [number(d.bids), 'bids'],
    ratio: (d) => ratio(d.accepted, d.bids, 'accepted'),
    figures: (d) => [['Bids', number(d.bids)], ['Requests with bids', number(d.requests_with_bids)], ['Bids per request', or(d.avg_per_request, number)], ['Lowest price', or(d.price.min, money)], ['Highest price', or(d.price.max, money)], ['Average price', or(d.price.avg, money)]],
    charts: (d) => [{
      title: 'Bids per request', rows: d.per_request.map((r) => ({ ...r, label: `#${r.service_request_id} ${r.service}` })), category: 'label', value: 'bids', format: number, layout: 'bars',
      columns: [['Request', (r) => `#${r.service_request_id}`], ['Service', (r) => r.service], ['Bids', (r) => number(r.bids), 'right'], ['Average price', (r) => money(r.avg_price), 'right'], ['Lowest price', (r) => money(r.min_price), 'right']],
      rowKey: (r) => r.service_request_id,
    }],
  },
  {
    key: 'users', kind: 'managerial', title: 'Users',
    about: 'Accounts by type and governorate, and how many are verified and active.',
    headline: (d) => [number(d.total), 'accounts'],
    ratio: (d) => ratio(d.verified, d.total, 'verified'),
    figures: (d) => [['Accounts', number(d.total)], ['Verified', number(d.verified)], ['Not verified', number(d.total - d.verified)], ['Active', number(d.active)]],
    charts: (d) => [
      {
        title: 'Accounts by type', rows: d.by_type, category: 'user_type', value: 'count', format: number, formatCategory: (v) => ROLE[v],
        columns: [['Type', (r) => ROLE[r.user_type]], ['Accounts', (r) => number(r.count), 'right']], rowKey: (r) => r.user_type,
      },
      {
        title: 'Accounts by governorate', rows: d.by_governorate, category: 'governorate', value: 'count', format: number, layout: 'bars',
        columns: [['Governorate', (r) => r.governorate], ['Accounts', (r) => number(r.count), 'right']], rowKey: (r) => r.governorate,
      },
    ],
  },
  {
    key: 'escrow', kind: 'managerial', title: 'Escrow',
    about: 'Money held until a job or delivery is done, released to the seller, or refunded; and disputes over it.',
    headline: (d) => [moneyWhole(d.by_status.find((s) => s.status === 'held').sum), 'held now'],
    ratio: (d) => ratio(d.by_status.find((s) => s.status === 'released').sum, d.by_status.reduce((s, x) => s + x.sum, 0), 'released'),
    figures: (d) => {
      const maxes = d.by_status.map((s) => s.max).filter((v) => v !== null && v !== undefined)
      return [
        ...d.by_status.map((s) => [statusLabel(s.status), money(s.sum)]),
        ['Largest payment', or(maxes.length ? Math.max(...maxes) : null, money)],
        ['Disputes', number(d.disputes)], ['Disputes still open', number(d.open_disputes)],
      ]
    },
    charts: (d) => [{
      title: 'Money by payment status, EGP', rows: d.by_status, category: 'status', value: 'sum', format: money, formatCategory: statusLabel, layout: 'bars',
      columns: [['Status', (r) => statusLabel(r.status)], ['Payments', (r) => number(r.count), 'right'], ['Total', (r) => money(r.sum), 'right'], ['Smallest', (r) => or(r.min, money), 'right'], ['Largest', (r) => or(r.max, money), 'right'], ['Average', (r) => or(r.avg, money), 'right']],
      rowKey: (r) => r.status,
    }],
  },
  {
    key: 'points', kind: 'managerial', title: 'Royal Points',
    about: 'Points earned from badges and challenges, points spent on rewards, and the top earners.',
    headline: (d) => [number(d.issued), 'points awarded'],
    ratio: (d) => ratio(d.users, d.all_users, 'of accounts hold points'),
    figures: (d) => [['Awarded', number(d.issued)], ['Spent on rewards', number(Math.abs(d.spent))], ['Ledger entries', number(d.entries)], ['Accounts with points', number(d.users)], ['Average per account', or(d.avg_per_user, number)]],
    charts: (d) => [
      {
        title: 'Points awarded, by source', caveat: 'Points spent on rewards are listed in the table.', rows: d.by_source.filter((r) => r.points > 0), category: 'source_type', value: 'points', format: number, formatCategory: sourceLabel, layout: 'bars',
        tableRows: d.by_source,
        columns: [['Source', (r) => sourceLabel(r.source_type)], ['Entries', (r) => number(r.count), 'right'], ['Points', (r) => pts(r.points), 'right']], rowKey: (r) => r.source_type,
      },
      {
        title: 'Top earners', rows: d.top, category: 'name', value: 'points', format: number, layout: 'bars',
        columns: [['Account', (r) => r.name], ['Type', (r) => ROLE[r.user_type]], ['Balance', (r) => number(r.points), 'right']], rowKey: (r) => r.user_id,
      },
    ],
  },
  {
    key: 'tiers', kind: 'managerial', title: 'Tiers',
    about: 'Accounts in each tier. A tier comes from lifetime points, so penalties never take one away.',
    headline: (d) => [number(d.users), 'ranked accounts'],
    ratio: (d) => ratio(d.by_tier.filter((x) => x.min_lifetime_points > 0).reduce((s, x) => s + x.users, 0), d.users, 'above Bronze'),
    figures: (d) => [['Ranked accounts', number(d.users)], ['Lowest lifetime', or(d.lifetime.min, number)], ['Highest lifetime', or(d.lifetime.max, number)], ['Average lifetime', or(d.lifetime.avg, number)]],
    charts: (d) => [{
      title: 'Accounts by tier', rows: d.by_tier, category: 'tier_name', value: 'users', format: number,
      columns: [['Tier', (r) => r.tier_name], ['From', (r) => `${number(r.min_lifetime_points)} points`, 'right'], ['Accounts', (r) => number(r.users), 'right'], ['Average lifetime', (r) => or(r.avg_lifetime, number), 'right']],
      rowKey: (r) => r.tier_name,
    }],
  },
  {
    key: 'order_lines', kind: 'detailed', title: 'Order lines',
    about: 'Every part sold: order, company, part, quantity, price at the time and line total.',
    headline: (d) => [number(d.rows), 'lines'],
    ratio: (d) => ratio(d.delivered, d.rows, 'delivered'),
    measure: ['Line total', money],
    groups: [['company', 'Company'], ['part', 'Part'], ['status', 'Order status']],
    groupLabel: { status: statusLabel },
    rowKey: (r) => `${r.order_id}-${r.company}-${r.part}-${r.qty}-${r.unit_price_at_order}`,
    initialSort: { key: 'date', dir: 'desc' },
    columns: [
      ['order', 'Order', (r) => `#${r.order_id}`, (r) => r.order_id],
      ['date', 'Date', (r) => date(r.order_date), (r) => r.order_date],
      ['company', 'Company', (r) => r.company, (r) => r.company],
      ['part', 'Part', (r) => r.part, (r) => r.part],
      ['status', 'Status', (r) => statusLabel(r.status), (r) => r.status],
      ['qty', 'Qty', (r) => number(r.qty), (r) => r.qty, 'right'],
      ['price', 'Unit price', (r) => money(r.unit_price_at_order), (r) => r.unit_price_at_order, 'right'],
      ['total', 'Line total', (r) => money(r.line_total), (r) => r.line_total, 'right'],
    ],
  },
  {
    key: 'service_jobs', kind: 'detailed', title: 'Service jobs',
    about: 'Every request: customer, technician hired, service, category, governorate, status and price.',
    headline: (d) => [number(d.rows), 'jobs'],
    ratio: (d) => ratio(d.completed, d.rows, 'completed'),
    measure: ['Price', money],
    groups: [['category', 'Category'], ['governorate', 'Governorate'], ['status', 'Status'], ['technician', 'Technician']],
    groupLabel: { status: statusLabel },
    rowKey: (r) => r.service_request_id,
    initialSort: { key: 'date', dir: 'desc' },
    columns: [
      ['request', 'Request', (r) => `#${r.service_request_id}`, (r) => r.service_request_id],
      ['date', 'Posted', (r) => date(r.created_at), (r) => r.created_at],
      ['customer', 'Customer', (r) => r.customer, (r) => r.customer],
      ['technician', 'Technician', (r) => r.technician ?? 'Not hired yet', (r) => r.technician ?? ''],
      ['service', 'Service', (r) => r.service, (r) => r.service],
      ['category', 'Category', (r) => r.category, (r) => r.category],
      ['governorate', 'Governorate', (r) => r.governorate, (r) => r.governorate],
      ['status', 'Status', (r) => statusLabel(r.status), (r) => r.status],
      ['amount', 'Price', (r) => or(r.amount, money), (r) => r.amount ?? -1, 'right'],
    ],
  },
  {
    key: 'points_ledger', kind: 'detailed', title: 'Points ledger',
    about: 'Every points entry, where it came from, and the account’s running balance.',
    headline: (d) => [number(d.rows), 'entries'],
    ratio: (d) => ratio(d.awards, d.rows, 'awards, the rest rewards bought'),
    measure: ['Points', pts],
    groups: [['user', 'Account'], ['source', 'Source']],
    groupLabel: { source: sourceLabel },
    rowKey: (r) => r.ledger_id,
    initialSort: { key: 'date', dir: 'desc' },
    columns: [
      ['date', 'Date', (r) => date(r.created_at), (r) => `${r.created_at}${String(r.ledger_id).padStart(5, '0')}`],
      ['user', 'Account', (r) => r.user, (r) => r.user],
      ['source', 'Source', (r) => sourceLabel(r.source_type), (r) => r.source_type],
      ['reason', 'What happened', (r) => r.reason],
      ['delta', 'Points', (r) => pts(r.delta), (r) => r.delta, 'right'],
      ['balance', 'Balance', (r) => number(r.balance), (r) => r.balance, 'right'],
    ],
  },
]

const KINDS = [['all', 'All'], ['managerial', 'Managerial'], ['detailed', 'Detailed']]

const iso = (d) => d.toISOString().slice(0, 10)
function period(value) {
  const today = new Date()
  if (value === 'year') return `from=${today.getFullYear()}-01-01`
  if (value === '90') return `from=${iso(new Date(today.getTime() - 90 * 86400_000))}`
  return ''
}
const PERIODS = [['all', 'All time'], ['year', 'This year'], ['90', 'Last 90 days']]
const PERIOD_NOTE = { all: 'Everything on the platform so far.', year: 'Since 1 January.', 90: 'The last 90 days.' }

export default function Reports() {
  const [params, setParams] = useSearchParams()
  const [kind, setKind] = useState('all')
  const [when, setWhen] = useState('all')
  const query = period(when)
  const summary = useApi(`/reports${query ? `?${query}` : ''}`)
  const openKey = REPORTS.some((r) => r.key === params.get('report')) ? params.get('report') : REPORTS[0].key
  const open = REPORTS.find((r) => r.key === openKey)
  const reportRef = useRef(null)
  const chosen = useRef(false)

  useEffect(() => {
    if (chosen.current) reportRef.current?.scrollIntoView?.({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
  }, [openKey])

  if (summary.error && !summary.data) return <LoadError error={summary.error} onRetry={summary.reload} />
  if (!summary.data) return <Loading label="Loading reports…" />

  const dataFor = (r) => (r.kind === 'managerial' ? summary.data.managerial[r.key] : summary.data.detailed[r.key])
  const shown = REPORTS.filter((r) => kind === 'all' || r.kind === kind)
  const choose = (key) => {
    chosen.current = true
    setParams((p) => { p.set('report', key); return p }, { replace: true })
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="max-w-prose text-sm text-muted">
          Eight managerial reports give totals, averages and extremes; three detailed reports list every row, grouped and sorted
          as you choose. {PERIOD_NOTE[when]}
        </p>
        <Segmented label="Period" options={PERIODS.map(([value, label]) => ({ value, label }))} value={when} onChange={setWhen} />
      </div>

      <section aria-labelledby="reports-list" className={`${frame.clipboard} px-5 pt-4 pb-5 sm:px-6`}>
        <FrameArt kind="clipboard" tint={{ light: 'glacier', dark: 'royal' }} />
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="reports-list" className="text-[15px] font-semibold">All reports</h2>
          <Segmented
            label="Show"
            options={KINDS.map(([value, label]) => ({ value, label, count: REPORTS.filter((r) => value === 'all' || r.kind === value).length }))}
            value={kind}
            onChange={setKind}
          />
        </div>
        <ul className="flex flex-col gap-1.5">
          {shown.map((r) => (
            <ReportRow key={r.key} report={r} data={dataFor(r)} open={r.key === openKey} onOpen={() => choose(r.key)} />
          ))}
        </ul>
      </section>

      <div ref={reportRef} className="scroll-mt-6">
        {open.kind === 'managerial'
          ? <Managerial key={`${open.key}${query}`} report={open} query={query} />
          : <Detailed key={`${open.key}${query}`} report={open} query={query} />}
      </div>
    </div>
  )
}

// One task-list row (Professional Task.jpg "Today tasks"): name and purpose, the headline figure where the
// reference has a duration, one ratio as a progress bar, and the report's kind.
function ReportRow({ report, data, open, onOpen }) {
  const [figure, figureLabel] = report.headline(data)
  const r = report.ratio(data)
  const pct = r.max ? Math.round((r.value / r.max) * 100) : 0
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={open ? 'true' : undefined}
        className={`grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 rounded-lg px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink md:grid-cols-[minmax(0,1.5fr)_minmax(7.5rem,0.8fr)_minmax(9rem,1fr)_8rem] ${open ? 'bg-card ring-1 ring-accent' : 'hover:bg-card/60'}`}
      >
        <span className="min-w-0">
          <span className="block font-semibold">{report.title}</span>
          <span className="mt-0.5 block truncate text-xs text-muted">{report.about}</span>
        </span>
        <span className="order-last col-span-2 flex items-baseline gap-1.5 md:order-none md:col-span-1 md:block">
          <span className="block font-semibold tabular-nums">{figure}</span>
          <span className="block text-xs text-muted">{figureLabel}</span>
        </span>
        <span className="order-last col-span-2 md:order-none md:col-span-1">
          <MiniBar value={r.value} max={r.max} label={`${pct}% ${r.label}`} />
          <span className="mt-1 block text-xs text-muted">{r.label}</span>
        </span>
        <span className="flex items-center gap-2 justify-self-end">
          <Tag tone={report.kind === 'managerial' ? 'accent' : 'brass'}>{report.kind === 'managerial' ? 'Managerial' : 'Detailed'}</Tag>
          <ChevronRight className={`size-4 ${open ? 'text-accent-text' : 'text-muted'}`} aria-hidden="true" />
        </span>
      </button>
    </li>
  )
}

function ReportHead({ report, id }) {
  return (
    <div className="mb-4">
      <h2 id={id} className="text-lg font-semibold">{report.title}</h2>
      <p className="mt-0.5 max-w-prose text-sm text-muted">{report.about}</p>
    </div>
  )
}

function Managerial({ report, query }) {
  const id = useId()
  const res = useApi(`/reports/managerial/${report.key}${query ? `?${query}` : ''}`)
  if (res.error && !res.data) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data) return <Loading label={`Loading ${report.title.toLowerCase()}…`} />
  const charts = report.charts(res.data)
  return (
    <section aria-labelledby={id} className="flex flex-col gap-6">
      <ReportHead report={report} id={id} />
      {/* The readout: the report's numeric statistics, held in the caliper, the measuring tool. */}
      <div className={`${frame.caliper} px-6 py-5`}>
        <FrameArt kind="caliper" />
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
          {report.figures(res.data).map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className={`grid gap-6 ${charts.length > 1 ? 'xl:grid-cols-2' : ''}`}>
        {charts.map((c) => (
          <ChartCard
            key={c.title}
            title={c.title}
            caveat={c.caveat}
            table={{
              columns: c.columns.map(([header, cell, align], i) => ({ key: String(i), header, cell, align })),
              rows: c.tableRows ?? c.rows,
              rowKey: c.rowKey,
            }}
          >
            {c.rows.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">Nothing in this period.</p>
            ) : c.cog ? (
              <CogLineChart data={c.rows} category={c.category} value={c.value} formatValue={c.format} formatNode={numberCompact} formatCategory={c.formatCategory} />
            ) : (
              <BarChart
                data={c.rows}
                category={c.category}
                value={c.value}
                formatValue={c.format}
                formatCategory={c.formatCategory}
                layout={c.layout}
                height={c.layout === 'bars' ? Math.max(140, c.rows.length * 40 + 20) : 260}
              />
            )}
          </ChartCard>
        ))}
      </div>
    </section>
  )
}

function Detailed({ report, query }) {
  const id = useId()
  const [by, setBy] = useState('')
  const qs = [query, by && `group_by=${by}`].filter(Boolean).join('&')
  const res = useApi(`/reports/detailed/${report.key}${qs ? `?${qs}` : ''}`)
  const [, measure] = report.measure
  const groupName = report.groups.find(([value]) => value === by)?.[1]
  const label = report.groupLabel?.[by] ?? ((v) => v)

  const groupColumns = [
    { key: 'group', header: groupName, cell: (g) => label(g.group), sort: (g) => String(g.group) },
    { key: 'rows', header: 'Rows', align: 'right', cell: (g) => number(g.rows), sort: (g) => g.rows },
    { key: 'sum', header: 'Total', align: 'right', cell: (g) => or(g.count ? g.sum : null, measure), sort: (g) => g.sum },
    { key: 'avg', header: 'Average', align: 'right', cell: (g) => or(g.avg, measure), sort: (g) => g.avg ?? -Infinity },
    { key: 'min', header: 'Lowest', align: 'right', cell: (g) => or(g.min, measure), sort: (g) => g.min ?? -Infinity },
    { key: 'max', header: 'Highest', align: 'right', cell: (g) => or(g.max, measure), sort: (g) => g.max ?? -Infinity },
  ]
  const rowColumns = report.columns.map(([key, header, cell, sort, align]) => ({ key, header, cell, sort, align }))

  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <ReportHead report={report} id={id} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Group by"
          options={[{ value: '', label: 'Every row' }, ...report.groups.map(([value, l]) => ({ value, label: `By ${l.toLowerCase()}` }))]}
          value={by}
          onChange={setBy}
        />
        {res.data && (
          <p className="text-xs text-muted" role="status">
            {res.data.groups ? `${number(res.data.groups.length)} groups. Select a column heading to sort.` : `${number(res.data.rows.length)} rows. Select a column heading to sort.`}
          </p>
        )}
      </div>
      {res.error && !res.data ? <LoadError error={res.error} onRetry={res.reload} />
        : !res.data ? <Loading label={`Loading ${report.title.toLowerCase()}…`} />
          : res.data.groups ? (
            <Table key={`g-${by}`} caption={`${report.title} by ${groupName.toLowerCase()}`} columns={groupColumns} rows={res.data.groups} rowKey={(g) => String(g.group)} initialSort={{ key: 'sum', dir: 'desc' }} empty="Nothing in this period." />
          ) : (
            <Table key="rows" caption={report.title} columns={rowColumns} rows={res.data.rows} rowKey={report.rowKey} initialSort={report.initialSort} empty="Nothing in this period." />
          )}
    </section>
  )
}
