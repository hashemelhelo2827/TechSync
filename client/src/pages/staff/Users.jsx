import MessageLink from '../../components/domain/MessageLink.jsx'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { Search } from 'lucide-react'
import FrameArt from '../../components/ui/FrameArt.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Table from '../../components/ui/Table.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { api } from '../../lib/api.js'
import { useAuth } from '../../lib/auth/context.js'
import { date, dateShort, money, number, statusLabel } from '../../lib/format.js'
import { displayName, TYPE_LABEL } from '../../lib/staff.js'
import { useApi } from '../../lib/useApi.js'

// Admin functionality 5 and Support functionality 4 (report §2.5, §2.6): find any account, see what it has done,
// verify it, disable or reopen it. GET /staff/users, GET /support/users/:id, PATCH /staff/users/:id. The open
// account sits in the vertical caliper, the sheet's "profile and diagnostics" frame (DECISIONS D-063).
// ?type= filters the list and ?user= names the open account, so other pages can link straight to one.

const TYPES = [['', 'All'], ['customer', 'Customers'], ['technician', 'Technicians'], ['company', 'Companies'], ['staff', 'Staff']]
const ACTION = { verified: 'Verified', unverified: 'Verification removed', deactivated: 'Disabled', reactivated: 'Reopened' }

export default function Users() {
  const [params, setParams] = useSearchParams()
  const type = params.get('type') ?? ''
  const openId = Number(params.get('user')) || null
  const [q, setQ] = useState('')
  const list = useApi('/staff/users')
  const set = (key, value) => setParams((p) => { if (value) p.set(key, value); else p.delete(key); return p }, { replace: true })

  if (list.error && !list.data) return <LoadError error={list.error} onRetry={list.reload} />
  if (!list.data) return <Loading label="Loading accounts…" />

  const all = list.data.users
  const needle = q.trim().toLowerCase()
  const shown = all
    .filter((u) => !type || u.user_type === type)
    .filter((u) => !needle || [displayName(u), u.company_name, u.email, u.phone_number].some((v) => v?.toLowerCase().includes(needle)))
  const updateRow = (user) => list.setData((d) => ({ users: d.users.map((u) => (u.user_id === user.user_id ? { ...u, ...user } : u)) }))

  const columns = [
    {
      key: 'name', header: 'Account', sort: (u) => displayName(u),
      cell: (u) => (
        <button type="button" onClick={() => set('user', u.user_id)} aria-current={u.user_id === openId ? 'true' : undefined}
          className="min-w-40 cursor-pointer rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
          <span className={`block font-medium underline-offset-2 hover:underline ${u.user_id === openId ? 'text-accent-text' : ''}`}>{displayName(u)}</span>
          <span className="block text-xs text-muted">{u.email}</span>
        </button>
      ),
    },
    { key: 'type', header: 'Type', sort: (u) => u.user_type, cell: (u) => TYPE_LABEL[u.user_type] },
    { key: 'gov', header: 'Governorate', sort: (u) => u.address_governorate ?? '', cell: (u) => u.address_governorate ?? <span className="text-muted">Not given</span> },
    { key: 'joined', header: 'Joined', sort: (u) => u.created_at, cell: (u) => dateShort(u.created_at) },
    {
      key: 'state', header: 'State', sort: (u) => `${u.is_active ? 1 : 0}${u.is_verified ? 1 : 0}`,
      cell: (u) => !u.is_active ? <StatusBadge tone="critical" label="Disabled" /> : u.is_verified ? <StatusBadge tone="good" label="Verified" /> : <StatusBadge tone="warning" label="Not verified" />,
    },
  ]

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_23rem] xl:items-start">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented label="Account type" value={type} onChange={(v) => set('type', v)}
            options={TYPES.map(([value, label]) => ({ value, label, count: all.filter((u) => !value || u.user_type === value).length }))} />
          <label className="relative block w-full sm:w-64">
            <span className="sr-only">Search accounts</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email or phone"
              className="h-10 w-full rounded-full border border-line bg-card pr-4 pl-9 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink" />
          </label>
        </div>
        <Table caption="Accounts" columns={columns} rows={shown} rowKey={(u) => u.user_id} initialSort={{ key: 'joined', dir: 'desc' }} empty="No account matches." />
      </div>

      <div className="xl:sticky xl:top-4">
        {openId ? <Account key={openId} id={openId} onChange={updateRow} onClose={() => set('user', '')} /> : (
          <section aria-label="Account details" className={`${frame.caliper} px-6 py-8`}>
            <FrameArt kind="caliper" />
            <p className="font-semibold">Pick an account</p>
            <p className="mt-1 text-sm text-muted">Its details, what it has done on TechSync, and the actions staff can take appear here.</p>
          </section>
        )}
      </div>
    </div>
  )
}

function Fact({ label, children }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right font-medium tabular-nums">{children}</dd>
    </div>
  )
}

function Account({ id, onChange, onClose }) {
  const { user: me } = useAuth()
  const res = useApi(`/support/users/${id}`)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState({ text: '', failed: false })

  if (res.error && !res.data) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data) return <Loading label="Loading the account…" />
  const { user: u, activity: a, history } = res.data

  const change = async (body, done) => {
    setBusy(true)
    try {
      const next = await api(`/staff/users/${id}`, { method: 'PATCH', body })
      res.setData(next)
      onChange(next.user)
      setNotice({ text: done, failed: false })
    } catch (e) {
      setNotice({ text: e.message, failed: true })
    } finally {
      setBusy(false)
    }
  }
  const name = displayName(u)

  return (
    <section aria-labelledby="account-title" className={`${frame.caliper} is-deep px-6 py-5`}>
      <FrameArt kind="caliper" />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="account-title" className="truncate text-lg font-semibold">{name}</h2>
          <p className="mt-0.5 text-xs text-muted">Account #{u.user_id}, joined {date(u.created_at)}</p>
        </div>
        <button type="button" onClick={onClose} className={button.chip}>Close</button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Tag tone="accent">{TYPE_LABEL[u.user_type]}{u.role ? `, ${u.role}` : ''}</Tag>
        {!u.is_active ? <Tag tone="critical">Disabled</Tag> : u.is_verified ? <Tag tone="good">Verified</Tag> : <Tag tone="brass">Not verified</Tag>}
      </div>

      <dl className="mt-4 divide-y divide-line border-y border-line">
        <Fact label="Email">{u.email}</Fact>
        <Fact label="Phone">{u.phone_number}</Fact>
        <Fact label="Governorate">{u.address_governorate ?? 'Not given'}</Fact>
        {u.user_type === 'technician' && (
          <>
            <Fact label="Works for">{u.company_name ?? 'Freelance'}</Fact>
            <Fact label="Experience">{u.years_of_experience === null ? 'Not given' : `${u.years_of_experience} years`}</Fact>
            <Fact label="Skills">{u.skills.join(', ') || 'None listed'}</Fact>
            <Fact label="Qualifications">{u.qualifications?.join(', ') || 'None listed'}</Fact>
            <Fact label="Rating">{u.rating_cache === null ? 'No reviews yet' : `${Number(u.rating_cache).toFixed(1)} of 5`}</Fact>
            <Fact label="Jobs completed">{number(u.jobs_done)}</Fact>
            <Fact label="Paid out to them">{money(u.earned)}</Fact>
          </>
        )}
        {u.user_type === 'company' && (
          <>
            <Fact label="Registration">{u.registration_number}</Fact>
            <Fact label="Tax number">{u.tax_number}</Fact>
            {u.business_category && <Fact label="Category">{u.business_category}</Fact>}
            {u.website && <Fact label="Website">{u.website}</Fact>}
            <Fact label="Orders sold">{number(u.orders_sold)}</Fact>
            <Fact label="Technicians">{number(u.technicians)}</Fact>
            <Fact label="Paid out to them">{money(u.earned)}</Fact>
          </>
        )}
        {u.user_type === 'customer' && <Fact label="Service requests">{number(u.requests)}</Fact>}
        {u.user_type === 'staff' && <Fact label="Shift">{u.department_shift ?? 'Not given'}</Fact>}
        {u.user_type !== 'staff' && (
          <>
            <Fact label="Orders placed">{number(a.orders_placed)}</Fact>
            <Fact label="Paid in">{money(a.paid)}</Fact>
            <Fact label="Reviews written">{number(a.reviews_written)}</Fact>
            <Fact label="Royal Points">{a.tier ? `${number(a.points)}, ${a.tier}` : 'None yet'}</Fact>
          </>
        )}
        <Fact label="Support tickets">{number(a.tickets)}</Fact>
      </dl>

      {u.user_id !== me.user_id && (
        <div className="mt-4 flex flex-wrap gap-2">
          {u.user_type !== 'staff' && (
            <button type="button" disabled={busy || !u.is_active} className={u.is_verified ? button.small : button.smallAccent}
              onClick={() => change({ is_verified: !u.is_verified }, u.is_verified ? `${name} is no longer verified.` : `${name} is verified.`)}>
              {u.is_verified ? 'Remove verification' : 'Verify account'}
            </button>
          )}
          {(u.user_type !== 'staff' || me.role === 'admin') && (
            <button type="button" disabled={busy} className={button.small}
              onClick={() => change({ is_active: !u.is_active }, u.is_active ? `${name} can no longer sign in.` : `${name} can sign in again.`)}>
              {u.is_active ? 'Disable account' : 'Reopen account'}
            </button>
          )}
          {u.is_active && <MessageLink person={u} />}
        </div>
      )}
      <Notice text={notice.text} failed={notice.failed} className="mt-2" />

      <h3 className="mt-5 text-[13px] font-semibold">What staff did</h3>
      {history.length === 0 ? <p className="mt-1 text-xs text-muted">Nothing yet.</p> : (
        <ol className="mt-1.5 flex flex-col gap-1.5">
          {history.map((h) => (
            <li key={`${h.changed_at}${h.action}`} className="text-xs">
              <span className="font-medium">{ACTION[h.action] ?? statusLabel(h.action)}</span>
              <span className="text-muted"> by {displayName(h.staff)}, {dateShort(h.changed_at)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
