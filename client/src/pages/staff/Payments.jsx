import { useState } from 'react'
import { Link } from 'react-router'
import { Lock, Search } from 'lucide-react'
import BarChart from '../../components/ui/BarChart.jsx'
import ChartCard from '../../components/ui/ChartCard.jsx'
import Field from '../../components/ui/Field.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import { CogShape, HexNutShape, OilCanShape, ShapeStat } from '../../components/ui/Shapes.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Table from '../../components/ui/Table.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { api } from '../../lib/api.js'
import { dateShort, money, moneyWhole, month, monthShort, number, statusLabel } from '../../lib/format.js'
import { disputed, displayName } from '../../lib/staff.js'
import { useApi } from '../../lib/useApi.js'

// Admin functionality 6 (report §2.5): monitor transactions, escrow and payment flows. Read-only: a dispute is
// decided in Disputes. Escrow, released and refunded totals in shape containers (DECISIONS D-050), money through
// escrow by month on the rack, every payment in a track table (D-066). GET /staff/payments; payments.status and
// payments.method from report §3.12.2.

const FILTERS = [
  ['all', 'All', () => true],
  ['held', 'In escrow', (p) => p.status === 'held'],
  ['released', 'Released', (p) => p.status === 'released'],
  ['refunded', 'Refunded', (p) => p.status === 'refunded'],
  ['pending', 'Pending', (p) => p.status === 'pending'],
  ['disputed', 'Disputed', disputed],
]

const total = (list) => list.reduce((s, p) => s + Number(p.amount), 0)
const plural = (n, one, many) => `${number(n)} ${n === 1 ? one : many}`

// What a payment paid for, in words.
const purpose = (p) => (p.request ? `Job #${p.request.service_request_id}, ${p.request.service}` : p.order ? `Order #${p.order.order_id}` : 'Not linked')

// The last six calendar months, oldest first, as "YYYY-MM".
function lastSixMonths() {
  const now = new Date()
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1))
    return d.toISOString().slice(0, 7)
  })
}

export default function Payments() {
  const res = useApi('/staff/payments')
  const accountsRes = useApi('/payments/accounts')
  const [show, setShow] = useState('all')
  const [q, setQ] = useState('')
  const [notice, setNotice] = useState('')
  const [actionErr, setActionErr] = useState('')
  const [busyId, setBusyId] = useState(null)
  if (res.error && !res.data) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data) return <Loading label="Loading payments…" />

  const decide = async (p, action) => {
    setBusyId(p.payment_id)
    setNotice('')
    setActionErr('')
    try {
      const { payment: updated } = await api(`/staff/payments/${p.payment_id}`, { method: 'PATCH', body: { action } })
      res.setData((d) => ({ payments: d.payments.map((x) => (x.payment_id === updated.payment_id ? updated : x)) }))
      setNotice(action === 'approve' ? `Payment #${p.payment_id} approved and held in escrow.` : `Payment #${p.payment_id} rejected.`)
    } catch (err) {
      setActionErr(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const all = res.data.payments
  const by = (status) => all.filter((p) => p.status === status)
  const held = by('held')
  const released = by('released')
  const refunded = by('refunded')
  const heldDisputed = held.filter(disputed).length

  // Money that went through escrow, by the month it was paid in. A refunded payment went back, so it is left out.
  const months = lastSixMonths().map((m) => {
    const paid = all.filter((p) => (p.status === 'held' || p.status === 'released') && p.created_at.startsWith(m))
    return { month: m, amount: total(paid), payments: paid.length }
  })

  const test = FILTERS.find(([k]) => k === show)[2]
  const needle = q.trim().toLowerCase()
  const matches = (p) => !needle || [`#${p.payment_id}`, p.reference_number, displayName(p.payer), displayName(p.payee), purpose(p), p.method].some((v) => v?.toLowerCase().includes(needle))
  const shown = all.filter((p) => test(p) && matches(p))

  const columns = [
    {
      key: 'id', header: 'Payment', sort: (p) => p.created_at,
      cell: (p) => (
        <>
          <span className="block font-medium tabular-nums">#{p.payment_id}</span>
          <span className="block text-xs text-muted">{dateShort(p.created_at)}</span>
        </>
      ),
    },
    { key: 'payer', header: 'Paid by', sort: (p) => displayName(p.payer), cell: (p) => <PersonLink person={p.payer} /> },
    { key: 'payee', header: 'Paid to', sort: (p) => displayName(p.payee), cell: (p) => (p.payee ? <PersonLink person={p.payee} /> : <span className="text-muted">No one</span>) },
    {
      key: 'for', header: 'For', sort: purpose,
      cell: (p) => (p.request
        ? <Link to={`/staff/requests?request=${p.request.service_request_id}`} className="underline underline-offset-2 hover:text-accent-text">{purpose(p)}</Link>
        : purpose(p)),
    },
    { key: 'method', header: 'Method', sort: (p) => p.method, cell: (p) => statusLabel(p.method) },
    { key: 'ref', header: 'Reference', cell: (p) => (p.reference_number ? <span className="font-mono text-xs">{p.reference_number}</span> : <span className="text-muted">—</span>) },
    { key: 'amount', header: 'Amount', align: 'right', sort: (p) => Number(p.amount), cell: (p) => (
      <span className="flex flex-col items-end tabular-nums">
        <span>{money(p.amount)}</span>
        {p.discount > 0 && <span className="text-[11px] text-muted">−{money(p.discount)} reward</span>}
        {p.bonus > 0 && <span className="text-[11px] text-good">+{money(p.bonus)} bonus</span>}
      </span>
    ) },
    {
      key: 'status', header: 'Status', sort: (p) => p.status,
      cell: (p) => (
        <span className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={p.status} />
          {disputed(p) && <Tag tone="critical">Disputed</Tag>}
        </span>
      ),
    },
    {
      key: 'actions', header: 'Action', align: 'right',
      cell: (p) => (p.status === 'pending' ? (
        <span className="inline-flex items-center gap-1.5">
          <button type="button" disabled={busyId === p.payment_id} onClick={() => decide(p, 'approve')} className={`${button.small} border-accent text-accent-text`}>
            {busyId === p.payment_id ? 'Saving…' : 'Approve'}
          </button>
          <button type="button" disabled={busyId === p.payment_id} onClick={() => decide(p, 'reject')} className={`${button.small} border-danger text-danger`}>
            Reject
          </button>
        </span>
      ) : null),
    },
  ]

  return (
    <div className="flex flex-col gap-8">
      <p className="max-w-prose text-sm text-muted">
        Every payment on TechSync. A job or an order is paid into escrow, released to the technician or company when the work is done or the
        parts arrive, and refunded when it is cancelled.
      </p>

      <Notice text={notice} />
      {actionErr && <p role="alert" className="text-sm text-danger">{actionErr}</p>}
      {accountsRes.error && !accountsRes.data && (
        <LoadError error={accountsRes.error} onRetry={accountsRes.reload} />
      )}
      {accountsRes.data && (
        <PlatformAccounts
          data={accountsRes.data}
          onSaved={(next) => accountsRes.setData(next)}
        />
      )}
      <div className="grid grid-cols-1 items-center gap-x-10 gap-y-8 sm:grid-cols-3">
        <HexNutShape label="In escrow" className="mx-auto w-full max-w-[13rem] sm:max-w-[17rem]">
          <ShapeStat label="In escrow" value={moneyWhole(total(held))}
            note={plural(held.length, 'payment', 'payments')}
            attention={heldDisputed ? `${plural(heldDisputed, 'payment', 'payments')} disputed` : undefined} />
        </HexNutShape>
        <CogShape label="Released" className="mx-auto w-full max-w-[13rem] sm:max-w-[17rem]">
          <ShapeStat label="Released" value={moneyWhole(total(released))} note={`${plural(released.length, 'payment', 'payments')} paid out`} />
        </CogShape>
        <OilCanShape label="Refunded" className="mx-auto w-full max-w-[11rem] sm:max-w-[14rem]">
          <ShapeStat label="Refunded" value={moneyWhole(total(refunded))} note={`${plural(refunded.length, 'payment', 'payments')} returned`} />
        </OilCanShape>
      </div>

      <ChartCard
        title="Money through escrow by month, EGP"
        caveat="Payments made each month that were held or released. Refunds are left out."
        table={{
          columns: [
            { key: 'm', header: 'Month', cell: (r) => month(r.month) },
            { key: 'n', header: 'Payments', align: 'right', cell: (r) => number(r.payments) },
            { key: 'a', header: 'Amount', align: 'right', cell: (r) => money(r.amount) },
          ],
          rows: months,
          rowKey: (r) => r.month,
        }}
      >
        <BarChart data={months} category="month" value="amount" formatValue={money} formatCategory={monthShort} />
      </ChartCard>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented label="Show" value={show} onChange={setShow} options={FILTERS.map(([value, label, f]) => ({ value, label, count: all.filter(f).length }))} />
          <label className="relative block w-full sm:w-72">
            <span className="sr-only">Search payments</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Number, person, job or order"
              className="h-10 w-full rounded-full border border-line bg-card pr-4 pl-9 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink" />
          </label>
        </div>
        <Table caption="Payments" columns={columns} rows={shown} rowKey={(p) => p.payment_id} initialSort={{ key: 'id', dir: 'desc' }}
          empty={needle ? 'No payment matches your search.' : 'No payment here.'} />
      </div>
    </div>
  )
}

function PersonLink({ person }) {
  return <Link to={`/staff/users?user=${person.user_id}`} className="whitespace-nowrap underline-offset-2 hover:underline">{displayName(person)}</Link>
}

// Platform receiving accounts (D-121): visible to staff, editable ONLY by the oldest active admin.
function PlatformAccounts({ data, onSaved }) {
  const { accounts, can_edit: canEdit } = data
  const [form, setForm] = useState(accounts)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [savedMsg, setSavedMsg] = useState('')
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    setSavedMsg('')
    try {
      const updated = await api('/staff/payment-accounts', { method: 'PUT', body: form })
      onSaved(updated)
      setForm(updated.accounts)
      setSavedMsg('Platform receiving accounts updated. Checkout and Parts now show these details.')
    } catch (err) {
      setErrors(err.fields ?? { root: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="platform-accounts-title" className={`${frame.track} p-6`}>
      <FrameArt kind="track" />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="platform-accounts-title" className="text-[15px] font-semibold">TechSync receiving accounts</h2>
          <p className="text-xs text-muted">
            {canEdit
              ? 'Shown to customers and technicians at checkout. Only you (the oldest active admin) can edit these.'
              : 'Shown to customers and technicians at checkout. Only the oldest active admin can edit these.'}
          </p>
        </div>
        {!canEdit && (
          <Tag tone="neutral"><Lock className="size-3" aria-hidden="true" />Read-only</Tag>
        )}
      </div>
      {canEdit ? (
        <form onSubmit={submit} noValidate>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Field label="Bank account label" value={form.bank_label} onChange={set('bank_label')} error={errors.bank_label} />
            <Field label="Bank account / IBAN" value={form.bank_account} onChange={set('bank_account')} error={errors.bank_account} />
            <Field label="Mobile wallet label" value={form.wallet_label} onChange={set('wallet_label')} error={errors.wallet_label} />
            <Field label="Mobile wallet number" value={form.wallet_number} onChange={set('wallet_number')} error={errors.wallet_number} />
          </div>
          {errors.root && <p role="alert" className="mb-3 text-sm text-danger">{errors.root}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={busy} className={`${button.accent} rounded-full`}>
              {busy ? 'Saving…' : 'Save payment accounts'}
            </button>
            <Notice text={savedMsg} />
          </div>
        </form>
      ) : (
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div className="rounded-[12px] bg-panel-solid px-4 py-3">
            <dt className="text-xs text-muted">{accounts.bank_label}</dt>
            <dd className="mt-1 font-mono font-semibold select-all">{accounts.bank_account}</dd>
          </div>
          <div className="rounded-[12px] bg-panel-solid px-4 py-3">
            <dt className="text-xs text-muted">{accounts.wallet_label}</dt>
            <dd className="mt-1 font-mono font-semibold select-all">{accounts.wallet_number}</dd>
          </div>
        </dl>
      )}
    </section>
  )
}
