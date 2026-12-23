import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Field, { SelectField } from '../../components/ui/Field.jsx'
import Modal from '../../components/ui/Modal.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { dateShort, money, number } from '../../lib/format.js'
import { bidPrice, duration, where } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'
import { bidSchema } from '../../lib/validation/jobs.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Technician functionality 4 (report §2.3): requests customers posted for bids, and a bid on one.
// GET /requests/open, POST /requests/:id/bids. The street stays hidden until the technician is on the job.

const FILTERS = {
  new: (r) => !r.my_bid,
  bid: (r) => Boolean(r.my_bid),
  all: () => true,
}

export default function OpenRequests() {
  const { data, error, loading, reload, setData } = useApi('/requests/open')
  const [show, setShow] = useState('new')
  const [bidding, setBidding] = useState(null)
  const [notice, setNotice] = useState({ text: '', failed: false })

  const requests = useMemo(() => data?.requests ?? [], [data])
  const visible = useMemo(() => requests.filter(FILTERS[show]), [requests, show])
  const count = (key) => requests.filter(FILTERS[key]).length

  if (error && !data) return <LoadError error={error} onRetry={reload} />
  if (loading && !data) return <Loading label="Loading open requests…" />

  const placed = (request, bid) => {
    setData((d) => ({ requests: d.requests.map((r) => (r.service_request_id === request.service_request_id ? { ...r, my_bid: bid, bid_count: r.bid_count + 1 } : r)) }))
    setBidding(null)
    setNotice({ text: `Bid sent: ${money(bid.proposed_price)} for ${request.service.name}. The customer decides.`, failed: false })
  }

  return (
    <div className="flex flex-col gap-4">
      <Segmented
        label="Show requests"
        value={show}
        onChange={setShow}
        options={[
          { value: 'new', label: 'Not bid yet', count: count('new') },
          { value: 'bid', label: 'Your bids', count: count('bid') },
          { value: 'all', label: 'All', count: requests.length },
        ]}
      />
      <Notice {...notice} />
      {visible.length === 0 ? (
        <p className="rounded-[20px] border-2 border-dashed border-line px-5 py-10 text-center text-sm text-muted">
          {show === 'bid' ? "You haven't bid on anything still open." : 'No new requests right now. Customers post them here as they come in.'}
        </p>
      ) : (
        <ul className="grid gap-4 xl:grid-cols-2">
          {visible.map((r) => (
            <li key={r.service_request_id} className={`${frame.clipboard} flex flex-col gap-4 p-5`}>
              <FrameArt kind="clipboard" />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[17px] font-semibold tracking-tight">{r.service.name}</h2>
                  <p className="text-[13px] text-muted">#{r.service_request_id}, posted {dateShort(r.created_at)} by {r.customer.first_name}</p>
                </div>
                <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
                  <Tag tone="accent">{r.service.category}</Tag>
                  {r.priority_level === 'urgent' ? <Tag tone="brass">Urgent</Tag> : <Tag>{r.priority_level === 'low' ? 'Low priority' : 'Normal priority'}</Tag>}
                </div>
              </div>
              <dl className="grid grid-cols-3 gap-3 text-sm">
                <div><dt className="text-xs text-muted">Where</dt><dd>{where(r)}</dd></div>
                <div><dt className="text-xs text-muted">Budget</dt><dd>{r.budget ? money(r.budget) : 'Not given'}</dd></div>
                <div><dt className="text-xs text-muted">Bids so far</dt><dd>{number(r.bid_count)}</dd></div>
              </dl>
              {r.asset && (
                <p className="text-[13px] text-muted">
                  {r.asset.asset_type === 'vehicle' ? 'Vehicle' : 'Appliance'}: <span className="font-medium text-ink">{r.asset.label}</span>
                </p>
              )}
              {r.my_bid ? (
                <div className="relative mt-auto -mx-2 flex flex-wrap items-center justify-between gap-3 rounded-[16px] bg-card px-4 py-3 shadow-float ring-1 ring-accent/20 sm:-mr-8">
                  <p className="text-sm">Your bid <span className="font-semibold">{bidPrice(r.my_bid)}</span><span className="text-muted">, {duration(r.my_bid.estimated_minutes)}</span></p>
                  <StatusBadge status={r.my_bid.status} label={r.my_bid.status === 'pending' ? 'Waiting for the customer' : undefined} />
                </div>
              ) : (
                <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-line pt-4">
                    <p className="text-[13px] text-muted">The service starts at {money(r.service.base_price)}</p>
                    <button type="button" onClick={() => setBidding(r)} className={button.smallAccent} aria-label={`Place a bid on request ${r.service_request_id}, ${r.service.name}`}>Place a bid</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={Boolean(bidding)}
        title={bidding ? `Bid on ${bidding.service.name}` : ''}
        description={bidding ? `Request #${bidding.service_request_id} in ${where(bidding)}${bidding.budget ? `, budget ${money(bidding.budget)}` : ''}.` : undefined}
        onClose={() => setBidding(null)}
      >
        {bidding && <BidForm request={bidding} onPlaced={placed} />}
      </Modal>
    </div>
  )
}

function BidForm({ request, onPlaced }) {
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(bidSchema),
    defaultValues: { bid_type: 'fixed', proposed_price: '', estimated_minutes: '' },
  })
  const err = (n) => errors[n]?.message
  const onSubmit = async (values) => {
    try {
      const { bid } = await api(`/requests/${request.service_request_id}/bids`, { method: 'POST', body: values })
      onPlaced(request, bid)
    } catch (e) {
      const fields = Object.entries(e.fields ?? {})
      if (fields.length) fields.forEach(([k, message]) => setError(k, { message }))
      else setError('root', { message: e.message })
    }
  }
  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <SelectField
        label="Price type"
        options={[{ value: 'fixed', label: 'Fixed price for the job' }, { value: 'hourly', label: 'Hourly, estimated total' }]}
        error={err('bid_type')}
        {...register('bid_type')}
      />
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label="Price in EGP" inputMode="decimal" error={err('proposed_price')} {...register('proposed_price')} />
        <Field label="Time needed (minutes)" inputMode="numeric" hint="For example 90 for an hour and a half." error={err('estimated_minutes')} {...register('estimated_minutes')} />
      </div>
      {errors.root && <p role="alert" className="mb-4 text-sm text-danger">{errors.root.message}</p>}
      <div className="flex justify-end">
        <button type="submit" disabled={isSubmitting} className={`${button.accent} rounded-full`}>{isSubmitting ? 'Sending…' : 'Send bid'}</button>
      </div>
    </form>
  )
}
