import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { BadgeCheck, Building2, Clock } from 'lucide-react'
import DateStrip from '../../components/domain/DateStrip.jsx'
import MessageLink from '../../components/domain/MessageLink.jsx'
import BackLink from '../../components/ui/BackLink.jsx'
import Hex from '../../components/ui/Hex.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Rating from '../../components/ui/Rating.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { button } from '../../components/ui/button.js'
import { dateShort, fullName, initialsOf, number } from '../../lib/format.js'
import { slotTime } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Customer functionalities 4 and 5 (report §2.2): a technician's profile, qualifications and reviews, and
// their free slots. Picking a slot opens the request form as a direct booking. GET /technicians/:id.

export default function TechnicianProfile() {
  const { id } = useParams()
  const { data, error, loading, reload } = useApi(`/technicians/${id}`)
  if (error && !data) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink to="/customer/technicians">Find a technician</BackLink>
        <LoadError error={error} onRetry={error.status === 404 ? undefined : reload} />
      </div>
    )
  }
  if (loading && !data) return <Loading label="Loading the profile…" />

  const { technician: t, reviews, slots } = data
  const name = fullName(t)

  return (
    <div className="flex flex-col gap-5">
      <BackLink to="/customer/technicians">Find a technician</BackLink>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start">
        <div className="flex flex-col gap-5">
          <section className={`${frame.caliper} is-deep p-6`} aria-labelledby="who">
            <FrameArt kind="caliper" />
            <div className="flex items-start gap-4">
              <Hex initials={initialsOf(name)} tone="accent" className="size-16 text-[18px]" />
              <div className="min-w-0 flex-1">
                <h2 id="who" className="flex items-center gap-2 text-xl font-semibold tracking-tight">
                  {name}
                  {t.is_verified && <BadgeCheck className="size-5 shrink-0 text-accent" aria-label="Verified" />}
                </h2>
                <p className="text-sm text-muted">
                  {t.company ? (
                    <>Works for <Link to={`/customer/companies/${t.company.user_id}`} className="font-medium text-ink underline underline-offset-2 hover:no-underline">{t.company.company_name}</Link></>
                  ) : 'Freelance'}{t.address_governorate ? `, based in ${t.address_governorate}` : ''}
                </p>
                {!t.is_verified && <p className="mt-1 text-[13px] text-muted">TechSync hasn't checked this technician's qualifications yet.</p>}
              </div>
              <MessageLink person={{ ...t, user_type: 'technician' }} />
            </div>
            {t.bio && <p className="mt-4 max-w-prose text-[15px]">{t.bio}</p>}
            <dl className="mt-5 grid grid-cols-3 gap-4 border-t border-line pt-5 text-sm">
              <div>
                <dt className="text-xs text-muted">Rating</dt>
                <dd className="mt-1 text-lg font-semibold"><Rating value={t.rating_cache} empty="New" /></dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Jobs done here</dt>
                <dd className="mt-1 text-lg font-semibold">{number(t.finished_jobs)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Experience</dt>
                <dd className="mt-1 text-lg font-semibold">{t.years_of_experience === 1 ? '1 year' : `${t.years_of_experience} years`}</dd>
              </div>
            </dl>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <h3 className="text-[13px] font-semibold">Skills</h3>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {t.skills.length ? t.skills.map((s) => <li key={s}><Tag tone="accent">{s}</Tag></li>) : <li className="text-sm text-muted">None listed</li>}
                </ul>
              </div>
              <div>
                <h3 className="text-[13px] font-semibold">Qualifications</h3>
                <ul className="mt-2 list-disc pl-4 text-sm">
                  {t.qualifications.length ? t.qualifications.map((q) => <li key={q}>{q}</li>) : <li className="list-none -ml-4 text-muted">None listed</li>}
                </ul>
              </div>
            </div>
          </section>

          <section aria-labelledby="reviews-title" className={`${frame.clipboard} is-deep`}>
            <FrameArt kind="clipboard" />
            <h2 id="reviews-title" className="px-6 pt-5 pb-2 text-[15px] font-semibold">Reviews <span className="font-normal text-muted">{number(reviews.length)}</span></h2>
            {reviews.length === 0 ? <p className="px-6 pb-6 text-sm text-muted">No reviews yet. Customers review a technician after a completed job.</p> : (
              <ul>
                {reviews.map((r) => (
                  <li key={r.review_id} className="border-t border-line px-6 py-4">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <p className="font-medium">{fullName(r.reviewer)}</p>
                      <p className="flex items-center gap-3 text-muted"><Rating value={r.rating} /> <span>{dateShort(r.review_date)}</span></p>
                    </div>
                    {r.comment && <p className="mt-1.5 text-[15px]">{r.comment}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {t.company ? (
          <CompanyRedirectPanel technician={t} />
        ) : t.is_active === false ? (
          <section aria-labelledby="book-title" className={`${frame.tower} is-deep p-6 lg:sticky lg:top-6`}>
            <FrameArt kind="tower" />
            <h2 id="book-title" className="text-[15px] font-semibold">Not taking new work right now</h2>
            <p className="mt-1.5 text-[13px] text-muted">
              {t.first_name} has paused direct bookings for the moment. <Link to="/customer/requests/new" className="font-semibold text-ink underline underline-offset-2">Post a request</Link> or browse other technicians.
            </p>
          </section>
        ) : (
          <BookingPanel technician={t} slots={slots} />
        )}
      </div>
    </div>
  )
}

const dayKey = (iso) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}
const weekdayOf = new Intl.DateTimeFormat('en-GB', { weekday: 'short' })
const longDay = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })

// The next seven days as a strip; the chosen day's free times listed under it as a little timeline, after
// the reference's calendar. Each time opens the request form as a direct booking (Customer functionality 5).
// Company-employed technicians cannot be booked directly (D-123): customers book through their company,
// which auto-assigns the nearest available technician in the customer's governorate.
function CompanyRedirectPanel({ technician: t }) {
  return (
    <section aria-labelledby="book-title" className={`${frame.tower} is-deep p-6 lg:sticky lg:top-6`}>
      <FrameArt kind="tower" />
      <h2 id="book-title" className="flex items-center gap-2 text-[15px] font-semibold">
        <Building2 className="size-4 text-accent-text" aria-hidden="true" />
        Book via {t.company.company_name}
      </h2>
      <p className="mt-1.5 text-[13px] text-muted">
        {t.first_name} works for <strong>{t.company.company_name}</strong>, so requests go through the company.
        TechSync automatically assigns the nearest available technician from {t.company.company_name} in your governorate.
      </p>
      <div className="mt-4 flex flex-col gap-2.5">
        <Link to={`/customer/companies/${t.company.user_id}`} className={`${button.accent} w-full justify-center rounded-full`}>
          Open {t.company.company_name} &amp; book
        </Link>
        <MessageLink person={{ user_id: t.company.user_id, first_name: t.company.company_name, last_name: '', user_type: 'company' }} />
      </div>
    </section>
  )
}

function BookingPanel({ technician: t, slots }) {
  const days = (() => {
    const week = Array.from({ length: 7 }, (_, i) => {
      const d = new Date()
      d.setHours(0, 0, 0, 0)
      d.setDate(d.getDate() + i)
      const key = dayKey(d)
      return { key, when: d, weekday: weekdayOf.format(d), date: d.getDate(), count: slots.filter((s) => dayKey(s.start_time) === key).length }
    })
    if (week.some((d) => d.count > 0) || slots.length === 0) return week
    const seen = new Set()
    const future = []
    for (const s of slots) {
      const d = new Date(s.start_time)
      d.setHours(0, 0, 0, 0)
      const key = dayKey(d)
      if (seen.has(key)) continue
      seen.add(key)
      future.push({ key, when: d, weekday: weekdayOf.format(d), date: d.getDate(), count: slots.filter((x) => dayKey(x.start_time) === key).length })
      if (future.length >= 7) break
    }
    return future
  })()
  const [chosen, setChosen] = useState(() => days.find((d) => d.count)?.key ?? days[0].key)
  const day = days.find((d) => d.key === chosen)
  const list = slots.filter((s) => dayKey(s.start_time) === chosen)

  return (
    <section aria-labelledby="book-title" className={`${frame.tower} is-deep p-6 lg:sticky lg:top-6`}>
      <FrameArt kind="tower" />
      <h2 id="book-title" className="text-[15px] font-semibold">Book {t.first_name} directly</h2>
      <p className="mt-1 mb-4 text-[13px] text-muted">Pick a time. {t.first_name} accepts with a price, then you pay into escrow.</p>
      {slots.length === 0 ? (
        <p className="rounded-[14px] border-2 border-dashed border-line px-4 py-5 text-sm text-muted">
          No free times this week. <Link to="/customer/requests/new" className="font-semibold text-ink underline underline-offset-2">Post a request</Link> instead.
        </p>
      ) : (
        <>
          <DateStrip label="Day" days={days} value={chosen} onChange={setChosen} />
          <h3 className="mt-5 mb-2 text-[13px] font-semibold">{longDay.format(day.when)}</h3>
          <ol className="relative flex flex-col gap-2 border-l-2 border-dashed border-line pl-4">
            {list.map((s) => (
              <li key={s.slot_id} className="relative flex items-center justify-between gap-3 rounded-[14px] bg-panel-solid px-4 py-3">
                <span className="absolute top-1/2 -left-[23px] size-2.5 -translate-y-1/2 rounded-full bg-accent ring-4 ring-card" aria-hidden="true" />
                <span className="flex items-center gap-2 text-sm font-medium tabular-nums">
                  <Clock className="size-4 text-muted" aria-hidden="true" />{slotTime(s)}
                </span>
                <Link
                  to={`/customer/requests/new?technician=${t.user_id}&slot=${s.slot_id}`}
                  aria-label={`Book ${longDay.format(day.when)}, ${slotTime(s)}`}
                  className={button.smallAccent}
                >
                  Book
                </Link>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}
