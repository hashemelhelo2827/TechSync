import { Link } from 'react-router'
import RoleArt from '../../components/domain/RoleArt.jsx'
import BarChart from '../../components/ui/BarChart.jsx'
import ChartCard from '../../components/ui/ChartCard.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Spotlight from '../../components/ui/Spotlight.jsx'
import { CaliperShape, HardHatShape, HexNutShape, ShapeStat, ToolboxShape } from '../../components/ui/Shapes.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button } from '../../components/ui/button.js'
import { useAuth } from '../../lib/auth/context.js'
import { fullName, money, moneyWhole, month, monthShort, number } from '../../lib/format.js'
import { slotLabel, technicianNext, waitingFor, where } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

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
        <div className="grid items-center gap-x-6 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
          <HexNutShape label="Earned" className="mx-auto max-w-[15rem]">
            <ShapeStat label="Earned" value={moneyWhole(s.earned)} note={`${money(s.in_escrow)} still in escrow`} />
          </HexNutShape>
          <ToolboxShape label="Jobs completed" tint={{ light: 'tide', dark: 'oceanic' }} className="mx-auto max-w-[15rem]" lid={<p className="shape-label leading-tight">Jobs completed</p>}>
            <ShapeStat value={number(s.completed_jobs)} note={`${number(s.active_jobs)} on now`} />
            <p className="shape-note"><Link to="/technician/jobs">My jobs</Link></p>
          </ToolboxShape>
          <HardHatShape label="Your rating" tint={{ light: 'winterneva', dark: 'oceanic' }} className="mx-auto max-w-[15rem] sm:col-span-2 xl:col-span-1">
            <ShapeStat label="Your rating" value={s.rating_cache != null ? `${Number(s.rating_cache).toFixed(1)} of 5` : 'New'} />
            <p className="shape-note mt-1"><Link to="/technician/profile">See your reviews</Link></p>
          </HardHatShape>
          <CaliperShape label="Bids won" className="mx-auto w-full max-w-[26rem] sm:col-span-2 xl:col-span-3" reading={<p className="shape-note">{number(s.bids_pending)} waiting for an answer</p>}>
            <ShapeStat label="Bids won" value={`${number(s.bids_won)} of ${number(s.bids_sent)}`} />
          </CaliperShape>
        </div>
      </div>

      {next && (
        <Spotlight
          title={`${next.label}: ${first.service.name} for ${fullName(first.customer)}`}
          action={<Link to={next.key === 'answer' ? '/technician/jobs' : `/technician/jobs/${first.service_request_id}`} className={button.onSpotlight}>{next.key === 'answer' ? 'Answer in My jobs' : 'Open the job'}</Link>}
        >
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

        <section aria-labelledby="todo-title" className={frame.bolt}>
          <FrameArt kind="bolt" />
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
