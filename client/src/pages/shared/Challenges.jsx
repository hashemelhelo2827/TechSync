import { useId, useState } from 'react'
import { Check } from 'lucide-react'
import PointsTabs from '../../components/domain/PointsTabs.jsx'
import BackLink from '../../components/ui/BackLink.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { api } from '../../lib/api.js'
import { useAuth } from '../../lib/auth/context.js'
import { date, number } from '../../lib/format.js'
import { challengeGoal, challengeProgress } from '../../lib/points.js'
import { homeFor } from '../../lib/roles.js'
import { useApi } from '../../lib/useApi.js'

// Challenges (PLAN.md §5 item 6; DECISIONS D-069): time-bound goals that pay Royal Points once. Join one and what
// you do from then on counts; reach the target before it ends and the reward is added to your points. Each
// challenge is a cog tower, the frame for time. GET /challenges, POST /challenges/:id/join.

const DAY = 86_400_000
const daysLeft = (iso) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / DAY))

export default function Challenges() {
  const { user } = useAuth()
  const pointsPath = `${homeFor(user)}/points`
  const res = useApi('/challenges')
  const [notice, setNotice] = useState({ text: '', failed: false })
  if (res.error && !res.data) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink to={pointsPath}>Points and badges</BackLink>
        <LoadError error={res.error} onRetry={res.reload} />
      </div>
    )
  }
  if (!res.data) return <Loading label="Loading challenges…" />

  const all = res.data.challenges
  const paid = all.filter((c) => res.data.paid_now.includes(c.challenge_id))
  const open = all.filter((c) => c.state !== 'ended')
  const ended = all.filter((c) => c.state === 'ended')
  const replace = (next) => res.setData((d) => ({ ...d, challenges: d.challenges.map((c) => (c.challenge_id === next.challenge_id ? next : c)) }))

  const join = async (c) => {
    try {
      const { challenge } = await api(`/challenges/${c.challenge_id}/join`, { method: 'POST' })
      replace(challenge)
      setNotice({ text: `You joined ${c.title}. What you do from now on counts.`, failed: false })
    } catch (e) {
      setNotice({ text: e.message, failed: true })
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <BackLink to={pointsPath}>Points and badges</BackLink>
      <PointsTabs />
      <p className="max-w-prose text-sm text-muted">Join a challenge and reach its goal before it ends to win its points. Only what you do after joining counts, and each reward is paid once.</p>
      <Notice text={paid.length ? `Challenge complete: ${paid.map((c) => `${c.title} (+${number(c.reward_points)} points)`).join(', ')}.` : notice.text}
        failed={!paid.length && notice.failed} className={paid.length || !notice.failed ? 'font-medium text-ink' : ''} />

      {open.length === 0 ? <p className="rounded-[20px] border-2 border-dashed border-line px-5 py-10 text-center text-sm text-muted">No challenge is running for your account right now. New ones appear here.</p> : (
        <ul className="grid grid-cols-1 items-start gap-6 md:grid-cols-2 2xl:grid-cols-3">
          {open.map((c) => <li key={c.challenge_id} className="min-w-0"><ChallengeTower challenge={c} onJoin={join} /></li>)}
        </ul>
      )}

      {ended.length > 0 && (
        <section aria-labelledby="ended-title">
          <h2 id="ended-title" className="mb-3 text-[15px] font-semibold">Ended</h2>
          <ul className="flex flex-col divide-y divide-line rounded-[16px] bg-card/60 px-5">
            {ended.map((c) => (
              <li key={c.challenge_id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 text-sm">
                <span className="min-w-0">
                  <span className="font-medium">{c.title}</span>
                  <span className="block text-xs text-muted">{challengeGoal(c)}, ended {date(c.ends_at)}</span>
                </span>
                {c.joined?.completed_at ? <span className="flex items-center gap-1.5 font-medium"><Check className="size-4 text-good" aria-hidden="true" />Completed, +{number(c.reward_points)} points</span>
                  : c.joined ? <span className="text-muted">{challengeProgress(c, c.joined.progress)}, not completed</span>
                    : <span className="text-muted">You did not take part</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function ChallengeTower({ challenge: c, onJoin }) {
  const titleId = useId()
  const [busy, setBusy] = useState(false)
  const done = Boolean(c.joined?.completed_at)
  const pct = c.joined ? Math.round((c.joined.progress / c.target_value) * 100) : 0
  const left = daysLeft(c.ends_at)

  return (
    <article aria-labelledby={titleId} className={`${frame.tower} flex flex-col gap-3 px-5 py-5`}>
      <FrameArt kind="tower" />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 id={titleId} className="text-[17px] font-semibold">{c.title}</h2>
        {c.state === 'upcoming' ? <Tag>Starts {date(c.starts_at)}</Tag> : <Tag tone="accent">{left === 1 ? '1 day left' : `${left} days left`}</Tag>}
      </div>
      <p className="text-[15px]">{challengeGoal(c)}</p>
      <p className="text-[13px] text-muted">{date(c.starts_at)} to {date(c.ends_at)}. Reward: <span className="font-semibold text-ink">+{number(c.reward_points)} points</span></p>

      {done ? (
        <p className="flex items-center gap-1.5 text-sm font-medium"><Check className="size-4 text-good" aria-hidden="true" />Completed {date(c.joined.completed_at)}, +{number(c.reward_points)} points</p>
      ) : c.joined ? (
        <div role="img" aria-label={challengeProgress(c, c.joined.progress)}>
          <div className="h-2 overflow-hidden rounded-full bg-accent-soft"><div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} /></div>
          <p className="mt-1 text-xs text-muted">{challengeProgress(c, c.joined.progress)}. Joined {date(c.joined.joined_at)}.</p>
        </div>
      ) : (
        <button type="button" disabled={busy} className={`${button.smallAccent} self-start`}
          onClick={async () => { setBusy(true); await onJoin(c); setBusy(false) }}>Join challenge</button>
      )}
    </article>
  )
}
