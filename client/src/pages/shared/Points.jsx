import { useId, useState } from 'react'
import { Link } from 'react-router'
import { Check, Lock, TicketPercent } from 'lucide-react'
import BadgeMedal from '../../components/domain/BadgeMedal.jsx'
import PointsTabs from '../../components/domain/PointsTabs.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import { HexNutShape, ShapeStat } from '../../components/ui/Shapes.jsx'
import Table from '../../components/ui/Table.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { api } from '../../lib/api.js'
import { useAuth } from '../../lib/auth/context.js'
import { date, dateShort, money, number } from '../../lib/format.js'
import { progressLabel } from '../../lib/points.js'
import { useApi } from '../../lib/useApi.js'

// Royal Points and badges for customers, technicians and companies (report §1, §2.1; PLAN.md §5; DECISIONS D-068,
// D-075). Each badge earned adds its points (challenges add some too); points buy rewards, discounts used at checkout.
// Lifetime points set the tier, which is standing only. Badges not yet earned are drawn without colour.
// GET /me/points, GET /me/badges, GET /rewards, POST /rewards/:id/redeem.

const plural = (n, one, many) => `${number(n)} ${n === 1 ? one : many}`

export default function Points() {
  const points = useApi('/me/points')
  const badges = useApi('/me/badges')
  const rewards = useApi('/rewards')
  const failed = [points, badges, rewards].find((p) => p.error && !p.data)
  if (failed) return <LoadError error={failed.error} onRetry={() => { points.reload(); badges.reload(); rewards.reload() }} />
  if (!points.data || !badges.data || !rewards.data) return <Loading label="Loading your points…" />

  const { balance, lifetime, tier, next_tier: next, ledger } = points.data
  const all = badges.data.badges
  const earned = all.filter((b) => b.earned)
  // Both requests check for new badges and whichever answers first awards them, so take the news from both.
  const fresh = new Set([...points.data.earned_now, ...badges.data.earned_now])
  const earnedNow = all.filter((b) => fresh.has(b.badge_id))
  const toNext = next ? next.min_lifetime_points - lifetime : 0

  const columns = [
    { key: 'when', header: 'Date', sort: (l) => l.created_at, cell: (l) => dateShort(l.created_at) },
    { key: 'reason', header: 'What for', cell: (l) => l.reason },
    {
      key: 'delta', header: 'Points', align: 'right', sort: (l) => l.delta,
      cell: (l) => <span className={`font-semibold tabular-nums ${l.delta < 0 ? 'text-danger' : ''}`}>{l.delta > 0 ? `+${number(l.delta)}` : `−${number(-l.delta)}`}</span>,
    },
  ]

  return (
    <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
      {/* Below xl the column dissolves into the page grid, so Rewards (last in the markup) can sit under the tier:
          the badges and the history are pushed after it with order. */}
      <div className="contents min-w-0 xl:flex xl:flex-col xl:gap-8">
        <PointsTabs />
        <Notice className="font-medium text-ink" text={[
          earnedNow.length ? `New badge: ${earnedNow.map((b) => `${b.name} (+${number(b.points_value)} points)`).join(', ')}.` : '',
          points.data.paid_now.length ? `Challenge complete: ${points.data.paid_now.map((c) => `${c.title} (+${number(c.reward_points)} points)`).join(', ')}.` : '',
        ].filter(Boolean).join(' ')} />

        <div className="grid grid-cols-1 items-center gap-x-10 gap-y-6 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
          <HexNutShape label="Royal Points" className="mx-auto w-full max-w-[13rem] sm:max-w-[15rem]">
            <ShapeStat label="Royal Points" value={number(balance)} note={`${number(lifetime)} earned in all`} />
          </HexNutShape>
          <div className="min-w-0">
            <p className="text-sm text-muted">Your tier</p>
            <p className="text-[34px] leading-tight font-semibold tracking-tight">{tier?.tier_name ?? 'Unranked'}</p>
            <p className="mt-1 max-w-prose text-[15px]">
              {next ? <>{plural(toNext, 'point', 'points')} to {next.tier_name}. Every badge you earn counts, and spending points never lowers your tier.</> : 'You are on the top tier. Spending points never lowers it.'}
            </p>
            {next && (
              <div className="mt-3 max-w-md" role="img" aria-label={`${number(lifetime)} of ${number(next.min_lifetime_points)} lifetime points`}>
                <div className="h-2 overflow-hidden rounded-full bg-accent-soft">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, ((lifetime - (tier?.min_lifetime_points ?? 0)) / (next.min_lifetime_points - (tier?.min_lifetime_points ?? 0))) * 100)}%` }} />
                </div>
                <p className="mt-1 flex justify-between text-xs text-muted tabular-nums"><span>{tier?.tier_name ?? 'Unranked'}, {number(tier?.min_lifetime_points ?? 0)}</span><span>{next.tier_name}, {number(next.min_lifetime_points)}</span></p>
              </div>
            )}
          </div>
        </div>

        <section aria-labelledby="badges-title" className={`${frame.track} max-xl:order-1`}>
          <FrameArt kind="track" />
          <TileHeader id="badges-title" title="Badges" note={`${earned.length} of ${all.length} earned. Each one adds its points the moment you earn it, to spend on rewards.`} />
          <ul className="grid grid-cols-1 gap-3 px-4 pb-5 sm:grid-cols-2 2xl:grid-cols-3">
            {[...all].sort((a, b) => Boolean(b.earned) - Boolean(a.earned) || a.badge_id - b.badge_id).map((b) => <BadgeCard key={b.badge_id} badge={b} />)}
          </ul>
        </section>

        <Table caption="Points history" columns={columns} rows={ledger} rowKey={(l) => l.ledger_id} initialSort={{ key: 'when', dir: 'desc' }} empty="No points yet. Earn a badge to get your first." className="max-xl:order-1" />
      </div>

      <Rewards data={rewards.data} balance={points.data.balance} onBought={() => { rewards.reload(); points.reload() }} />
    </div>
  )
}

function BadgeCard({ badge: b }) {
  const titleId = useId()
  const pct = b.progress === null || b.earned ? null : Math.min(100, Math.round((b.progress / b.threshold) * 100))
  return (
    <li aria-labelledby={titleId} className={`flex gap-4 rounded-[16px] p-4 ${b.earned ? 'bg-card shadow-tile dark:shadow-none dark:ring-1 dark:ring-line' : 'bg-card/50'}`}>
      <BadgeMedal badge={b} earned={Boolean(b.earned)} className="w-[4.5rem] shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 id={titleId} className="text-[15px] font-semibold">{b.name}</h3>
          <Tag>{b.tier_label}</Tag>
        </div>
        <p className="mt-1 text-[13px] leading-snug text-muted">{b.criteria}</p>
        {b.earned ? (
          <p className="mt-2 flex items-center gap-1.5 text-[13px] font-medium"><Check className="size-4 text-good" aria-hidden="true" />Earned {date(b.earned.earned_date)}, +{number(b.earned.points_awarded)} points</p>
        ) : (
          <div className="mt-2 text-[13px]">
            <p className="flex items-center gap-1.5 font-medium"><Lock className="size-3.5 text-muted" aria-hidden="true" />Not earned yet, worth {number(b.points_value)} points</p>
            {pct !== null && (
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-accent-soft" aria-hidden="true">
                <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
              </div>
            )}
            <p className="mt-1 text-xs text-muted">{progressLabel(b)}</p>
          </div>
        )}
      </div>
    </li>
  )
}

// What points buy (D-075): each reward this account can use, with a button to get it, then the ones already got.
function Rewards({ data, balance: liveBalance, onBought }) {
  const { user } = useAuth()
  const [notice, setNotice] = useState({ text: '', failed: false })
  const [busy, setBusy] = useState(null)
  const { rewards, redemptions } = data
  const balance = liveBalance ?? data.balance
  const ready = redemptions.filter((r) => r.status === 'pending')
  const used = redemptions.filter((r) => r.status === 'fulfilled')
  const kind = user.user_type
  // where a reward is used: at checkout for buyers; a company's is added to its next released payment (D-076)
  const where = { customer: 'when you pay for a service or order parts', technician: 'when you order parts', company: 'on the next payment released to you' }[kind]
  const hasReadyServices = ready.some((r) => r.reward.applies_to === 'services')
  const hasReadyOrders = ready.some((r) => r.reward.applies_to === 'orders')

  const buy = async (r) => {
    setBusy(r.reward_id)
    setNotice({ text: '', failed: false })
    try {
      await api(`/rewards/${r.reward_id}/redeem`, { method: 'POST' })
      setNotice({ text: kind === 'company' ? `${r.name} is yours. TechSync adds it ${where}.` : `${r.name} is yours. Use it ${where}.`, failed: false })
      onBought()
    } catch (e) {
      setNotice({ text: e.message, failed: true })
    } finally {
      setBusy(null)
    }
  }

  return (
    <section aria-labelledby="rewards-title" className={`${frame.toolbox} flex flex-col p-6 xl:sticky xl:top-4`}>
      <FrameArt kind="toolbox" tint={{ light: 'meadow', dark: 'frost' }} />
      <h2 id="rewards-title" className="flex items-center gap-2 text-[15px] font-semibold"><TicketPercent className="size-4.5 text-accent-text" aria-hidden="true" />Rewards</h2>
      {!rewards.length ? (
        <p className="mt-2 text-[13px] text-muted">No rewards are on offer right now. Your points still count toward your tier and your place on the leaderboard.</p>
      ) : (
        <>
          <p className="mt-1 text-[13px] text-muted">{kind === 'company' ? `Spend points on a payout bonus: TechSync adds it ${where}, a delivered order or a job one of your technicians finishes.` : `Spend points on a discount, then use it ${where}.`} You have {plural(balance, 'point', 'points')}.</p>
          <ul className="mt-4 flex flex-col gap-2">
            {rewards.map((r) => {
              const short = r.point_cost - balance
              return (
                <li key={r.reward_id} className="flex items-center gap-3 rounded-[14px] bg-card px-3.5 py-3 shadow-tile dark:shadow-none dark:ring-1 dark:ring-line">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{r.name}</p>
                    <p className="text-xs text-muted tabular-nums">
                      {plural(r.point_cost, 'point', 'points')}
                      {r.stock === 0 ? ', none left' : r.stock <= 5 ? `, ${number(r.stock)} left` : ''}
                    </p>
                  </div>
                  {short > 0 ? <span className="shrink-0 text-xs text-muted tabular-nums">{number(short)} more needed</span> : (
                    <button type="button" disabled={busy !== null || r.stock === 0} onClick={() => buy(r)} className={button.smallAccent} aria-label={`Get ${r.name} for ${number(r.point_cost)} points`}>
                      {busy === r.reward_id ? 'Getting…' : 'Get it'}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
          <Notice {...notice} className="mt-3" />

          <h3 className="mt-6 text-[13px] font-semibold">Ready to use</h3>
          {!ready.length ? <p className="mt-1 text-[13px] text-muted">None yet.</p> : (
            <ul className="mt-1.5 flex flex-col gap-1.5">
              {ready.map((r) => (
                <li key={r.redemption_id} className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="font-medium">{r.reward.name}</span>
                  <span className="shrink-0 text-xs text-muted">got {dateShort(r.redeemed_at)}</span>
                </li>
              ))}
            </ul>
          )}
          {ready.length > 0 && kind === 'customer' && (
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              {hasReadyServices && <Link to="/customer/requests" className="text-[13px] font-medium text-accent-text underline-offset-2 hover:underline">Go to your requests</Link>}
              {hasReadyOrders && <Link to="/customer/parts" className="text-[13px] font-medium text-accent-text underline-offset-2 hover:underline">Go to the parts catalog</Link>}
            </div>
          )}
          {ready.length > 0 && kind === 'technician' && hasReadyOrders && (
            <Link to="/technician/parts" className="mt-2 text-[13px] font-medium text-accent-text underline-offset-2 hover:underline">Go to the parts catalog</Link>
          )}
          {used.length > 0 && (
            <>
              <h3 className="mt-5 text-[13px] font-semibold">Used</h3>
              <ul className="mt-1.5 flex flex-col gap-1.5">
                {used.map((r) => (
                  <li key={r.redemption_id} className="flex items-baseline justify-between gap-3 text-[13px] text-muted">
                    <span>{r.reward.applies_to === 'payouts' ? `${money(r.reward.discount_egp)} bonus` : `${money(Math.min(r.reward.discount_egp, r.payment.amount))} off`}</span>
                    <span className="shrink-0 text-xs">{r.payment.order_id ? `order #${r.payment.order_id}` : `request #${r.payment.service_request_id}`}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}
