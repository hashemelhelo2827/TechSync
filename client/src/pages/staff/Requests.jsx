import { useId, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Search } from 'lucide-react'
import JobTrack from '../../components/domain/JobTrack.jsx'
import RequestFacts from '../../components/domain/RequestFacts.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { date, dateShort, money, statusLabel } from '../../lib/format.js'
import { bidPrice, duration, waitingFor } from '../../lib/jobs.js'
import { disputed, displayName, inLoop, undecided } from '../../lib/staff.js'
import { useApi } from '../../lib/useApi.js'

// Support functionality 3 (report §2.6): monitor every service request and see which ones are disputed. Read-only:
// staff act on a dispute in Disputes and on an account in Users. The list hangs on a clipboard (work orders);
// the open request is a bolt, its job loop down the shank (DECISIONS D-064). GET /support/requests for the list,
// GET /requests/:id for the open one; statuses report §3.12.2. ?request= names the open request.

const FILTERS = [
  ['active', 'In progress', inLoop],
  ['disputed', 'Disputed', disputed],
  ['completed', 'Completed', (r) => r.status === 'completed'],
  ['cancelled', 'Cancelled', (r) => r.status === 'cancelled'],
  ['all', 'All', () => true],
]

const EMPTY = {
  active: 'No request is in progress.',
  disputed: 'No request has a dispute waiting for a decision.',
}

// What a search can match: the number, the service, both people and the place.
const haystack = (r) => [`#${r.service_request_id}`, r.service.name, r.service.category, displayName(r.customer), displayName(r.technician), r.location_governorate, r.location_district]

export default function Requests() {
  const [params, setParams] = useSearchParams()
  const openId = Number(params.get('request')) || null
  const [show, setShow] = useState('active')
  const [q, setQ] = useState('')
  const res = useApi('/support/requests')
  if (res.error && !res.data) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data) return <Loading label="Loading service requests…" />

  const all = res.data.requests
  const test = FILTERS.find(([k]) => k === show)[2]
  const needle = q.trim().toLowerCase()
  const matches = (r) => !needle || haystack(r).some((v) => v?.toLowerCase().includes(needle))
  const shown = all.filter((r) => test(r) && matches(r))
  const row = all.find((r) => r.service_request_id === openId)
  const select = (id) => setParams((p) => { if (id) p.set('request', id); else p.delete('request'); return p }, { replace: true })

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Show" value={show} onChange={setShow} options={FILTERS.map(([value, label, f]) => ({ value, label, count: all.filter(f).length }))} />
        <label className="relative block w-full sm:w-72">
          <span className="sr-only">Search requests</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Number, service, person or place"
            className="h-10 w-full rounded-full border border-line bg-card pr-4 pl-9 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink" />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[26rem_minmax(0,1fr)] lg:items-start">
        <section aria-labelledby="requests-title" className={`${frame.clipboard} flex min-w-0 flex-col lg:min-h-[36rem]`}>
          <FrameArt kind="clipboard" tint={{ light: 'glacier', dark: 'royal' }} />
          <TileHeader id="requests-title" title="Service requests" count={shown.length} />
          {shown.length === 0 ? <p className="px-6 py-6 text-sm text-muted">{needle ? 'No request matches your search.' : EMPTY[show] ?? 'Nothing to show.'}</p> : (
            <ul className="flex flex-col gap-1 px-3 pb-4">
              {shown.map((r) => (
                <li key={r.service_request_id} className="min-w-0">
                  <button type="button" onClick={() => select(r.service_request_id)} aria-current={r.service_request_id === openId ? 'true' : undefined}
                    className={`flex w-full cursor-pointer flex-col gap-1 rounded-[14px] px-3 py-2.5 text-left hover:bg-select focus-visible:outline-2 focus-visible:outline-accent ${r.service_request_id === openId ? 'bg-select' : ''}`}>
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate text-sm font-medium">#{r.service_request_id} {r.service.name}</span>
                      <span className="shrink-0 text-xs text-muted tabular-nums">{dateShort(r.created_at)}</span>
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      {displayName(r.customer)}
                      <StatusBadge status={r.status} />
                      {r.priority_level === 'urgent' && inLoop(r) && <Tag tone="brass">Urgent</Tag>}
                      {disputed(r) && <Tag tone="critical">Disputed</Tag>}
                    </span>
                    <span className="text-xs text-muted">{waitingFor(r, 'staff')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {row ? <RequestBolt key={row.service_request_id} row={row} onClose={() => select(null)} /> : (
          <section aria-label="Service request" className={`${frame.track} px-7 py-8`}>
            <FrameArt kind="track" />
            <p className="font-semibold">Pick a request</p>
            <p className="mt-1 text-sm text-muted">Who asked for it, who took it, the money, and each step of the job appear here.</p>
          </section>
        )}
      </div>
    </div>
  )
}

function Person({ label, person, empty }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm">
        {person ? (
          <>
            <span className="font-medium">{displayName(person)}</span>{' '}
            <Link to={`/staff/users?user=${person.user_id}`} className="text-[13px] text-muted underline underline-offset-2 hover:text-ink">See account</Link>
          </>
        ) : <span className="text-muted">{empty}</span>}
      </dd>
    </div>
  )
}

// The open request. The row from the list draws the head at once; the full request (events, bids, payment,
// invoice, review) loads underneath.
function RequestBolt({ row, onClose }) {
  const titleId = useId()
  const res = useApi(`/requests/${row.service_request_id}`)
  const r = res.data?.request

  return (
    <article aria-labelledby={titleId} className={`${frame.bolt} flex min-w-0 flex-col`}>
      <FrameArt kind="bolt" />
      {/* the hex head: 58px tall (FrameArt bolt) */}
      <div className="flex h-[54px] items-center justify-between gap-3 px-6">
        <h2 id={titleId} className="min-w-0 truncate text-[15px] font-semibold">#{row.service_request_id} {row.service.name}</h2>
        <div className="flex shrink-0 items-center gap-2">
          <StatusBadge status={row.status} />
          <button type="button" onClick={onClose} className={button.chip}>Close</button>
        </div>
      </div>

      <div className="flex flex-col gap-6 px-10 pt-5 pb-8">
        <p className="text-sm text-muted">
          {row.request_type === 'direct' ? 'Booked directly' : 'Posted for bids'} on {date(row.created_at)}, {statusLabel(row.priority_level).toLowerCase()} priority. {waitingFor(row, 'staff')}.
        </p>

        {row.dispute && (
          <p className={`rounded-[14px] px-4 py-3 text-sm ${undecided(row.dispute) ? 'bg-critical/10' : 'bg-select'}`}>
            <span className="font-medium">Dispute #{row.dispute.dispute_id}</span>{' '}
            {undecided(row.dispute) ? `is ${row.dispute.status === 'open' ? 'waiting for a decision' : 'being investigated'}.` : `was ${row.dispute.status}.`}{' '}
            <Link to="/staff/disputes" className="font-medium underline underline-offset-2">Go to disputes</Link>
          </p>
        )}

        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
          <Person label="Customer" person={row.customer} />
          <Person label="Technician" person={row.technician} empty={row.request_type === 'posted' ? 'Not chosen yet' : 'None'} />
          <div>
            <dt className="text-xs text-muted">Agreed price</dt>
            <dd className="mt-0.5 text-sm tabular-nums">{row.accepted_price ? money(row.accepted_price) : <span className="text-muted">Not agreed yet</span>}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Payment</dt>
            <dd className="mt-0.5 text-sm">{row.payment_status ? <StatusBadge status={row.payment_status} /> : <span className="text-muted">Not paid</span>}</dd>
          </div>
        </dl>

        <RequestFacts request={row} />

        {res.error && !r ? <LoadError error={res.error} onRetry={res.reload} /> : !r ? <Loading label="Loading the job…" /> : (
          <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
            <section aria-labelledby={`${titleId}-steps`}>
              <h3 id={`${titleId}-steps`} className="mb-3 text-sm font-semibold">Steps</h3>
              <JobTrack request={r} />
            </section>
            <section aria-labelledby={`${titleId}-bids`}>
              <h3 id={`${titleId}-bids`} className="mb-3 text-sm font-semibold">Bids</h3>
              {r.bids.length === 0 ? <p className="text-sm text-muted">{r.request_type === 'direct' ? 'A direct booking has no bids.' : 'No technician has bid yet.'}</p> : (
                <ul className="flex flex-col divide-y divide-line">
                  {r.bids.map((b) => (
                    <li key={b.bid_id} className="flex items-start justify-between gap-3 py-2.5 first:pt-0">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          <Link to={`/staff/users?user=${b.technician.user_id}`} className="underline-offset-2 hover:underline">
                            {displayName(b.technician)}
                          </Link>
                        </p>
                        <p className="text-xs text-muted">{bidPrice(b)}, about {duration(b.estimated_minutes)}</p>
                      </div>
                      <StatusBadge status={b.status} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {(r.invoice || r.review) && (
              <div className="grid grid-cols-1 gap-4 border-t border-line pt-4 sm:grid-cols-2 xl:col-span-2">
                {r.invoice && (
                  <div className="text-sm">
                    <p className="text-xs text-muted">Invoice #{r.invoice.invoice_id}</p>
                    <p className="mt-0.5 font-medium">{money(r.invoice.amount)} · <StatusBadge status={r.invoice.status} /></p>
                  </div>
                )}
                {r.review && (
                  <div className="text-sm">
                    <p className="text-xs text-muted">Customer review ({r.review.rating} of 5)</p>
                    <p className="mt-0.5">{r.review.comment || 'No comment left.'}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  )
}
