import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { BadgeCheck, Plus, X } from 'lucide-react'
import Field from '../../components/ui/Field.jsx'
import Hex from '../../components/ui/Hex.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Rating from '../../components/ui/Rating.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { useAuth } from '../../lib/auth/context.js'
import { dateShort, fullName, initialsOf, number } from '../../lib/format.js'
import { useApi } from '../../lib/useApi.js'
import { technicianSchema } from '../../lib/validation/account.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Technician functionalities 1, 2 and 10 (report §2.3): experience, skills, qualifications, the bio customers
// read, whether new work is taken, and the reviews customers left. GET/PUT /me/technician, GET /technicians/:id.

export default function Profile() {
  const { user } = useAuth()
  const mine = useApi('/me/technician')
  const pub = useApi(`/technicians/${user.user_id}`)
  const failed = [mine, pub].find((p) => p.error && !p.data)
  if (failed) return <LoadError error={failed.error} onRetry={() => { mine.reload(); pub.reload() }} />
  if (!mine.data || !pub.data) return <Loading label="Loading your profile…" />

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] xl:items-start">
      <ProfileForm technician={mine.data.technician} onSaved={(technician) => mine.setData({ technician })} />
      <Reviews reviews={pub.data.reviews} rating={mine.data.technician.rating_cache} />
    </div>
  )
}

function ProfileForm({ technician: t, onSaved }) {
  const { user, updateUser } = useAuth()
  const [skills, setSkills] = useState(t.skills)
  const [quals, setQuals] = useState(t.qualifications)
  const [active, setActive] = useState(t.is_active)
  const [notice, setNotice] = useState({ text: '', failed: false })
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(technicianSchema),
    defaultValues: { years_of_experience: String(t.years_of_experience ?? 0), bio: t.bio ?? '' },
  })

  const onSubmit = async (values) => {
    setNotice({ text: '', failed: false })
    try {
      const { technician } = await api('/me/technician', { method: 'PUT', body: { ...values, is_active: active, skills, qualifications: quals } })
      onSaved(technician)
      setSkills(technician.skills)
      setQuals(technician.qualifications)
      updateUser({ bio: technician.bio })
      setNotice({ text: 'Your profile is saved.', failed: false })
    } catch (e) {
      Object.entries(e.fields ?? {}).forEach(([k, message]) => setError(k, { message }))
      setNotice({ text: e.message, failed: true })
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate aria-labelledby="profile-title" className={`${frame.caliper} is-deep`}>
      <FrameArt kind="caliper" />
      <div className="relative flex flex-wrap items-center gap-4 bg-accent-soft/60 px-6 py-6">
        <Hex initials={initialsOf(fullName(user))} tone="accent" className="size-14 text-[16px]" />
        <div className="min-w-0 flex-1">
          <h2 id="profile-title" className="flex items-center gap-1.5 text-lg font-semibold">
            {fullName(user)}
            {t.is_verified && <BadgeCheck className="size-4.5 text-accent" aria-label="Verified" />}
          </h2>
          <p className="text-[13px] text-muted">{t.company_id ? 'Works for a company' : 'Freelance'}.</p>
        </div>
        <label className="flex cursor-pointer items-center gap-3 rounded-full bg-card px-4 py-2 text-sm shadow-tile">
          <span>{active ? 'Taking new work' : 'Not taking work'}</span>
          <input type="checkbox" role="switch" checked={active} onChange={(e) => setActive(e.target.checked)} className="peer sr-only" />
          <span className="relative h-5 w-9 rounded-full bg-line transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4" aria-hidden="true" />
        </label>
      </div>

      <div className="p-6">
        <div className="max-w-40">
          <Field label="Years of experience" inputMode="numeric" error={errors.years_of_experience?.message} {...register('years_of_experience')} />
        </div>
        <ListEditor label="Skills" hint="What you fix, like AC repair or wiring. Customers search by these." values={skills} onChange={setSkills} tone="accent" />
        <ListEditor label="Qualifications" hint="Certificates and training." values={quals} onChange={setQuals} tone="brass" />
        <label className="mb-5 block">
          <span className="mb-1.5 block text-sm font-medium">About you</span>
          <textarea rows={4} className="w-full rounded-md border border-line bg-card px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-accent" aria-invalid={Boolean(errors.bio)} {...register('bio')} />
          <span className={`mt-1 block text-xs ${errors.bio ? 'text-danger' : 'text-muted'}`}>{errors.bio?.message ?? 'Customers read this on your profile.'}</span>
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={isSubmitting} className={`${button.accent} rounded-full`}>{isSubmitting ? 'Saving…' : 'Save profile'}</button>
          <Notice {...notice} />
        </div>
      </div>
    </form>
  )
}

// A list of short free-text values as removable tags, with a field to add one.
function ListEditor({ label, hint, values, onChange, tone }) {
  const [draft, setDraft] = useState('')
  const add = () => {
    const v = draft.trim()
    if (v && !values.some((x) => x.toLowerCase() === v.toLowerCase())) onChange([...values, v])
    setDraft('')
  }
  return (
    <fieldset className="mb-5">
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <p className="mb-2 text-xs text-muted">{hint}</p>
      <ul className="mb-2 flex flex-wrap gap-1.5">
        {values.map((v) => (
          <li key={v}>
            <Tag tone={tone} className="pr-1">
              {v}
              <button type="button" onClick={() => onChange(values.filter((x) => x !== v))} className="grid size-4.5 cursor-pointer place-items-center rounded-full hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-current" aria-label={`Remove ${v}`}>
                <X className="size-3" aria-hidden="true" />
              </button>
            </Tag>
          </li>
        ))}
        {values.length === 0 && <li className="text-xs text-muted">None yet.</li>}
      </ul>
      <div className="flex max-w-sm gap-2">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }}
          aria-label={`Add to ${label.toLowerCase()}`} placeholder={`Add to ${label.toLowerCase()}`}
          className="h-9 min-w-0 flex-1 rounded-md border border-line bg-card px-3 text-sm focus-visible:outline-2 focus-visible:outline-accent" />
        <button type="button" onClick={add} className={button.chip} aria-label={`Add ${label.toLowerCase()}`}><Plus aria-hidden="true" />Add</button>
      </div>
    </fieldset>
  )
}

function Reviews({ reviews, rating }) {
  const counts = [5, 4, 3, 2, 1].map((n) => ({ n, count: reviews.filter((r) => r.rating === n).length }))
  return (
    <section aria-labelledby="reviews-title" className={`${frame.clipboard} is-deep`}>
      <FrameArt kind="clipboard" />
      <TileHeader id="reviews-title" title="What customers say" count={reviews.length} />
      <div className="flex items-center gap-5 px-6 pb-4">
        <p className="text-[40px] leading-none font-semibold tracking-tight">{rating != null ? Number(rating).toFixed(1) : '–'}</p>
        <ul className="flex-1 text-xs" aria-label="Reviews by stars">
          {counts.map(({ n, count }) => (
            <li key={n} className="flex items-center gap-2">
              <span className="w-12 text-muted">{n} {n === 1 ? 'star' : 'stars'}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-brass-soft" aria-hidden="true"><span className="block h-full rounded-full bg-brass" style={{ width: `${reviews.length ? (count / reviews.length) * 100 : 0}%` }} /></span>
              <span className="w-4 text-right tabular-nums">{number(count)}</span>
            </li>
          ))}
        </ul>
      </div>
      {reviews.length === 0 ? <p className="px-6 pb-6 text-sm text-muted">No reviews yet. Customers review you after a completed job.</p> : (
        <ul className="flex flex-col gap-2 px-3 pb-3">
          {reviews.map((r) => (
            <li key={r.review_id} className="rounded-[14px] bg-panel-solid px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{fullName(r.reviewer)}</span>
                <Rating value={r.rating} />
              </div>
              {r.comment && <p className="mt-1 text-[13px]">{r.comment}</p>}
              <p className="mt-1 text-xs text-muted">{dateShort(r.review_date)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
