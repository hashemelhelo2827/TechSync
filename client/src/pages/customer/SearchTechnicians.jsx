import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { BadgeCheck, CalendarClock } from 'lucide-react'
import Hex from '../../components/ui/Hex.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import ProgressRing from '../../components/ui/ProgressRing.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { button } from '../../components/ui/button.js'
import { fullName, initialsOf, number } from '../../lib/format.js'
import { when } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'
import { GOVERNORATES } from '../../lib/validation/company.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Customer functionality 2 (report §2.2): search technicians by skill, location, rating and availability.
// GET /technicians. A card opens the profile (functionality 4), where a free slot can be booked (5).

const control = 'h-10 w-full rounded-md border border-line bg-card px-3 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink'

export default function SearchTechnicians() {
  const [skill, setSkill] = useState('')
  const [typedSkill, setTypedSkill] = useState('')
  const [techName, setTechName] = useState('')
  const [typedName, setTypedName] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [typedCompany, setTypedCompany] = useState('')
  const [governorate, setGovernorate] = useState('')
  const [minRating, setMinRating] = useState('')
  const [available, setAvailable] = useState(false)

  // Search once typing pauses, not on every key.
  useEffect(() => {
    const id = setTimeout(() => {
      setSkill(typedSkill.trim())
      setTechName(typedName.trim())
      setCompanyName(typedCompany.trim())
    }, 250)
    return () => clearTimeout(id)
  }, [typedSkill, typedName, typedCompany])

  const query = new URLSearchParams()
  if (skill) query.set('skill', skill)
  if (techName) query.set('name', techName)
  if (companyName) query.set('company', companyName)
  if (governorate) query.set('governorate', governorate)
  if (minRating) query.set('min_rating', minRating)
  if (available) query.set('available', 'true')
  const { data, error, loading, reload } = useApi(`/technicians${query.size ? `?${query}` : ''}`)
  const list = data?.technicians ?? []

  return (
    <div className="flex flex-col gap-5">
      <form role="search" aria-label="Find a technician" onSubmit={(e) => e.preventDefault()} className={`${frame.track} grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3 xl:items-end`}>
        <FrameArt kind="track" />
        <div>
          <label htmlFor="skill" className="mb-1.5 block text-[13px]">Skill or qualification</label>
          <input id="skill" type="search" value={typedSkill} onChange={(e) => setTypedSkill(e.target.value)} placeholder="Split AC, brakes, HVAC…" className={`${control} placeholder:text-muted/70`} />
        </div>
        <div>
          <label htmlFor="tech-name" className="mb-1.5 block text-[13px]">Technician name</label>
          <input id="tech-name" type="search" value={typedName} onChange={(e) => setTypedName(e.target.value)} placeholder="Ahmed, Omar, Youssef…" className={`${control} placeholder:text-muted/70`} />
        </div>
        <div>
          <label htmlFor="company-name" className="mb-1.5 block text-[13px]">Company</label>
          <input id="company-name" type="search" value={typedCompany} onChange={(e) => setTypedCompany(e.target.value)} placeholder="NileFix, EgyptAir…" className={`${control} placeholder:text-muted/70`} />
        </div>
        <div>
          <label htmlFor="governorate" className="mb-1.5 block text-[13px]">Governorate</label>
          <select id="governorate" value={governorate} onChange={(e) => setGovernorate(e.target.value)} className={control}>
            <option value="">Anywhere</option>
            {GOVERNORATES.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="rating" className="mb-1.5 block text-[13px]">Rating</label>
          <select id="rating" value={minRating} onChange={(e) => setMinRating(e.target.value)} className={control}>
            <option value="">Any rating</option>
            <option value="4.5">4.5 and up</option>
            <option value="4">4 and up</option>
            <option value="3">3 and up</option>
          </select>
        </div>
        <label className="flex h-10 cursor-pointer items-center gap-2.5 text-sm whitespace-nowrap">
          <input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} className="size-4 accent-[var(--accent)]" />
          Free this week
        </label>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm text-muted">
          {loading && !data ? '' : `${number(list.length)} ${list.length === 1 ? 'technician' : 'technicians'}`}
        </p>
        <p className="text-sm text-muted">
          Want to book through a company? <Link to="/customer/companies" className="font-semibold text-ink underline underline-offset-2 hover:no-underline">Browse companies</Link> · or <Link to="/customer/requests/new" className="font-semibold text-ink underline underline-offset-2 hover:no-underline">Post a request</Link>.
        </p>
      </div>

      {error && !data ? <LoadError error={error} onRetry={reload} /> : loading && !data ? <Loading label="Finding technicians…" /> : list.length === 0 ? (
        <p className="rounded-[20px] border-2 border-dashed border-line px-5 py-10 text-center text-sm text-muted">
          Nobody matches all of that. Try a shorter skill, or search anywhere.
        </p>
      ) : (
        <ul className={`grid gap-4 md:grid-cols-2 2xl:grid-cols-3 ${loading ? 'opacity-60' : ''}`}>
          {list.map((t) => <TechnicianCard key={t.user_id} t={t} />)}
        </ul>
      )}
    </div>
  )
}

function TechnicianCard({ t }) {
  const name = fullName(t)
  return (
    <li className={`${frame.caliper} flex flex-col gap-4 p-5`}>
      <FrameArt kind="caliper" />
      <div className="flex items-start gap-3.5">
        <Hex initials={initialsOf(name)} className="size-12 text-[14px]" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 font-semibold">
            {name}
            {t.is_verified && <BadgeCheck className="size-4 shrink-0 text-accent" aria-label="Verified" />}
          </p>
          <p className="text-[13px] text-muted">
            {t.company ? (
              <Link to={`/customer/companies/${t.company.user_id}`} className="font-medium text-ink underline-offset-2 hover:underline">
                {t.company.company_name}
              </Link>
            ) : 'Freelance'}{t.address_governorate ? `, ${t.address_governorate}` : ''}
          </p>
        </div>
        {t.rating_cache != null
          ? <ProgressRing value={Number(t.rating_cache)} max={5} label={`Rated ${Number(t.rating_cache).toFixed(1)} out of 5`} tone="brass">{Number(t.rating_cache).toFixed(1)}</ProgressRing>
          : <Tag tone="accent">New</Tag>}
      </div>
      <ul className="flex flex-wrap gap-1.5" aria-label="Skills">
        {t.skills.map((s) => <li key={s}><Tag tone="accent">{s}</Tag></li>)}
      </ul>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted">Experience</dt>
          <dd>{t.years_of_experience === 1 ? '1 year' : `${t.years_of_experience} years`}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Jobs done here</dt>
          <dd>{number(t.finished_jobs)}</dd>
        </div>
      </dl>
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-4">
        {t.next_free_slot
          ? <Tag tone="brass"><CalendarClock className="size-3.5" aria-hidden="true" />Free {when(t.next_free_slot)}</Tag>
          : <span className="text-[13px] text-muted">No free times</span>}
        <Link to={`/customer/technicians/${t.user_id}`} className={`${button.smallAccent} shrink-0 whitespace-nowrap`} aria-label={`View ${name}'s profile`}>View profile</Link>
      </div>
    </li>
  )
}
