import { useId } from 'react'
import { Check, Lock } from 'lucide-react'
import BadgeMedal from '../../components/domain/BadgeMedal.jsx'
import PointsTabs from '../../components/domain/PointsTabs.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import { HexNutShape, ShapeStat } from '../../components/ui/Shapes.jsx'
import Table from '../../components/ui/Table.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { frame } from '../../components/ui/frame.js'
import { date, dateShort, number } from '../../lib/format.js'
import { newPerks, progressLabel } from '../../lib/points.js'
import { useApi } from '../../lib/useApi.js'

// Royal Points and badges for customers, technicians and companies (report §1, §2.1; PLAN.md §5; DECISIONS D-068).
// Earning a badge adds its points; lifetime points set the tier, and the tier's privileges are the account's
// benefits. Badges the account hasn't earned are drawn without colour. GET /me/points, GET /me/badges.

const plural = (n, one, many) => `${number(n)} ${n === 1 ? one : many}`

export default function Points() {
  const points = useApi('/me/points')
  const badges = useApi('/me/badges')
  const failed = [points, badges].find((p) => p.error && !p.data)
  if (failed) return <LoadError error={failed.error} onRetry={() => { points.reload(); badges.reload() }} />
  if (!points.data || !badges.data) return <Loading label="Loading your points…" />

  const { balance, lifetime, tier, next_tier: next, tiers, ledger } = points.data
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
      <div className="flex min-w-0 flex-col gap-8">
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
            <p className="text-[34px] leading-tight font-semibold tracking-tight">{tier.tier_name}</p>
            <p className="mt-1 max-w-prose text-[15px]">
              {next ? <>{plural(toNext, 'point', 'points')} to {next.tier_name}. Badges and finished work both count.</> : 'You are on the top tier.'}
            </p>
            {next && (
              <div className="mt-3 max-w-md" role="img" aria-label={`${number(lifetime)} of ${number(next.min_lifetime_points)} lifetime points`}>
                <div className="h-2 overflow-hidden rounded-full bg-accent-soft">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, ((lifetime - tier.min_lifetime_points) / (next.min_lifetime_points - tier.min_lifetime_points)) * 100)}%` }} />
                </div>
                <p className="mt-1 flex justify-between text-xs text-muted tabular-nums"><span>{tier.tier_name}, {number(tier.min_lifetime_points)}</span><span>{next.tier_name}, {number(next.min_lifetime_points)}</span></p>
              </div>
            )}
          </div>
        </div>

        <section aria-labelledby="badges-title" className={frame.track}>
          <FrameArt kind="track" />
          <TileHeader id="badges-title" title="Badges" note={`${earned.length} of ${all.length} earned. Each one adds its points the moment you earn it.`} />
          <ul className="grid grid-cols-1 gap-3 px-4 pb-5 sm:grid-cols-2 2xl:grid-cols-3">
            {[...all].sort((a, b) => Boolean(b.earned) - Boolean(a.earned) || a.badge_id - b.badge_id).map((b) => <BadgeCard key={b.badge_id} badge={b} />)}
          </ul>
        </section>

        <Table caption="Points history" columns={columns} rows={ledger} rowKey={(l) => l.ledger_id} initialSort={{ key: 'when', dir: 'desc' }} empty="No points yet. Finish a job or an order to earn your first." />
      </div>

      <TierBolt tiers={tiers} current={tier} lifetime={lifetime} />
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

// The tiers down a bolt's shank, lowest first: each with what it takes and what it gives (tiers.privileges).
function TierBolt({ tiers, current, lifetime }) {
  const at = tiers.findIndex((x) => x.tier_name === current.tier_name)
  return (
    <section aria-labelledby="tiers-title" className={`${frame.bolt} flex flex-col xl:sticky xl:top-4`}>
      <FrameArt kind="bolt" />
      {/* the hex head: 58px tall (FrameArt bolt) */}
      <div className="flex h-[54px] items-center px-6">
        <h2 id="tiers-title" className="text-[15px] font-semibold">Tiers and benefits</h2>
      </div>
      <ol className="flex flex-col gap-5 px-8 pt-5 pb-8">
        {tiers.map((x, i) => {
          const reached = i <= at
          const added = newPerks(x, tiers[i - 1])
          return (
            <li key={x.tier_name} className="flex gap-3" aria-current={i === at ? 'step' : undefined}>
              <BadgeMedal badge={{ tier_label: x.tier_name, icon_url: '/badges/tier.svg' }} earned={reached} className="mt-0.5 w-9 shrink-0" />
              <div className="min-w-0">
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="font-semibold">{x.tier_name}</span>
                  <span className="text-xs text-muted tabular-nums">from {number(x.min_lifetime_points)} points</span>
                  {i === at && <Tag tone="accent">You are here</Tag>}
                </p>
                {!added.length ? <p className="mt-1 text-[13px] text-muted">{i === 0 ? 'Where everyone starts.' : `The same as ${tiers[i - 1].tier_name}.`}</p> : (
                  <>
                    {i > 1 && <p className="mt-1 text-xs text-muted">Everything in {tiers[i - 1].tier_name}, plus:</p>}
                    <ul className="mt-1 flex flex-col gap-0.5 text-[13px]">
                      {added.map((p) => (
                        <li key={p} className={`flex items-start gap-1.5 ${reached ? '' : 'text-muted'}`}>
                          {reached ? <Check className="mt-0.5 size-3.5 shrink-0 text-good" aria-hidden="true" /> : <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />}
                          <span>{p}{reached ? '' : <span className="sr-only"> (locked)</span>}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {!reached && i === at + 1 && <p className="mt-1 text-xs text-muted tabular-nums">{plural(x.min_lifetime_points - lifetime, 'point', 'points')} to go</p>}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
