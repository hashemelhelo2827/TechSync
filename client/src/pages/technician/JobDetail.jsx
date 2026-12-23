import MessageLink from '../../components/domain/MessageLink.jsx'
import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import JobTrack from '../../components/domain/JobTrack.jsx'
import RequestFacts, { RequestHeading } from '../../components/domain/RequestFacts.jsx'
import BackLink from '../../components/ui/BackLink.jsx'
import Modal from '../../components/ui/Modal.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import ProgressRing from '../../components/ui/ProgressRing.jsx'
import Spotlight from '../../components/ui/Spotlight.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { fullName, money } from '../../lib/format.js'
import { duration, technicianNext, trackProgress } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Technician functionality 6 (report §2.3): one job and its progress. Starting needs the customer's money
// in escrow; completing needs the invoice, and releases the escrow to the technician (sp_complete_job).
// GET /requests/:id, PATCH /jobs/:id/status.

export default function JobDetail() {
  const { id } = useParams()
  const location = useLocation()
  const { data, error, loading, reload, setData } = useApi(`/requests/${id}`)
  const [notice, setNotice] = useState({ text: location.state?.notice ?? '', failed: false })
  const [confirmDone, setConfirmDone] = useState(false)
  const [busy, setBusy] = useState(false)

  if (error && !data) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink to="/technician/jobs">My jobs</BackLink>
        <LoadError error={error} onRetry={error.status === 404 ? undefined : reload} />
      </div>
    )
  }
  if (loading && !data) return <Loading label="Loading the job…" />

  const r = data.request
  const next = technicianNext(r)
  const myBid = r.bids.find((b) => b.status === 'accepted')
  const progress = trackProgress(r)

  const move = async (status) => {
    setBusy(true)
    try {
      const { request } = await api(`/jobs/${r.service_request_id}/status`, { method: 'PATCH', body: { status } })
      setData({ request })
      setNotice({
        text: status === 'in_progress' ? 'Job started. Submit your invoice when the work is done.' : `Job completed. ${money(request.payment.amount)} is released to you.`,
        failed: false,
      })
    } catch (e) {
      setNotice({ text: e.message, failed: true })
    } finally {
      setBusy(false)
      setConfirmDone(false)
    }
  }

  const prompt = {
    answer: <>This booking waits for your answer. <Link to="/technician/jobs" className="font-semibold underline underline-offset-2">Answer it in My jobs</Link>.</>,
    start: <>{r.customer.first_name} paid {money(r.payment?.amount ?? 0)} into escrow. Start when you begin the work.</>,
    invoice: <>When the work is done, submit your invoice for {money(r.payment?.amount ?? 0)}.</>,
    complete: <>Invoice sent. Mark the job completed to release {money(r.payment?.amount ?? 0)} to you.</>,
  }

  return (
    <div className="flex flex-col gap-5">
      <BackLink to="/technician/jobs">My jobs</BackLink>
      <RequestHeading request={r} />
      <Notice {...notice} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:items-start">
        <div className="flex flex-col gap-5">
          {(next || (r.status === 'assigned' && r.payment?.status !== 'held')) && (
            <Spotlight
              title={next ? next.label : r.payment?.status === 'pending' ? 'Payment awaiting verification' : 'Waiting for payment'}
              action={
                next?.key === 'start' ? <button type="button" disabled={busy} onClick={() => move('in_progress')} className={button.onSpotlight}>Start the job</button>
                  : next?.key === 'invoice' ? <Link to={`/technician/jobs/${r.service_request_id}/invoice`} className={button.onSpotlight}>Submit invoice</Link>
                    : next?.key === 'complete' ? <button type="button" disabled={busy} onClick={() => setConfirmDone(true)} className={button.onSpotlight}>Mark completed</button>
                      : null
              }
            >
              {next
                ? prompt[next.key]
                : r.payment?.status === 'pending'
                  ? `${r.customer.first_name} submitted a transfer reference. You can start once TechSync staff verify it.`
                  : `${r.customer.first_name} hasn't paid into escrow yet. You can start once they have.`}
            </Spotlight>
          )}

          <section aria-labelledby="details-title" className={`${frame.toolbox} p-6`}>
            <FrameArt kind="toolbox" />
            <h3 id="details-title" className="mb-4 text-[15px] font-semibold">Details</h3>
            <RequestFacts request={r} />
            <dl className="mt-5 grid gap-x-6 gap-y-4 border-t border-line pt-4 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-muted">Customer</dt><dd className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">{fullName(r.customer)}<MessageLink person={r.customer} /></dd></div>
              {myBid && <div><dt className="text-xs text-muted">Your price</dt><dd className="mt-0.5">{money(myBid.proposed_price)}, about {duration(myBid.estimated_minutes)}</dd></div>}
            </dl>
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
        open={confirmDone}
        title="Mark this job completed?"
        description={`${r.customer.first_name} is told the work is done, and the ${money(r.payment?.amount ?? 0)} in escrow is released to you.`}
        onClose={() => setConfirmDone(false)}
      >
        <div className="flex justify-end gap-3">
          <button type="button" onClick={() => setConfirmDone(false)} className={button.secondary}>Not yet</button>
          <button type="button" disabled={busy} onClick={() => move('completed')} className={button.primary}>Mark completed</button>
        </div>
      </Modal>
    </div>
  )
}
