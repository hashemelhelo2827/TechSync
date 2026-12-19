import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { BadgeCheck, Building2, CalendarClock, Package, Users } from 'lucide-react'
import MessageLink from '../../components/domain/MessageLink.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import Hex from '../../components/ui/Hex.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import ProgressRing from '../../components/ui/ProgressRing.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { initialsOf, number } from '../../lib/format.js'
import { useApi } from '../../lib/useApi.js'
import { GOVERNORATES } from '../../lib/validation/company.js'

// Public company directory (D-123): search companies by name/category (pg_trgm typo-tolerant)
// and governorate, message a company, or open its profile to book an auto-assigned technician.

const control = 'h-10 w-full rounded-md border border-line bg-card px-3 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink'
const TYPE_LABEL = { technician_only: 'Service company', supplier_only: 'Parts supplier', both: 'Service & parts' }

export default function Companies() {
  const [typed, setTyped] = useState('')
  const [q, setQ] = useState('')
  const [governorate, setGovernorate] = useState('')

  useEffect(() => {
    const id = setTimeout(() => setQ(typed.trim()), 250)
    return () => clearTimeout(id)
  }, [typed])

  const query = new URLSearchParams()
  if (q) query.set('q', q)
  if (governorate) query.set('governorate', governorate)
  const { data, error, loading, reload } = useApi(`/companies${query.size ? `?${query}` : ''}`)
  const list = data?.companies ?? []

  return (
    <div className="flex flex-col gap-5">
      <form role="search" aria-label="Find a company" onSubmit={(e) => e.preventDefault()} className={`${frame.track} grid gap-3 p-5 sm:grid-cols-[2fr_1fr] sm:items-end`}>
        <FrameArt kind="track" />
        <div>
          <label htmlFor="company-q" className="mb-1.5 block text-[13px]">Company name or category</label>
          <input id="company-q" type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="NileFix, EgyptAir, HVAC, automotive…" className={`${control} placeholder:text-muted/70`} />
        </div>
        <div>
          <label htmlFor="company-gov" className="mb-1.5 block text-[13px]">Governorate</label>
          <select id="company-gov" value={governorate} onChange={(e) => setGovernorate(e.target.value)} className={control}>
            <option value="">Anywhere</option>
            {GOVERNORATES.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm text-muted">
          {loading && !data ? '' : `${number(list.length)} ${list.length === 1 ? 'company' : 'companies'}`}
        </p>
        <p className="text-sm text-muted">
          Looking for a freelance technician? <Link to="/customer/technicians" className="font-semibold text-ink underline underline-offset-2 hover:no-underline">Find a technician</Link>.
        </p>
      </div>

      {error && !data ? <LoadError error={error} onRetry={reload} /> : loading && !data ? <Loading label="Loading companies…" /> : list.length === 0 ? (
        <p className="rounded-[20px] border-2 border-dashed border-line px-5 py-10 text-center text-sm text-muted">
          No company matches that search. Try a shorter name or search anywhere.
        </p>
      ) : (
        <ul className={`grid gap-4 md:grid-cols-2 2xl:grid-cols-3 ${loading ? 'opacity-60' : ''}`}>
          {list.map((c) => (
            <li key={c.user_id} className={`${frame.caliper} flex flex-col gap-4 p-5`}>
              <FrameArt kind="caliper" />
              <div className="flex items-start gap-3.5">
                <Hex initials={initialsOf(c.company_name)} tone="accent" className="size-12 text-[14px]" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-semibold">
                    {c.company_name}
                    {c.is_verified && <BadgeCheck className="size-4 shrink-0 text-accent" aria-label="Verified" />}
                  </p>
                  <p className="text-[13px] text-muted">
                    {TYPE_LABEL[c.company_type] ?? c.company_type}{c.address_governorate ? `, ${c.address_governorate}` : ''}
                  </p>
                </div>
                {c.rating_avg != null
                  ? <ProgressRing value={Number(c.rating_avg)} max={5} label={`Rated ${Number(c.rating_avg).toFixed(1)} out of 5`} tone="brass">{Number(c.rating_avg).toFixed(1)}</ProgressRing>
                  : <Tag tone="accent">New</Tag>}
              </div>

              {c.business_category && (
                <div className="flex flex-wrap gap-1.5">
                  <Tag tone="accent"><Building2 className="size-3" aria-hidden="true" />{c.business_category}</Tag>
                </div>
              )}

              <dl className="grid grid-cols-3 gap-2 text-sm">
                <div>
                  <dt className="flex items-center gap-1 text-xs text-muted"><Users className="size-3" aria-hidden="true" />Techs</dt>
                  <dd className="font-medium">{number(c.technician_count)}</dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1 text-xs text-muted"><CalendarClock className="size-3" aria-hidden="true" />Free slots</dt>
                  <dd className="font-medium">{number(c.free_slots_count)}</dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1 text-xs text-muted"><Package className="size-3" aria-hidden="true" />Parts</dt>
                  <dd className="font-medium">{number(c.parts_count)}</dd>
                </div>
              </dl>

              <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-4">
                <MessageLink person={{ user_id: c.user_id, first_name: c.company_name, last_name: '', user_type: 'company' }} />
                <Link to={`/customer/companies/${c.user_id}`} className={`${button.smallAccent} shrink-0 whitespace-nowrap`}>
                  View company
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
