import { Link } from 'react-router'
import RoleArt from '../../components/domain/RoleArt.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import { CogShape, ShapeStat } from '../../components/ui/Shapes.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { useAuth } from '../../lib/auth/context.js'
import { dateShort, moneyWhole, number } from '../../lib/format.js'
import { displayName, undecided, unfinished } from '../../lib/staff.js'
import { useApi } from '../../lib/useApi.js'

// Admin functionality 3 and Support functionality 3 (report §2.5, §2.6): what needs the staff desk today, as the
// cog tower: one CogShape per queue, stacked so their teeth mesh (DECISIONS D-067, replacing D-063's cogstack
// frame), each linking to the page that clears it.
// Built from the Staff, Support and Reports endpoints of PLAN.md §4; there is no separate dashboard endpoint.

const plural = (n, one, many) => `${number(n)} ${n === 1 ? one : many}`

// One cog of the tower. After the first, each cog sits a tooth's depth into the one above (about 22 of the drawing's
// 240 units); styles/index.css turns every other cog half a tooth on, the other way, so the teeth mesh.
function Tier({ label, value, note, to, linkLabel }) {
  return (
    <CogShape label={label} className="w-full not-first:-mt-[9%]">
      <ShapeStat label={label} value={value} note={note} />
      <Link to={to} className="shape-note mt-1 font-semibold text-ink underline underline-offset-2 hover:no-underline">{linkLabel}</Link>
    </CogShape>
  )
}

export default function Overview() {
  const { user } = useAuth()
  const tickets = useApi('/support/tickets')
  const disputes = useApi('/staff/disputes')
  const techs = useApi('/staff/users?type=technician')
  const reports = useApi('/reports')
  const parts = [tickets, disputes, techs, reports]
  const failed = parts.find((p) => p.error && !p.data)
  if (failed) return <LoadError error={failed.error} onRetry={() => parts.forEach((p) => p.reload())} />
  if (parts.some((p) => !p.data)) return <Loading label="Loading the staff desk…" />

  const open = tickets.data.tickets.filter(unfinished)
  const escalated = open.filter((t) => t.is_escalated)
  const unassigned = open.filter((t) => !t.assigned_staff_id)
  const deciding = disputes.data.disputes.filter(undecided)
  const toVerify = techs.data.users.filter((u) => !u.is_verified && u.is_active)
  const held = reports.data.managerial.escrow.by_status.find((s) => s.status === 'held')

  return (
    <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(17rem,21rem)] xl:items-start">
      <div className="flex flex-col gap-6">
        <div className="py-2">
          <RoleArt area="admin" className="mb-3 w-33 sm:w-42" />
          <p className="text-[34px] leading-[1.1] font-semibold tracking-tight sm:text-[44px]">Hi, {user.first_name}!</p>
          <p className="mt-2 max-w-[22ch] text-[22px] leading-snug font-semibold tracking-tight text-muted sm:text-[28px]">Here is what the platform needs from staff today.</p>
        </div>

        <section aria-labelledby="newest-title" className={frame.clipboard}>
          <FrameArt kind="clipboard" tint={{ light: 'glacier', dark: 'royal' }} />
          <TileHeader id="newest-title" title="Newest open tickets" count={open.length}>
            <Link to="/staff/tickets" className={button.chip}>All tickets</Link>
          </TileHeader>
          {open.length === 0 ? <p className="px-6 pb-6 text-sm text-muted">Every ticket is answered.</p> : (
            <ul className="flex flex-col gap-1 px-3 pb-4">
              {open.slice(0, 4).map((t) => (
                <li key={t.ticket_id}>
                  <Link to={`/staff/tickets?ticket=${t.ticket_id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[14px] px-3 py-2.5 hover:bg-select focus-visible:outline-2 focus-visible:outline-accent">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{t.subject}</span>
                      <span className="block truncate text-xs text-muted">{displayName(t.author)}, {dateShort(t.created_at)}</span>
                    </span>
                    {t.is_escalated && <Tag tone="critical">Escalated</Tag>}
                    <StatusBadge status={t.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section aria-label="Waiting for staff" className="cog-tower mx-auto flex w-full max-w-[17rem] flex-col">
        <Tier label="Open tickets" value={number(open.length)} note={escalated.length ? `${plural(escalated.length, 'escalated', 'escalated')}, ${number(unassigned.length)} not taken` : `${number(unassigned.length)} not taken yet`} to="/staff/tickets" linkLabel="Answer tickets" />
        <Tier label="Disputes to decide" value={number(deciding.length)} note={plural(deciding.filter((d) => d.status === 'investigating').length, 'being investigated', 'being investigated')} to="/staff/disputes" linkLabel="Decide disputes" />
        <Tier label="Technicians to verify" value={number(toVerify.length)} note={toVerify.length ? `Oldest: ${displayName(toVerify[0])}` : 'Everyone is verified'} to="/staff/users?type=technician" linkLabel="Check accounts" />
        <Tier label="Held in escrow" value={moneyWhole(held.sum)} note={`${plural(held.count, 'payment', 'payments')} held`} to="/staff/reports?report=escrow" linkLabel="Escrow report" />
      </section>
    </div>
  )
}
