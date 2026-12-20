import { useState } from 'react'
import MessageLink from '../../components/domain/MessageLink.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Table from '../../components/ui/Table.jsx'
import { dateShort, fullName, money } from '../../lib/format.js'
import { slotLabel } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'

// Company service requests (D-127): all jobs assigned to the company's technicians,
// including requests automatically reassigned when a technician declines or is dismissed.

const FILTERS = [
  ['all', 'All', () => true],
  ['open', 'Waiting', (r) => r.status === 'open'],
  ['active', 'Active', (r) => ['assigned', 'in_progress'].includes(r.status)],
  ['completed', 'Completed', (r) => r.status === 'completed'],
  ['cancelled', 'Cancelled', (r) => r.status === 'cancelled'],
]

export default function Requests() {
  const { data, error, loading, reload } = useApi('/companies/me/requests')
  const [show, setShow] = useState('all')

  if (error && !data) return <LoadError error={error} onRetry={reload} />
  if (loading && !data) return <Loading label="Loading service requests…" />

  const all = data.requests
  const predicate = FILTERS.find(([k]) => k === show)[2]
  const shown = all.filter(predicate)

  const columns = [
    {
      key: 'id', header: 'Request', sort: (r) => r.created_at,
      cell: (r) => (
        <div>
          <p className="font-medium">#{r.service_request_id} · {r.service_name}</p>
          <p className="text-xs text-muted">{dateShort(r.created_at)} · {r.location_governorate}</p>
        </div>
      ),
    },
    {
      key: 'customer', header: 'Customer', sort: (r) => fullName(r.customer),
      cell: (r) => (
        <div className="flex items-center gap-2">
          <span>{fullName(r.customer)}</span>
          <MessageLink person={r.customer} />
        </div>
      ),
    },
    {
      key: 'technician', header: 'Assigned technician', sort: (r) => fullName(r.technician),
      cell: (r) => (
        <div>
          <p className="font-medium">{fullName(r.technician)}</p>
          {r.slot && <p className="text-xs text-muted">{slotLabel(r.slot)}</p>}
        </div>
      ),
    },
    {
      key: 'price', header: 'Price / Budget', align: 'right',
      sort: (r) => Number(r.accepted_price ?? r.budget ?? 0),
      cell: (r) => (r.accepted_price != null ? money(r.accepted_price) : r.budget != null ? money(r.budget) : <span className="text-muted">—</span>),
    },
    {
      key: 'status', header: 'Status', sort: (r) => r.status,
      cell: (r) => <StatusBadge status={r.status} />,
    },
  ]

  return (
    <div className="flex flex-col gap-5">
      <p className="max-w-prose text-sm text-muted">
        Service requests assigned to your company&apos;s technicians. If a technician declines a booking or leaves your company,
        TechSync automatically reassigns their open jobs to the nearest available technician in your team.
      </p>
      <Segmented
        label="Filter requests"
        value={show}
        onChange={setShow}
        options={FILTERS.map(([value, label, fn]) => ({ value, label, count: all.filter(fn).length }))}
      />
      <Table
        caption="Company service requests"
        columns={columns}
        rows={shown}
        rowKey={(r) => r.service_request_id}
        initialSort={{ key: 'id', dir: 'desc' }}
        empty="No service requests for your technicians yet."
      />
    </div>
  )
}
