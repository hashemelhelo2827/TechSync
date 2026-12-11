import { Link } from 'react-router'
import RoleArt from '../../components/domain/RoleArt.jsx'
import BarChart from '../../components/ui/BarChart.jsx'
import ChartCard from '../../components/ui/ChartCard.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import ProgressRing from '../../components/ui/ProgressRing.jsx'
import Spotlight from '../../components/ui/Spotlight.jsx'
import StatCard from '../../components/ui/StatCard.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button, tile } from '../../components/ui/button.js'
import { useAuth } from '../../lib/auth/context.js'
import { fullName, money, moneyWhole, month, monthShort, number } from '../../lib/format.js'
import { slotLabel, technicianNext, waitingFor, where } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'

// Technician functionalities 6 and 12 (report §2.3): what needs the technician today, and how their work is going.
// GET /me/stats (figures and six months of earnings) and GET /requests/mine (jobs and bookings).

const Empty = ({ children }) => <p className="px-6 pt-2 pb-8 text-center text-sm text-muted">{children}</p>

export default function Overview() {
  const { user } = useAuth()
  const stats = useApi('/me/stats')
  const jobs = useApi('/requests/mine')

  const failed = [stats, jobs].find((p) => p.error && !p.data)
  if (failed) return <LoadError error={failed.error} onRetry={() => { stats.reload(); jobs.reload() }} />
  if (!stats.data || !jobs.data) return <Loading label="Loading your overview…" />

  const s = stats.data
  const all = jobs.data.requests
  const bookings = all.filter((r) => r.status === 'open' && r.request_type === 'direct')
  const todo = all.filter((r) => ['assigned', 'in_progress'].includes(r.status))
  const first = [...bookings, ...todo].find((r) => technicianNext(r))
  const next = first && technicianNext(first)

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:items-center">
        <div className="py-2 xl:pr-6">
          <RoleArt area="technician" className="mb-3 w-33 sm:w-42" />
          <p className="text-[34px] leading-[1.1] font-semibold tracking-tight sm:text-[44px]">Hi, {user.first_name}!</p>
          <p className="mt-2 text-[22px] leading-snug font-semibold tracking-tight text-muted sm:text-[28px]">
            {todo.length || bookings.length ? `You have ${todo.length} ${todo.length === 1 ? 'job' : 'jobs'} on and ${bookings.length} ${bookings.length === 1 ? 'booking' : 'bookings'} to answer.` : 'Nothing is waiting on you. Find new work in open requests.'}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard label="Earned" value={moneyWhole(s.earned)} note={`${money(s.in_escrow)} still in escrow`} />
          <StatCard label="Jobs completed" value={number(s.completed_jobs)} note={`${number(s.active_jobs)} on now`} />
          <div className={`${tile} flex items-center gap-4 p-5`}>
            <ProgressRing value={s.bids_won} max={s.bids_sent} label={`${s.bids_won} of ${s.bids_sent} bids won`} size={60} />
            <div>
              <p className="text-[13px] text-muted">Bids won</p>
              <p className="mt-1 text-[22px] leading-none font-semibold">{s.bids_won} <span className="text-sm font-normal text-muted">of {s.bids_sent}</span></p>
              <p className="mt-1.5 text-xs text-muted">{s.bids_pending} waiting for an answer</p>
            </div>
          </div>
          <div className={`${tile} flex items-center gap-4 p-5`}>
            {s.rating_cache != null
              ? <ProgressRing value={s.rating_cache} max={5} tone="brass" label={`Rated ${Number(s.rating_cache).toFixed(1)} out of 5`} size={60}>{Number(s.rating_cache).toFixed(1)}</ProgressRing>
              : <Tag tone="brass">New</Tag>}
            <div>
              <p className="text-[13px] text-muted">Your rating</p>
              <Link to="/technician/profile" className="mt-1 block text-[13px] font-medium text-accent-text hover:underline">See your reviews</Link>
            </div>
          </div>
        </div>
      </div>

      {next && (
        <Spotlight title={`${next.label}: ${first.service.name} for ${fullName(first.customer)}`} action={<Link to={`/technician/jobs/${first.service_request_id}`} className={button.onSpotlight}>Open the job</Link>}>
          {first.slot ? slotLabel(first.slot) : where(first)}. {waitingFor(first, 'technician')}.
        </Spotlight>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] xl:items-start">
        <ChartCard
          title="Earnings by month"
          caveat="Payments released to you for completed jobs, last six months"
          table={{
            columns: [
              { key: 'month', header: 'Month', cell: (m) => month(m.month) },
              { key: 'jobs', header: 'Jobs', align: 'right', cell: (m) => number(m.jobs) },
              { key: 'earned', header: 'Earned', align: 'right', cell: (m) => money(m.earned) },
            ],
            rows: s.months,
            rowKey: (m) => m.month,
          }}
        >
          <BarChart data={s.months} category="month" value="earned" formatValue={money} formatLabel={moneyWhole} formatCategory={monthShort} valueName="earned" height={240} />
        </ChartCard>

        <section aria-labelledby="todo-title" className={tile}>
          <TileHeader id="todo-title" title="Needs you" count={bookings.length + todo.length}>
            <Link to="/technician/jobs" className={button.chip}>All jobs</Link>
          </TileHeader>
          {bookings.length + todo.length === 0 ? <Empty>No jobs or bookings right now.</Empty> : (
            <ul className="flex flex-col gap-1.5 px-3 pb-3">
              {[...bookings, ...todo].slice(0, 6).map((r) => {
                const step = technicianNext(r)
                return (
                  <li key={r.service_request_id}>
                    <Link to={`/technician/jobs/${r.service_request_id}`} className="flex items-center gap-3 rounded-[14px] px-3 py-2.5 hover:bg-select focus-visible:outline-2 focus-visible:outline-accent">
                      <span className={`size-2.5 shrink-0 rounded-full ${r.status === 'open' ? 'bg-brass' : 'bg-accent'}`} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{r.service.name} <span className="font-normal text-muted">for {fullName(r.customer)}</span></span>
                        <span className="block truncate text-xs text-muted">{r.slot ? slotLabel(r.slot) : where(r)}</span>
                      </span>
                      {step ? <Tag tone={r.status === 'open' ? 'brass' : 'accent'}>{step.label}</Tag> : <span className="text-xs text-muted">{waitingFor(r, 'technician')}</span>}
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
