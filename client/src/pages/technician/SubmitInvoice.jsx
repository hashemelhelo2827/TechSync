import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import BackLink from '../../components/ui/BackLink.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { date, fullName, money } from '../../lib/format.js'
import { fullAddress } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Technician functionality 9 (report §2.3): bill the customer for a job in progress. The amount is the
// price agreed and held in escrow, so the invoice and the payment always match (DECISIONS D-044).
// One invoice per job (report §7.1 C25). POST /jobs/:id/invoice.

export default function SubmitInvoice() {
  const { id } = useParams()
  const { data, error, loading, reload } = useApi(`/requests/${id}`)
  const navigate = useNavigate()
  const [state, setState] = useState({ busy: false, error: '' })

  const back = `/technician/jobs/${id}`
  if (error && !data) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink to={back}>Job #{id}</BackLink>
        <LoadError error={error} onRetry={error.status === 404 ? undefined : reload} />
      </div>
    )
  }
  if (loading && !data) return <Loading label="Loading the job…" />

  const r = data.request
  const ready = r.status === 'in_progress' && !r.invoice && r.payment

  const submit = async () => {
    setState({ busy: true, error: '' })
    try {
      await api(`/jobs/${r.service_request_id}/invoice`, { method: 'POST' })
      navigate(back, { replace: true, state: { notice: `Invoice sent for ${money(r.payment.amount)}. Mark the job completed to be paid.` } })
    } catch (e) {
      setState({ busy: false, error: e.message })
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <BackLink to={back}>Job #{r.service_request_id}</BackLink>
      <section aria-labelledby="invoice-title" className={`${frame.clipboard} max-w-xl p-6 sm:p-8`}>
        <FrameArt kind="clipboard" />
        <h2 id="invoice-title" className="text-xl font-semibold tracking-tight">Invoice</h2>
        <p className="mt-1 text-sm text-muted">For {fullName(r.customer)}, {fullAddress(r)}</p>
        <table className="mt-6 w-full text-sm">
          <caption className="sr-only">Invoice lines</caption>
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th scope="col" className="pb-2 font-medium">Item</th>
              <th scope="col" className="pb-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-line">
              <td className="py-3">{r.service.name}, request #{r.service_request_id}<span className="block text-xs text-muted">Agreed on {date(r.events.find((e) => e.status === 'assigned')?.happened_at ?? r.created_at)}</span></td>
              <td className="py-3 text-right">{r.payment ? money(r.payment.amount) : '—'}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <th scope="row" className="pt-3 text-left">Total</th>
              <td className="pt-3 text-right">{r.payment ? money(r.payment.amount) : '—'}</td>
            </tr>
          </tfoot>
        </table>
        <p className="mt-5 text-[13px] text-muted">The amount is the price {r.customer.first_name} paid into escrow. It is released to you when you mark the job completed.</p>

        {r.invoice ? (
          <p className="mt-6 text-sm font-semibold">Already sent on {date(r.invoice.submitted_at)}. <Link to={back} replace className="underline underline-offset-2">Back to the job</Link></p>
        ) : ready ? (
          <>
            {state.error && <p role="alert" className="mt-4 text-sm text-danger">{state.error}</p>}
            <button type="button" disabled={state.busy} onClick={submit} className={`${button.accent} mt-6 rounded-full`}>{state.busy ? 'Sending…' : `Submit invoice for ${money(r.payment.amount)}`}</button>
          </>
        ) : (
          <p className="mt-6 text-sm">You can invoice a job once you have started it. <Link to={back} replace className="font-semibold underline underline-offset-2">Back to the job</Link></p>
        )}
      </section>
    </div>
  )
}
