import MessageLink from '../../components/domain/MessageLink.jsx'
import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { ArrowDownWideNarrow, BadgeCheck, Clock, Scale, Star, X } from 'lucide-react'
import JobTrack from '../../components/domain/JobTrack.jsx'
import RequestFacts, { RequestHeading } from '../../components/domain/RequestFacts.jsx'
import BackLink from '../../components/ui/BackLink.jsx'
import Hex from '../../components/ui/Hex.jsx'
import Modal from '../../components/ui/Modal.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import ProgressRing from '../../components/ui/ProgressRing.jsx'
import Rating from '../../components/ui/Rating.jsx'
import Spotlight from '../../components/ui/Spotlight.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { fullName, initialsOf, money } from '../../lib/format.js'
import { bidPrice, customerNext, duration, trackProgress } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Customer functionalities 5, 6 and 7 (report §2.2): one request, its bids, and where it is. Accepting a
// bid runs sp_accept_bid (POST /bids/:id/accept); a request that hasn't started can be cancelled
// (PATCH /requests/:id). GET /requests/:id.

export default function RequestDetail() {
  const { id } = useParams()
  const location = useLocation()
  const { data, error, loading, reload, setData } = useApi(`/requests/${id}`)
  const [notice, setNotice] = useState({ text: location.state?.notice ?? '', failed: false })
  const [confirm, setConfirm] = useState(null) // { kind: 'accept', bid } | { kind: 'cancel' } | { kind: 'dispute' }
  const [disputeReason, setDisputeReason] = useState('')
  const [disputeError, setDisputeError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sortBy, setSortBy] = useState('price')

  if (error && !data) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink to="/customer/requests">My requests</BackLink>
        <LoadError error={error} onRetry={error.status === 404 ? undefined : reload} />
      </div>
    )
  }
  if (loading && !data) return <Loading label="Loading the request…" />

  const r = data.request
  const next = customerNext(r)
  const openBids = r.bids.filter((b) => b.status === 'pending')
  const lowest = [...openBids].sort((a, b) => a.proposed_price - b.proposed_price)[0]
  const bids = [...r.bids].sort((a, b) => order(a) - order(b) || (sortBy === 'rating' ? (b.technician.rating_cache ?? 0) - (a.technician.rating_cache ?? 0) : a.proposed_price - b.proposed_price))
  const progress = trackProgress(r)
  const cancellable = ['open', 'assigned'].includes(r.status)

  const run = async (call, done) => {
    setBusy(true)
    try {
      const { request } = await call()
      setData({ request })
      setNotice({ text: done(request), failed: false })
    } catch (e) {
      setNotice({ text: e.message, failed: true })
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }
  const accept = (bid) => run(
    () => api(`/bids/${bid.bid_id}/accept`, { method: 'POST' }),
    () => `You accepted ${fullName(bid.technician)}'s bid. Pay into escrow so they can start.`,
  )
  const cancel = () => run(
    () => api(`/requests/${r.service_request_id}`, { method: 'PATCH', body: { status: 'cancelled' } }),
    (req) => (req.payment_status === 'refunded' ? 'Request cancelled. Your payment is refunded.' : 'Request cancelled.'),
  )
  const canDispute = ['in_progress', 'completed'].includes(r.status) || Boolean(r.payment && ['held', 'released'].includes(r.payment.status))
  const openDispute = async (e) => {
    e.preventDefault()
    setBusy(true)
    setDisputeError('')
    try {
      const { dispute } = await api('/disputes', {
        method: 'POST',
        body: {
          request_id: r.service_request_id,
          ...(r.payment?.payment_id ? { payment_id: r.payment.payment_id } : {}),
          reason: disputeReason.trim() || undefined,
        },
      })
      setConfirm(null)
      setDisputeReason('')
      setNotice({ text: `Dispute #${dispute.dispute_id} opened. TechSync staff will review it.`, failed: false })
    } catch (err) {
      setDisputeError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <BackLink to="/customer/requests">My requests</BackLink>
      <RequestHeading request={r} />
      <Notice {...notice} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:items-start">
        <div className="flex flex-col gap-5">
          {next && next.key !== 'choose' && (
            <Spotlight
              title={next.key === 'pay' ? `Pay ${money(r.accepted_price)} into escrow` : `How did ${r.technician.first_name} do?`}
              action={<Link to={`/customer/requests/${r.service_request_id}/${next.key === 'pay' ? 'pay' : 'review'}`} className={button.onSpotlight}>{next.label}</Link>}
            >
              {next.key === 'pay'
                ? `${r.technician.first_name} is paid only when the job is completed. Cancel before work starts and you get it back.`
                : 'The job is done. Your review helps the next customer choose.'}
            </Spotlight>
          )}

          {r.request_type === 'posted' && (
            <section aria-labelledby="bids-title" className={frame.track}>
              <FrameArt kind="track" />
              <TileHeader
                id="bids-title"
                title="Bids"
                count={r.bids.length}
                note={r.status === 'open' ? 'Accepting a bid declines the others. You then pay into escrow.' : 'This request has its technician.'}
              >
                {r.bids.length > 1 && (
                  <>
                    <button type="button" aria-pressed={sortBy === 'price'} onClick={() => setSortBy('price')} className={`${button.chip} aria-pressed:bg-accent-soft aria-pressed:text-accent-text`}>
                      <ArrowDownWideNarrow aria-hidden="true" />Price
                    </button>
                    <button type="button" aria-pressed={sortBy === 'rating'} onClick={() => setSortBy('rating')} className={`${button.chip} aria-pressed:bg-accent-soft aria-pressed:text-accent-text`}>
                      <Star aria-hidden="true" />Rating
                    </button>
                  </>
                )}
              </TileHeader>
              {r.bids.length === 0 ? (
                <p className="border-t border-line px-6 py-6 text-sm text-muted">No bids yet. Technicians see your request in their open requests.</p>
              ) : (
                <ul className="pb-3">
                  {bids.map((b) => (
                    <BidRow
                      key={b.bid_id}
                      bid={b}
                      lowest={b.bid_id === lowest?.bid_id && openBids.length > 1}
                      canAccept={r.status === 'open' && b.status === 'pending'}
                      busy={busy}
                      onAccept={() => setConfirm({ kind: 'accept', bid: b })}
                    />
                  ))}
                </ul>
              )}
            </section>
          )}

          <section aria-labelledby="details-title" className={frame.toolbox}>
            <FrameArt kind="toolbox" />
            <TileHeader id="details-title" title="Details">
              {cancellable && (
                <button type="button" disabled={busy} onClick={() => setConfirm({ kind: 'cancel' })} className={button.chip}>
                  <X aria-hidden="true" />Cancel request
                </button>
              )}
              {canDispute && (
                <button type="button" disabled={busy} onClick={() => { setDisputeError(''); setConfirm({ kind: 'dispute' }) }} className={button.chip}>
                  <Scale aria-hidden="true" />Open dispute
                </button>
              )}
            </TileHeader>
            <div className="px-6 pb-6">
              <RequestFacts request={r} />
              {r.technician && (
                <p className="mt-5 border-t border-line pt-4 text-sm">
                  Technician: <Link to={`/customer/technicians/${r.technician.user_id}`} className="font-semibold underline underline-offset-2 hover:no-underline">{fullName(r.technician)}</Link>
                  {r.accepted_price && <span className="text-muted">, agreed at {money(r.accepted_price)}</span>}
                  {r.payment?.discount > 0 && <span className="text-muted">, you paid {money(r.accepted_price - r.payment.discount)} with a reward</span>}
                  <MessageLink person={{ ...r.technician, user_type: 'technician' }} className={`${button.small} ml-3 align-middle`} />
                </p>
              )}
            </div>
          </section>
        </div>

        <section aria-labelledby="track-title" className={frame.bolt}>
          <FrameArt kind="bolt" />
          <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-4">
            <div>
              <h3 id="track-title" className="text-[15px] font-semibold">Progress</h3>
              <p className="text-[13px] text-muted">{progress.done} of {progress.total} steps</p>
            </div>
            <ProgressRing value={progress.done} max={progress.total} label={`${progress.done} of ${progress.total} steps done`} />
          </div>
          <JobTrack request={r} className="px-6 pb-6" />
        </section>
      </div>

      <Modal
        open={confirm?.kind === 'accept'}
        title={confirm?.bid ? `Accept ${fullName(confirm.bid.technician)}'s bid?` : ''}
        description={openBids.length > 1 ? `The other ${openBids.length - 1} ${openBids.length === 2 ? 'bid is' : 'bids are'} declined.` : undefined}
        onClose={() => setConfirm(null)}
      >
        {confirm?.bid && (
          <>
            <p className="text-sm">{bidPrice(confirm.bid)}, about {duration(confirm.bid.estimated_minutes)}. Next you pay {money(confirm.bid.proposed_price)} into escrow; it is released to {confirm.bid.technician.first_name} when the job is completed.</p>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setConfirm(null)} className={button.secondary}>Not yet</button>
              <button type="button" disabled={busy} onClick={() => accept(confirm.bid)} className={button.primary}>Accept bid</button>
            </div>
          </>
        )}
      </Modal>
      <Modal
        open={confirm?.kind === 'cancel'}
        title="Cancel this request?"
        description={
          ['pending', 'held'].includes(r.payment_status)
            ? `Your ${money((r.accepted_price ?? r.payment?.amount ?? 0) - (r.payment?.discount ?? 0))} payment is refunded${r.payment?.discount > 0 ? ' and your reward is returned to your account' : ''}.`
            : 'Technicians stop seeing it. You can’t undo this.'
        }
        onClose={() => setConfirm(null)}
      >
        <div className="flex justify-end gap-3">
          <button type="button" onClick={() => setConfirm(null)} className={button.secondary}>Keep request</button>
          <button type="button" disabled={busy} onClick={cancel} className={button.danger}>Cancel request</button>
        </div>
      </Modal>
      <Modal
        open={confirm?.kind === 'dispute'}
        title={`Open a dispute on request #${r.service_request_id}?`}
        description="TechSync staff will review the job and payment, and can refund or release escrow."
        onClose={() => setConfirm(null)}
      >
        <form onSubmit={openDispute} className="flex flex-col gap-3">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">What went wrong? (optional)</span>
            <textarea
              rows={3}
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="Describe the issue for TechSync staff…"
              className="w-full rounded-md border border-line bg-card px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-accent"
            />
          </label>
          {disputeError && <p role="alert" className="text-sm text-danger">{disputeError}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirm(null)} className={button.secondary}>Cancel</button>
            <button type="submit" disabled={busy} className={button.danger}>{busy ? 'Opening…' : 'Open dispute'}</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

// Accepted first, then the open bids, then the declined ones.
const order = (b) => ({ accepted: 0, pending: 1, rejected: 2 })[b.status]

function BidRow({ bid: b, lowest, canAccept, busy, onAccept }) {
  const t = b.technician
  const name = fullName(t)
  return (
    <li
      className={`flex flex-wrap items-center gap-4 px-6 py-4 ${b.status === 'rejected' ? 'opacity-55' : ''} ${
        lowest
          ? 'relative z-10 -mx-3 my-1 rounded-[18px] bg-card shadow-float ring-1 ring-accent/25 sm:-ml-6'
          : 'border-t border-line'
      }`}
    >
      <Hex initials={initialsOf(name)} tone={lowest ? 'accent' : 'ink'} className="size-10 text-[12px]" />
      <div className="min-w-40 flex-1">
        <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
          <Link to={`/customer/technicians/${t.user_id}`} className="underline-offset-2 hover:underline">{name}</Link>
          {t.is_verified && <BadgeCheck className="size-4 shrink-0 text-accent" aria-label="Verified" />}
          {lowest && <Tag tone="brass" className="ml-1">Lowest price</Tag>}
        </p>
        <p className="flex flex-wrap items-center gap-x-3 text-[13px] text-muted">
          <Rating value={t.rating_cache} empty="New" />
          <span>{t.years_of_experience === 1 ? '1 year' : `${t.years_of_experience} years`}</span>
        </p>
      </div>
      <div className="text-right">
        <p className="text-[15px] font-semibold">{money(b.proposed_price)}</p>
        <p className="flex items-center justify-end gap-1 text-[13px] text-muted">
          <Clock className="size-3.5" aria-hidden="true" />{duration(b.estimated_minutes)}{b.bid_type === 'hourly' && ', hourly'}
        </p>
      </div>
      <div className="flex w-28 justify-end">
        {canAccept ? (
          <button type="button" disabled={busy} onClick={onAccept} className={button.smallAccent} aria-label={`Accept ${name}'s bid`}>Accept</button>
        ) : (
          <StatusBadge status={b.status} label={b.status === 'rejected' ? 'Declined' : undefined} />
        )}
      </div>
    </li>
  )
}
