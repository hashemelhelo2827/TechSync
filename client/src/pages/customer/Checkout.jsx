import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { CreditCard, ShieldCheck, TicketPercent, Wallet } from 'lucide-react'
import BackLink from '../../components/ui/BackLink.jsx'
import Field from '../../components/ui/Field.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { fullName, money } from '../../lib/format.js'
import { slotLabel } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Customer functionality 7 (report §2.2): pay the agreed price into escrow. TechSync holds it until the
// technician completes the job, then releases it (report §5 items 2 and 17). Only the method is stored,
// never card details (report §5 item 1), so there is nothing to type in. POST /requests/:id/pay.
// A reward bought with points (GET /rewards, D-075) takes its discount off what the customer pays; the technician
// is still paid the full price, which is what escrow holds.

const METHODS = [
  {
    value: 'card',
    label: 'Bank transfer / Card',
    note: 'Transfer to TechSync’s bank account and enter the reference number.',
    accountLabel: 'TechSync Bank Account (CIB Egypt)',
    accountValue: 'EG38 0010 0123 0000 0010 0045 8921 0',
    Icon: CreditCard,
  },
  {
    value: 'wallet',
    label: 'Mobile wallet (Vodafone Cash)',
    note: 'Transfer to TechSync’s mobile wallet and enter the reference number.',
    accountLabel: 'TechSync Vodafone Cash / Wallet',
    accountValue: '0100 912 5083',
    Icon: Wallet,
  },
]

export default function Checkout() {
  const { id } = useParams()
  const { data, error, loading, reload } = useApi(`/requests/${id}`)
  const rewards = useApi('/rewards')
  const accountsRes = useApi('/payments/accounts')
  const navigate = useNavigate()
  const [method, setMethod] = useState('card')
  const [referenceNumber, setReferenceNumber] = useState('')
  const [redemption, setRedemption] = useState('')
  const [state, setState] = useState({ busy: false, error: '', refError: '' })

  if (error && !data) return <LoadError error={error} onRetry={error.status === 404 ? undefined : reload} />
  if (loading && !data) return <Loading label="Loading the checkout…" />

  const r = data.request
  const back = `/customer/requests/${r.service_request_id}`
  const payable = r.status === 'assigned' && !r.payment
  const ready = (rewards.data?.redemptions ?? []).filter((x) => x.status === 'pending' && x.reward.applies_to === 'services')
  const chosen = ready.find((x) => String(x.redemption_id) === redemption)
  const off = chosen ? Math.min(Number(chosen.reward.discount_egp), Number(r.accepted_price)) : 0
  const due = Number(r.accepted_price ?? 0) - off

  const pay = async (e) => {
    e.preventDefault()
    const ref = referenceNumber.trim()
    if (due > 0 && !ref) {
      setState({ busy: false, error: '', refError: 'Enter the transfer reference number from your bank or wallet.' })
      return
    }
    setState({ busy: true, error: '', refError: '' })
    try {
      await api(`/requests/${r.service_request_id}/pay`, {
        method: 'POST',
        body: { method, ...(ref ? { reference_number: ref } : {}), ...(chosen ? { redemption_id: chosen.redemption_id } : {}) },
      })
      navigate(back, {
        state: {
          notice: due === 0 && !ref
            ? 'Payment recorded using your reward.'
            : `Transfer reference ${ref} submitted (${money(due)}). Waiting for TechSync staff approval before escrow is funded.`,
        },
      })
    } catch (err) {
      setState({ busy: false, error: err.message, refError: err.fields?.reference_number ?? '' })
    }
  }
  const liveAccounts = accountsRes.data?.accounts
  const methods = METHODS.map((m) => (
    m.value === 'card'
      ? { ...m, accountLabel: liveAccounts?.bank_label ?? m.accountLabel, accountValue: liveAccounts?.bank_account ?? m.accountValue }
      : { ...m, accountLabel: liveAccounts?.wallet_label ?? m.accountLabel, accountValue: liveAccounts?.wallet_number ?? m.accountValue }
  ))
  const activeMethod = methods.find((m) => m.value === method) ?? methods[0]

  return (
    <div className="flex flex-col gap-5">
      <BackLink to={back}>Request #{r.service_request_id}</BackLink>
      <div className="grid max-w-4xl gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-start">
        <section aria-labelledby="summary-title" className={`${frame.clipboard} p-6`}>
          <FrameArt kind="clipboard" />
          <h2 id="summary-title" className="text-[15px] font-semibold">You're paying for</h2>
          <dl className="mt-4 flex flex-col gap-3 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-muted">Service</dt><dd className="text-right">{r.service.name}</dd></div>
            {r.technician && <div className="flex justify-between gap-4"><dt className="text-muted">Technician</dt><dd className="text-right">{fullName(r.technician)}</dd></div>}
            {r.slot && <div className="flex justify-between gap-4"><dt className="text-muted">Time</dt><dd className="text-right">{slotLabel(r.slot)}</dd></div>}
            {off > 0 && (
              <>
                <div className="flex justify-between gap-4 border-t border-line pt-3"><dt className="text-muted">Price</dt><dd className="text-right tabular-nums">{money(r.accepted_price)}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-muted">{chosen.reward.name}</dt><dd className="text-right tabular-nums">−{money(off)}</dd></div>
              </>
            )}
            <div className="flex justify-between gap-4 border-t border-line pt-3 text-base font-semibold"><dt>{off ? 'You pay' : 'Total'}</dt><dd className="tabular-nums">{r.accepted_price ? money(due) : '—'}</dd></div>
          </dl>
          <div className="mt-5 flex gap-3 rounded-[14px] bg-brass-soft p-4 text-[13px]">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brass" aria-hidden="true" />
            <p>TechSync holds this money in escrow. {r.technician?.first_name ?? 'The technician'} is paid only when the job is completed; if you cancel before work starts, you get it back.</p>
          </div>
        </section>

        {payable ? (
          <form onSubmit={pay} className={`${frame.toolbox} p-6`}>
            <FrameArt kind="toolbox" />
            <fieldset>
              <legend className="text-[15px] font-semibold">Pay with</legend>
              <div className="mt-4 flex flex-col gap-2.5">
                {methods.map((m) => (
                  <label key={m.value} className="flex cursor-pointer items-center gap-3.5 rounded-[14px] border border-line p-4 has-checked:border-accent has-checked:bg-accent-soft/60 has-checked:ring-1 has-checked:ring-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink">
                    <input type="radio" name="method" value={m.value} checked={method === m.value} onChange={() => setMethod(m.value)} className="sr-only" />
                    <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-accent-soft text-accent-text" aria-hidden="true"><m.Icon className="size-4.5" /></span>
                    <span className="flex-1">
                      <span className="block text-sm font-semibold">{m.label}</span>
                      <span className="block text-[13px] text-muted">{m.note}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="mt-4 rounded-[14px] border border-line bg-panel-solid p-4 text-sm">
              <p className="text-xs font-medium text-muted">{activeMethod.accountLabel}</p>
              <p className="mt-1 font-mono text-[15px] font-semibold select-all">{activeMethod.accountValue}</p>
              <p className="mt-1 text-xs text-muted">Send {money(due)} to this TechSync account, then enter the transfer reference number below. Staff will verify and hold it in escrow.</p>
            </div>
            <div className="mt-4">
              <Field
                label="Transfer reference number"
                placeholder="e.g. TXN-849201"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                error={state.refError}
              />
            </div>
            {ready.length > 0 && (
              <fieldset className="mt-5">
                <legend className="flex items-center gap-1.5 text-[15px] font-semibold"><TicketPercent className="size-4 text-accent-text" aria-hidden="true" />Use a reward</legend>
                <div className="mt-3 flex flex-col gap-2">
                  {[{ redemption_id: '', label: 'No reward' }, ...ready.map((x) => ({ redemption_id: String(x.redemption_id), label: x.reward.name }))].map((o) => (
                    <label key={o.redemption_id || 'none'} className="flex cursor-pointer items-center gap-3 rounded-[12px] border border-line px-3.5 py-2.5 text-sm has-checked:border-accent has-checked:bg-accent-soft/60 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink">
                      <input type="radio" name="redemption" value={o.redemption_id} checked={redemption === o.redemption_id} onChange={() => setRedemption(o.redemption_id)} className="accent-[var(--accent)]" />
                      {o.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {state.error && <p role="alert" className="mt-4 text-sm text-danger">{state.error}</p>}
            <button type="submit" disabled={state.busy} className={`${button.accent} mt-5 w-full rounded-full`}>
              {state.busy ? 'Submitting…' : `Submit payment (${money(due)})`}
            </button>
          </form>
        ) : (
          <section className={`${frame.track} p-6 text-sm`}>
            <FrameArt kind="track" />
            <p className="font-semibold">{r.payment ? 'This request is already paid.' : 'There is nothing to pay yet.'}</p>
            <p className="mt-1 text-muted">
              {r.payment
                ? r.payment.status === 'pending'
                  ? 'Your transfer is waiting for staff verification.'
                  : `${money(r.payment.amount)} is ${r.payment.status === 'held' ? 'held in escrow' : r.payment.status}${r.payment.discount ? `; you paid ${money(r.payment.amount - r.payment.discount)} with a reward` : ''}.`
                : 'You pay once you accept a bid, or the technician accepts your booking.'}
            </p>
            <Link to={back} className={`${button.secondary} mt-4`}>Back to the request</Link>
          </section>
        )}
      </div>
    </div>
  )
}
