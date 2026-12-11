import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import AddTile from '../../components/ui/AddTile.jsx'
import MiniBar from '../../components/ui/MiniBar.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Table from '../../components/ui/Table.jsx'
import { button } from '../../components/ui/button.js'
import { dateShort } from '../../lib/format.js'
import { customerNext, rowProgress, technicianLine, waitingFor, where } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'

// Customer functionalities 3, 5, 6, 7 and 8 (report §2.2): every request the customer sent, where each one
// is, and the next thing to do on it. GET /requests/mine.

const FILTERS = {
  active: (r) => ['open', 'assigned', 'in_progress'].includes(r.status),
  completed: (r) => r.status === 'completed',
  cancelled: (r) => r.status === 'cancelled',
  all: () => true,
}

export default function MyRequests() {
  const { data, error, loading, reload } = useApi('/requests/mine')
  const [show, setShow] = useState('active')
  const requests = useMemo(() => data?.requests ?? [], [data])
  const visible = useMemo(() => requests.filter(FILTERS[show]), [requests, show])
  const count = (key) => requests.filter(FILTERS[key]).length

  if (error && !data) return <LoadError error={error} onRetry={reload} />
  if (loading && !data) return <Loading label="Loading your requests…" />

  const columns = [
    {
      key: 'request', header: 'Request', sort: (r) => r.created_at,
      cell: (r) => (
        <div className="min-w-44">
          <Link to={`/customer/requests/${r.service_request_id}`} className="font-medium underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
            {r.service.name}
          </Link>
          <p className="text-xs text-muted">#{r.service_request_id}, {dateShort(r.created_at)}, {where(r)}</p>
        </div>
      ),
    },
    { key: 'tech', header: 'Technician', cell: (r) => <span className={`text-[13px] whitespace-nowrap ${r.technician ? '' : 'text-muted'}`}>{technicianLine(r)}</span> },
    {
      key: 'status', header: 'Status',
      cell: (r) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={r.status} />
          <span className="text-xs whitespace-nowrap text-muted">{waitingFor(r, 'customer')}</span>
        </div>
      ),
    },
    {
      key: 'progress', header: 'Progress', sort: (r) => rowProgress(r)?.done ?? -1,
      cell: (r) => {
        const p = rowProgress(r)
        return p ? <MiniBar value={p.done} max={p.total} label={`${p.done} of ${p.total} steps done`} /> : <span className="text-xs text-muted">Stopped</span>
      },
    },
    {
      key: 'next', header: <span className="sr-only">Next step</span>, align: 'right',
      cell: (r) => {
        const next = customerNext(r)
        if (!next) return null
        const to = { choose: '', pay: '/pay', review: '/review' }[next.key]
        return (
          <Link to={`/customer/requests/${r.service_request_id}${to}`} aria-label={`${next.label} on request ${r.service_request_id}`} className={`${button.smallAccent} whitespace-nowrap`}>
            {next.label}
          </Link>
        )
      },
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <AddTile to="/customer/requests/new" title="New request" note="Describe the job; technicians bid on it." />
        <AddTile to="/customer/technicians" title="Book a technician" note="Pick someone and one of their free times." />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Show requests"
          value={show}
          onChange={setShow}
          options={[
            { value: 'active', label: 'Active', count: count('active') },
            { value: 'completed', label: 'Completed', count: count('completed') },
            { value: 'cancelled', label: 'Cancelled', count: count('cancelled') },
            { value: 'all', label: 'All', count: requests.length },
          ]}
        />
      </div>
      <Table
        caption="Your requests"
        columns={columns}
        rows={visible}
        rowKey={(r) => r.service_request_id}
        initialSort={{ key: 'request', dir: 'desc' }}
        empty={show === 'active' ? 'Nothing under way. Post a request, or book a technician from their profile.' : 'No requests here yet.'}
      />
    </div>
  )
}
