import MessageLink from '../../components/domain/MessageLink.jsx'
import { useState } from 'react'
import { Check } from 'lucide-react'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Rating from '../../components/ui/Rating.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Table from '../../components/ui/Table.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { dateShort, fullName } from '../../lib/format.js'
import { useApi } from '../../lib/useApi.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Company functionality C2 (report §2.7): technicians who work for the company, and those who named it at
// sign-up and wait for an answer (DECISIONS D-031). GET/POST /companies/me/technicians.

const years = (n) => (n === 1 ? '1 year' : `${n} years`)

export default function Technicians() {
  const { data, error, loading, reload, setData } = useApi('/companies/me/technicians')
  const [busy, setBusy] = useState(null)
  const [confirmId, setConfirmId] = useState(null)
  const [notice, setNotice] = useState({ text: '', failed: false })

  if (error && !data) return <LoadError error={error} onRetry={reload} />
  if (loading && !data) return <Loading label="Loading your technicians…" />

  const answer = async (tech, decision) => {
    setBusy(tech.user_id)
    try {
      const { technician } = await api('/companies/me/technicians', { method: 'POST', body: { technician_id: tech.user_id, decision } })
      setData((d) => ({
        requests: d.requests.filter((r) => r.user_id !== tech.user_id),
        members: decision === 'accept' ? [...d.members, technician] : d.members,
      }))
      setNotice({
        text: decision === 'accept'
          ? `${fullName(tech)} now works for your company.`
          : `You declined ${fullName(tech)}. They stay on TechSync as a freelancer.`,
        failed: false,
      })
    } catch (e) {
      setNotice({ text: e.message, failed: true })
    } finally {
      setBusy(null)
    }
  }

  const remove = async (tech) => {
    setBusy(tech.user_id)
    try {
      const res = await api(`/companies/me/technicians/${tech.user_id}`, { method: 'DELETE' })
      setData((d) => ({ ...d, members: d.members.filter((m) => m.user_id !== tech.user_id) }))
      setConfirmId(null)
      const reassigned = res?.reassigned ?? 0
      const unassigned = res?.unassigned ?? 0
      const parts = []
      if (reassigned > 0) parts.push(`${reassigned} active ${reassigned === 1 ? 'job was' : 'jobs were'} automatically reassigned to another technician in your company.`)
      if (unassigned > 0) parts.push(`${unassigned} active ${unassigned === 1 ? 'job was' : 'jobs were'} reopened for bids because no colleague was left.`)
      const extra = parts.length ? ` ${parts.join(' ')}` : ''
      setNotice({ text: `${fullName(tech)} was removed from your company and is now a freelancer.${extra}`, failed: false })
    } catch (e) {
      setNotice({ text: e.message, failed: true })
    } finally {
      setBusy(null)
    }
  }

  const { members, requests } = data
  const columns = [
    {
      key: 'name', header: 'Technician', sort: (t) => fullName(t),
      cell: (t) => (
        <div className="min-w-40">
          <p className="font-medium">{fullName(t)}</p>
          <p className="text-xs text-muted">{t.phone_number}</p>
        </div>
      ),
    },
    {
      key: 'message', header: <span className="sr-only">Message</span>,
      cell: (t) => (
        <MessageLink person={{ ...t, user_type: 'technician' }} />
      ),
    },
    { key: 'skills', header: 'Skills', cell: (t) => <span className="text-[13px]">{t.skills.join(', ') || '—'}</span> },
    { key: 'exp', header: 'Experience', align: 'right', sort: (t) => t.years_of_experience, cell: (t) => years(t.years_of_experience) },
    { key: 'rating', header: 'Rating', align: 'right', sort: (t) => t.rating_cache ?? -1, cell: (t) => <Rating value={t.rating_cache} /> },
    { key: 'active', header: 'Availability', cell: (t) => <StatusBadge label={t.is_active === false ? 'Paused' : 'Active'} tone={t.is_active === false ? 'warning' : 'good'} /> },
    { key: 'verified', header: 'Identity', cell: (t) => <StatusBadge label={t.is_verified ? 'Verified' : 'Not verified yet'} tone={t.is_verified ? 'good' : 'neutral'} /> },
    {
      key: 'actions', header: <span className="sr-only">Actions</span>, align: 'right',
      cell: (t) => (confirmId === t.user_id ? (
        <span className="inline-flex items-center gap-1.5">
          <button type="button" disabled={busy === t.user_id} onClick={() => remove(t)} className={`${button.small} border-danger text-danger`}>
            {busy === t.user_id ? 'Removing…' : 'Confirm'}
          </button>
          <button type="button" disabled={busy === t.user_id} onClick={() => setConfirmId(null)} className={button.small}>Cancel</button>
        </span>
      ) : (
        <button type="button" onClick={() => setConfirmId(t.user_id)} className="cursor-pointer text-xs font-medium text-danger hover:underline">
          Remove
        </button>
      )),
    },
  ]

  return (
    <div className="flex flex-col gap-8">
      <p role="status" className={`text-sm empty:hidden ${notice.failed ? 'text-danger' : 'text-muted'}`}>{notice.text}</p>
      <section aria-labelledby="requests-title">
        <h2 id="requests-title" className="text-[15px] font-semibold">Asking to join</h2>
        <p className="mt-0.5 mb-3 text-sm text-muted">They named your company when they signed up. They appear under your name only after you accept.</p>
        {requests.length === 0 ? (
          <p className="rounded-[20px] border-2 border-dashed border-line px-5 py-6 text-sm text-muted">No one is waiting. When a technician names your company at sign-up, they appear here.</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {requests.map((t) => (
              <li key={t.user_id} className={`${frame.track} flex flex-col gap-3 p-6`}>
                <FrameArt kind="track" />
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{fullName(t)}</p>
                    <p className="text-xs text-muted">Joined TechSync {dateShort(t.created_at)}</p>
                  </div>
                  <StatusBadge label={t.is_verified ? 'Verified' : 'Not verified yet'} tone={t.is_verified ? 'good' : 'neutral'} />
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
                  <dt className="text-muted">Skills</dt><dd>{t.skills.join(', ') || '—'}</dd>
                  <dt className="text-muted">Experience</dt><dd>{years(t.years_of_experience)}</dd>
                  <dt className="text-muted">Based in</dt><dd>{t.address_governorate ?? '—'}</dd>
                  <dt className="text-muted">Contact</dt><dd>{t.email}</dd>
                </dl>
                <div className="flex gap-2">
                  <button type="button" disabled={busy === t.user_id} onClick={() => answer(t, 'accept')} className={button.smallPrimary} aria-label={`Accept ${fullName(t)}`}>
                    <Check aria-hidden="true" /> Accept
                  </button>
                  <button type="button" disabled={busy === t.user_id} onClick={() => answer(t, 'decline')} className={button.small} aria-label={`Decline ${fullName(t)}`}>
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="members-title">
        <h2 id="members-title" className="mb-3 text-[15px] font-semibold">Working for you <span className="font-normal text-muted">{members.length}</span></h2>
        <Table
          caption="Technicians working for your company"
          columns={columns}
          rows={members}
          rowKey={(t) => t.user_id}
          initialSort={{ key: 'name', dir: 'asc' }}
          empty="No technicians work for you yet. Accept a request above to add one."
        />
      </section>
    </div>
  )
}
