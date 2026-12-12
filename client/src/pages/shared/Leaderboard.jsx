import { useState } from 'react'
import { Trophy } from 'lucide-react'
import BadgeMedal from '../../components/domain/BadgeMedal.jsx'
import PointsTabs from '../../components/domain/PointsTabs.jsx'
import BackLink from '../../components/ui/BackLink.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Table from '../../components/ui/Table.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { frame } from '../../components/ui/frame.js'
import { useAuth } from '../../lib/auth/context.js'
import { number } from '../../lib/format.js'
import { homeFor } from '../../lib/roles.js'
import { displayName } from '../../lib/staff.js'
import { useApi } from '../../lib/useApi.js'

// The leaderboard (PLAN.md §5 item 8; DECISIONS D-069): Royal Points earned in the last 30 days or all time,
// ranked within one account type, optionally one governorate. The top three stand on a podium with medals; every
// row, the top three included, is in the table, so no figure is only in the drawing. GET /leaderboard.

const PERIODS = [['month', 'Last 30 days'], ['all', 'All time']]
const ROLES = [['customer', 'Customers'], ['technician', 'Technicians'], ['company', 'Companies']]
const MEDAL = { 1: 'Gold', 2: 'Silver', 3: 'Bronze' }
// podium order: second, first, third; the step heights say the rank as well as the numbers do
const STEPS = [[2, 'h-16'], [1, 'h-24'], [3, 'h-10']]

export default function Leaderboard() {
  const { user } = useAuth()
  const [period, setPeriod] = useState('month')
  const [role, setRole] = useState(user.user_type)
  const [governorate, setGovernorate] = useState('')
  const res = useApi(`/leaderboard?period=${period}&role=${role}${governorate ? `&governorate=${encodeURIComponent(governorate)}` : ''}`)

  const board = res.data
  const when = period === 'month' ? 'in the last 30 days' : 'in all'
  const roleWord = ROLES.find(([k]) => k === role)[1].toLowerCase()

  const columns = [
    { key: 'rank', header: 'Rank', sort: (r) => r.rank, cell: (r) => <span className="font-semibold tabular-nums">#{r.rank}</span> },
    {
      key: 'name', header: 'Name', sort: (r) => displayName(r.user),
      cell: (r) => <span className="flex items-center gap-2">{displayName(r.user)}{r.user.user_id === user.user_id && <Tag tone="accent">You</Tag>}</span>,
    },
    { key: 'gov', header: 'Governorate', sort: (r) => r.user.address_governorate ?? '', cell: (r) => r.user.address_governorate ?? <span className="text-muted">Not given</span> },
    { key: 'tier', header: 'Tier', sort: (r) => r.tier, cell: (r) => r.tier },
    { key: 'points', header: 'Points', align: 'right', sort: (r) => r.points, cell: (r) => <span className="font-semibold tabular-nums">{number(r.points)}</span> },
  ]

  return (
    <div className="flex flex-col gap-6">
      <BackLink to={`${homeFor(user)}/points`}>Points and badges</BackLink>
      <PointsTabs />
      <div className="flex flex-wrap items-end gap-3">
        <Segmented label="Period" value={period} onChange={setPeriod} options={PERIODS.map(([value, label]) => ({ value, label }))} />
        <Segmented label="Compare" value={role} onChange={(v) => { setRole(v); setGovernorate('') }} options={ROLES.map(([value, label]) => ({ value, label }))} />
        <label className="flex items-center gap-2 text-[13px]">
          <span className="text-muted">Governorate</span>
          <select value={governorate} onChange={(e) => setGovernorate(e.target.value)}
            className="h-10 rounded-full border border-line bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
            <option value="">All governorates</option>
            {(board?.governorates ?? []).map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
      </div>

      {res.error && !board ? <LoadError error={res.error} onRetry={res.reload} /> : !board ? <Loading label="Loading the leaderboard…" /> : (
        <>
          <p className="text-[15px]" role="status">
            {role !== user.user_type ? `${ROLES.find(([k]) => k === role)[1]} ranked by points earned ${when}.`
              : board.me ? <>You are <strong>#{board.me.rank}</strong> of {number(board.rows.length)} {roleWord} with {number(board.me.points)} points {when}.</>
                : `You have no points ${period === 'all' ? 'yet' : when}${governorate ? ` among ${roleWord} in ${governorate}` : ''}. Earn a badge to get on the board.`}
          </p>

          {board.rows.length === 0 ? (
            <p className="rounded-[20px] border-2 border-dashed border-line px-5 py-10 text-center text-sm text-muted">Nobody has earned points {period === 'all' ? 'yet' : when} here.</p>
          ) : (
            <section aria-label="Top three" className={`${frame.track} px-6 pt-6 pb-4`}>
              <FrameArt kind="track" />
              <ol className="mx-auto grid max-w-2xl grid-cols-3 items-end gap-3">
                {STEPS.map(([place, height]) => {
                  const r = board.rows[place - 1]
                  return (
                    <li key={place} className={`flex min-w-0 flex-col items-center text-center ${r ? '' : 'invisible'}`} aria-hidden={r ? undefined : true}>
                      {r && (
                        <>
                          <BadgeMedal badge={{ tier_label: MEDAL[r.rank] ?? 'Bronze' }} earned icon={Trophy} className={place === 1 ? 'w-20' : 'w-14'} />
                          <p className="mt-2 w-full truncate text-sm font-semibold">{displayName(r.user)}</p>
                          <p className="text-xs text-muted tabular-nums">{number(r.points)} points</p>
                        </>
                      )}
                      <div className={`mt-2 grid w-full place-items-center rounded-t-[12px] bg-accent-soft text-lg font-semibold text-accent-text ${height}`}>{r ? `#${r.rank}` : ''}</div>
                    </li>
                  )
                })}
              </ol>
            </section>
          )}

          {board.rows.length > 0 && (
            <Table caption="Leaderboard" columns={columns} rows={board.rows} rowKey={(r) => r.user.user_id} initialSort={{ key: 'rank', dir: 'asc' }} />
          )}
        </>
      )}
    </div>
  )
}
