import { NavLink } from 'react-router'
import { useAuth } from '../../lib/auth/context.js'
import { homeFor } from '../../lib/roles.js'

// The three views of Royal Points (PLAN.md §5 item 8, DECISIONS D-069): your badges and tier, the leaderboard,
// and challenges. Links, not a switch, so each view has its own address and the back button works.
export default function PointsTabs() {
  const { user } = useAuth()
  const base = `${homeFor(user)}/points`
  const tabs = [[base, 'Badges and tiers'], [`${base}/leaderboard`, 'Leaderboard'], [`${base}/challenges`, 'Challenges']]
  return (
    <nav aria-label="Points" className="inline-flex max-w-full gap-0.5 self-start overflow-x-auto rounded-full bg-card p-1 shadow-tile dark:shadow-none dark:ring-1 dark:ring-line">
      {tabs.map(([to, label]) => (
        <NavLink key={to} to={to} end
          className={({ isActive }) => `flex h-8 shrink-0 items-center rounded-full px-3.5 text-[13px] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink ${isActive ? 'bg-accent font-semibold text-accent-ink' : 'text-muted hover:text-ink'}`}>
          {label}
        </NavLink>
      ))}
    </nav>
  )
}
