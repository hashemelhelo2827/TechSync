import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Minus, Plus, Search, ShoppingBag, Trash2 } from 'lucide-react'
import Field, { SelectField } from '../../components/ui/Field.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { useAuth } from '../../lib/auth/context.js'
import { money, number } from '../../lib/format.js'
import { useApi } from '../../lib/useApi.js'
import { GOVERNORATES } from '../../lib/validation/company.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Technician functionalities 7 and 8 (report §2.3), and customers too (report §5 item 24, D-078): browse parts that
// companies list, and order them.
// GET /parts?q=, POST /orders (sp_place_order). An order is with one company (D-006), so the cart is split by
// company and checking out places one order per company. The payment is held until delivery (D-047).
// A reward bought with points (GET /rewards, D-075) takes its discount off one order: the biggest, when the cart is
// split. The company is still paid the full total.

const METHODS = [{ value: 'card', label: 'Card' }, { value: 'wallet', label: 'Wallet' }, { value: 'cash', label: 'Cash on delivery' }]
const key = (i) => `${i.company.user_id}:${i.part_id}`

export default function Parts() {
  const [params] = useSearchParams()
  const initialQ = params.get('q')?.trim() ?? ''
  const [q, setQ] = useState(initialQ)
  const [search, setSearch] = useState(initialQ)
  const { data, error, loading, reload } = useApi(`/parts${search ? `?q=${encodeURIComponent(search)}` : ''}`)
  const [cart, setCart] = useState({}) // key -> { item, qty }
  const [placed, setPlaced] = useState(null)

  const setQty = (item, qty) => setCart((c) => {
    const next = { ...c }
    if (qty <= 0) delete next[key(item)]
    else next[key(item)] = { item, qty: Math.min(qty, item.stock_qty) }
    return next
  })

  const lines = Object.values(cart)

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
      <section aria-labelledby="parts-title" className={frame.track}>
        <FrameArt kind="track" tint={{ light: 'glacier', dark: 'royal' }} />
        <TileHeader id="parts-title" title="Parts in stock" count={data?.items.length} note="Listed by companies that sell parts. Prices are per piece." />
        <form role="search" onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()) }} className="flex gap-2 px-6 pb-4">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search parts</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              type="search"
              value={q}
              onChange={(e) => { setQ(e.target.value); if (e.target.value === '') setSearch('') }}
              placeholder="Part, brand, model or company"
              className="h-10 w-full rounded-full border border-line bg-card pr-3 pl-9 text-sm focus-visible:outline-2 focus-visible:outline-accent"
            />
          </label>
          <button type="submit" className={`${button.accent} rounded-full`}>Search</button>
        </form>
        {error && !data ? <div className="px-6 pb-6"><LoadError error={error} onRetry={reload} /></div>
          : !data ? <Loading label="Loading parts…" />
          : data.items.length === 0 ? <p className="px-6 pb-10 text-center text-sm text-muted">{search ? `No parts match “${search}”. Try a shorter word or a brand.` : 'No parts are listed yet.'}</p>
          : (
            <ul className={`grid gap-x-3 gap-y-4 px-3 pb-3 sm:grid-cols-2 2xl:grid-cols-3 ${loading ? 'opacity-60' : ''}`}>
              {data.items.map((i) => {
                const inCart = cart[key(i)]?.qty ?? 0
                const out = i.stock_qty === 0
                return (
                  <li key={key(i)} data-active={inCart ? '' : undefined} className={`${frame.bin} flex flex-col gap-3 px-4 pt-3 pb-4`}>
                    <FrameArt kind="bin" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{i.name}</p>
                      <p className="truncate text-xs text-muted">{[i.brand, i.model_number].filter(Boolean).join(', ') || 'No brand given'}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Tag tone="accent">{i.company.company_name}</Tag>
                      {out ? <Tag tone="critical">Out of stock</Tag> : i.stock_qty <= 5 ? <Tag tone="brass">{i.stock_qty} left</Tag> : <span className="text-xs text-muted">{number(i.stock_qty)} in stock</span>}
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-2">
                      <p className="text-[15px] font-semibold tabular-nums">{money(i.unit_price)}</p>
                      {inCart ? <Stepper item={i} qty={inCart} setQty={setQty} />
                        : <button type="button" disabled={out} onClick={() => setQty(i, 1)} className={button.smallAccent} aria-label={`Add ${i.name} from ${i.company.company_name}`}><Plus aria-hidden="true" />Add</button>}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
      </section>

      <Cart lines={lines} setQty={setQty} placed={placed} onReload={reload} onPlaced={(orders) => { setPlaced(orders); setCart({}); reload() }} />
    </div>
  )
}

function Stepper({ item, qty, setQty }) {
  return (
    <span className="inline-flex items-center rounded-full bg-card ring-1 ring-line">
      <button type="button" onClick={() => setQty(item, qty - 1)} className="grid size-8 cursor-pointer place-items-center rounded-full hover:bg-select" aria-label={`One less ${item.name}`}><Minus className="size-3.5" aria-hidden="true" /></button>
      <span className="w-6 text-center text-sm font-semibold tabular-nums" aria-live="polite">{qty}</span>
      <button type="button" disabled={qty >= item.stock_qty} onClick={() => setQty(item, qty + 1)} className="grid size-8 cursor-pointer place-items-center rounded-full hover:bg-select disabled:opacity-40" aria-label={`One more ${item.name}`}><Plus className="size-3.5" aria-hidden="true" /></button>
    </span>
  )
}

function Cart({ lines, setQty, placed, onReload, onPlaced }) {
  const { user } = useAuth()
  const [form, setForm] = useState({ location_governorate: user.address_governorate ?? '', location_city: user.address_city ?? '', location_district: user.address_district ?? '', location_street: user.address_street ?? '', method: 'card', reference_number: '' })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [redemption, setRedemption] = useState('')
  const rewards = useApi('/rewards')
  const accountsRes = useApi('/payments/accounts')
  const liveAccounts = accountsRes.data?.accounts
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const byCompany = Object.values(lines.reduce((acc, l) => {
    const id = l.item.company.user_id
    acc[id] ??= { company: l.item.company, lines: [] }
    acc[id].lines.push(l)
    return acc
  }, {}))
  const total = lines.reduce((s, l) => s + l.qty * l.item.unit_price, 0)
  const groupTotal = (g) => g.lines.reduce((s, l) => s + l.qty * l.item.unit_price, 0)
  const ready = (rewards.data?.redemptions ?? []).filter((x) => x.status === 'pending' && x.reward.applies_to === 'orders')
  const chosen = ready.find((x) => String(x.redemption_id) === redemption)
  const target = chosen ? [...byCompany].sort((a, b) => groupTotal(b) - groupTotal(a))[0] : null
  const off = chosen ? Math.min(Number(chosen.reward.discount_egp), groupTotal(target)) : 0

  const needsTransfer = form.method !== 'cash'

  const checkout = async (e) => {
    e.preventDefault()
    const errs = {}
    if (!form.location_governorate) errs.location_governorate = 'Choose the governorate.'
    if (!form.location_street.trim()) errs.location_street = 'Enter the street and building.'
    if (needsTransfer && !form.reference_number.trim()) errs.reference_number = 'Enter the transfer reference number.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    const done = []
    const payloadForm = needsTransfer ? form : { ...form, reference_number: '' }
    try {
      for (const group of byCompany) {
        const { order } = await api('/orders', {
          method: 'POST',
          body: { company_id: group.company.user_id, items: group.lines.map((l) => ({ part_id: l.item.part_id, qty: l.qty })), ...payloadForm, ...(group === target ? { redemption_id: chosen.redemption_id } : {}) },
        })
        done.push(order)
        group.lines.forEach((l) => setQty(l.item, 0))
        if (group === target) {
          setRedemption('')
          rewards.reload()
        }
      }
      setRedemption('')
      rewards.reload()
      onPlaced(done)
    } catch (err) {
      if (done.length) onReload()
      setErrors({ ...(err.fields ?? {}), root: done.length ? `${err.message} The other ${done.length === 1 ? 'order was' : 'orders were'} placed.` : err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <aside aria-labelledby="cart-title" className={`${frame.toolbox} xl:sticky xl:top-4`}>
      <FrameArt kind="toolbox" tint={{ light: 'winterneva', dark: 'royal' }} />
      <TileHeader id="cart-title" title="Your cart" count={lines.reduce((s, l) => s + l.qty, 0)} note={byCompany.length > 1 ? `${byCompany.length} companies, so ${byCompany.length} orders` : undefined} />
      {placed && lines.length === 0 && (
        <div className="mx-4 mb-4 rounded-[14px] bg-accent-soft px-4 py-3 text-sm">
          <p role="status" className="font-semibold">{placed.length === 1 ? `Order ${placed[0].order_id} placed.` : `Orders ${placed.map((o) => o.order_id).join(' and ')} placed.`}</p>
          <p className="text-[13px] text-muted">
            {placed.some((o) => o.payment?.status === 'pending')
              ? 'Your transfer reference was submitted and is waiting for staff approval before escrow is held. '
              : 'Your order has been sent to the company (cash on delivery). '}
            <Link to={`/${user.user_type}/orders`} className="font-medium text-accent-text underline-offset-2 hover:underline">Track your orders</Link>
          </p>
        </div>
      )}
      {lines.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-6 pt-2 pb-8 text-center text-sm text-muted">
          <ShoppingBag className="size-8 text-accent/60" aria-hidden="true" />
          Add parts from the list to order them.
        </div>
      ) : (
        <form onSubmit={checkout} noValidate className="px-6 pb-6">
          {byCompany.map((g) => (
            <div key={g.company.user_id} className="mb-4 rounded-[14px] bg-panel-solid p-3">
              <p className="mb-2 text-xs font-semibold text-accent-text">{g.company.company_name}</p>
              <ul className="flex flex-col gap-2">
                {g.lines.map((l) => (
                  <li key={l.item.part_id} className="flex items-center gap-2 text-[13px]">
                    <span className="min-w-0 flex-1 truncate">{l.qty} × {l.item.name}</span>
                    <span className="tabular-nums">{money(l.qty * l.item.unit_price)}</span>
                    <button type="button" onClick={() => setQty(l.item, 0)} className="grid size-6 cursor-pointer place-items-center rounded-full text-muted hover:bg-select hover:text-ink" aria-label={`Remove ${l.item.name}`}><Trash2 className="size-3.5" aria-hidden="true" /></button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {ready.length > 0 && (
            <SelectField label="Use a reward" value={redemption} onChange={(e) => setRedemption(e.target.value)} error={errors.redemption_id}
              options={[{ value: '', label: 'No reward' }, ...ready.map((x) => ({ value: String(x.redemption_id), label: x.reward.name }))]}
              hint={chosen && byCompany.length > 1 ? `Taken off the ${target.company.company_name} order, the biggest.` : undefined} />
          )}
          {off > 0 && <p className="mb-1 flex items-baseline justify-between border-t border-dashed border-line pt-3 text-sm"><span className="text-muted">{chosen.reward.name}</span><span className="tabular-nums">−{money(off)}</span></p>}
          <p className={`mb-4 flex items-baseline justify-between pt-3 ${off ? '' : 'border-t border-dashed border-line'}`}><span className="text-sm text-muted">{off ? 'You pay' : 'Total'}</span><span className="text-xl font-semibold tabular-nums">{money(total - off)}</span></p>
          <SelectField
            label="Governorate"
            placeholder="Choose a governorate"
            options={GOVERNORATES.map((g) => ({ value: g, label: g }))}
            value={form.location_governorate}
            onChange={(e) => setForm((f) => ({ ...f, location_governorate: e.target.value, location_city: '', location_district: '' }))}
            error={errors.location_governorate}
          />
          <Field label="Street and building" value={form.location_street} onChange={set('location_street')} error={errors.location_street} />
          <SelectField label="Pay by" options={METHODS} value={form.method} onChange={set('method')} error={errors.method} />
          {needsTransfer && (
            <>
              <div className="mb-3 rounded-[12px] border border-line bg-panel-solid p-3 text-xs">
                {accountsRes.loading && !liveAccounts ? (
                  <p className="text-muted">Loading payment account details…</p>
                ) : (
                  <>
                    <p className="text-muted">
                      {form.method === 'wallet'
                        ? (liveAccounts?.wallet_label ?? 'TechSync Vodafone Cash / Wallet')
                        : (liveAccounts?.bank_label ?? 'TechSync Bank Account (CIB Egypt)')}
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-semibold select-all">
                      {form.method === 'wallet'
                        ? (liveAccounts?.wallet_number ?? '0100 912 5083')
                        : (liveAccounts?.bank_account ?? 'EG38 0010 0123 0000 0010 0045 8921 0')}
                    </p>
                    <p className="mt-1 text-muted">Transfer {money(total - off)} then enter the reference number below for staff verification.</p>
                  </>
                )}
              </div>
              <Field label="Transfer reference number" placeholder="e.g. TXN-849201" value={form.reference_number} onChange={set('reference_number')} error={errors.reference_number} />
            </>
          )}
          {errors.root && <p role="alert" className="mb-3 text-sm text-danger">{errors.root}</p>}
          <button type="submit" disabled={busy} className={`${button.accent} w-full rounded-full`}>{busy ? 'Placing…' : byCompany.length > 1 ? `Place ${byCompany.length} orders` : 'Place order'}</button>
        </form>
      )}
    </aside>
  )
}
