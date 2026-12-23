import { CalendarClock, Car, Flag, MapPin, Wallet, Wrench } from 'lucide-react'
import StatusBadge from '../ui/StatusBadge.jsx'
import Tag from '../ui/Tag.jsx'
import { date, money, statusLabel } from '../../lib/format.js'
import { fullAddress, slotLabel, where } from '../../lib/jobs.js'

// The header and the facts of one request (service_requests, report §3.12 row 18), shared by the
// customer's request page and the technician's job page.

export function RequestHeading({ request: r, children }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <h2 className="text-2xl font-semibold tracking-tight sm:text-[28px]">{r.service.name}</h2>
      <StatusBadge status={r.status} />
      <Tag tone="accent">{r.service.category}</Tag>
      {r.priority_level === 'urgent' && <Tag tone="brass">Urgent</Tag>}
      <p className="w-full text-sm text-muted">Request #{r.service_request_id}, {r.request_type === 'direct' ? 'booked directly' : 'posted for bids'} on {date(r.created_at)}</p>
      {children}
    </div>
  )
}

// Each fact with its icon in a soft square, as the reference lists its meetings.
export default function RequestFacts({ request: r }) {
  const facts = [
    [Wrench, 'Service', r.service.name],
    r.asset && [Car, r.asset.asset_type === 'vehicle' ? 'Vehicle' : 'Appliance', r.asset.label],
    [Flag, 'Priority', statusLabel(r.priority_level)],
    [Wallet, 'Budget', r.budget ? money(r.budget) : 'Not given'],
    [MapPin, 'Where', r.location_street ? fullAddress(r) : where(r)],
    r.slot && [CalendarClock, 'Time', slotLabel(r.slot)],
  ].filter(Boolean)
  return (
    <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
      {facts.map(([Icon, label, value]) => (
        <div key={label} className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-accent-soft text-accent-text" aria-hidden="true">
            <Icon className="size-4" />
          </span>
          <div className="min-w-0">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-0.5">{value}</dd>
          </div>
        </div>
      ))}
    </dl>
  )
}
