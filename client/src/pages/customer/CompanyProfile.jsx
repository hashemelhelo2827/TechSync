import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { BadgeCheck, Building2, CalendarClock, Globe, Users } from 'lucide-react'
import MessageLink from '../../components/domain/MessageLink.jsx'
import BackLink from '../../components/ui/BackLink.jsx'
import Field, { SelectField } from '../../components/ui/Field.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import Hex from '../../components/ui/Hex.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Rating from '../../components/ui/Rating.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { api } from '../../lib/api.js'
import { useAuth } from '../../lib/auth/context.js'
import { dateShort, fullName, initialsOf, money, number } from '../../lib/format.js'
import { when } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'
import { GOVERNORATES } from '../../lib/validation/company.js'

// Public company profile (D-123): view company details, chat directly with the company,
// see its technicians and reviews, and book a service (auto-assigned to the nearest
// available technician in the customer's governorate).

const PRIORITIES = [
  { value: 'low', label: 'Low — flexible timing' },
  { value: 'normal', label: 'Normal' },
  { value: 'urgent', label: 'Urgent' },
]

export default function CompanyProfile() {
  const { id } = useParams()
  const { data, error, loading, reload } = useApi(`/companies/${id}`)
  if (error && !data) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink to="/customer/companies">Companies</BackLink>
        <LoadError error={error} onRetry={error.status === 404 ? undefined : reload} />
      </div>
    )
  }
  if (loading && !data) return <Loading label="Loading company profile…" />

  const { company: c, technicians, reviews, parts = [] } = data
  const employs = ['technician_only', 'both'].includes(c.company_type)
  const sells = ['supplier_only', 'both'].includes(c.company_type)

  return (
    <div className="flex flex-col gap-5">
      <BackLink to="/customer/companies">Companies</BackLink>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start">
        <div className="flex flex-col gap-5">
          <section className={`${frame.caliper} is-deep p-6`} aria-labelledby="company-who">
            <FrameArt kind="caliper" />
            <div className="flex flex-wrap items-start gap-4">
              <Hex initials={initialsOf(c.company_name)} tone="accent" className="size-16 text-[18px]" />
              <div className="min-w-0 flex-1">
                <h2 id="company-who" className="flex items-center gap-2 text-xl font-semibold tracking-tight">
                  {c.company_name}
                  {c.is_verified && <BadgeCheck className="size-5 shrink-0 text-accent" aria-label="Verified" />}
                </h2>
                <p className="text-sm text-muted">
                  {c.business_category ? `${c.business_category} · ` : ''}
                  {c.address_governorate ? `Based in ${c.address_governorate}` : 'Egypt'}
                </p>
                {c.website && (
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                    <Globe className="size-3.5" aria-hidden="true" />
                    <span>{c.website}</span>
                  </p>
                )}
              </div>
              <MessageLink person={{ user_id: c.user_id, first_name: c.company_name, last_name: '', user_type: 'company' }} />
            </div>

            {c.bio && <p className="mt-4 max-w-prose text-[15px]">{c.bio}</p>}

            <dl className="mt-5 grid grid-cols-3 gap-4 border-t border-line pt-5 text-sm">
              <div>
                <dt className="text-xs text-muted">Rating</dt>
                <dd className="mt-1 text-lg font-semibold"><Rating value={c.rating_avg} empty="New" /></dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Technicians</dt>
                <dd className="mt-1 text-lg font-semibold">{number(technicians.length)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Reviews</dt>
                <dd className="mt-1 text-lg font-semibold">{number(c.review_count)}</dd>
              </div>
            </dl>
          </section>

          {employs && (
            <section aria-labelledby="company-techs-title" className={`${frame.clipboard} is-deep`}>
              <FrameArt kind="clipboard" />
              <h2 id="company-techs-title" className="flex items-center gap-2 px-6 pt-5 pb-2 text-[15px] font-semibold">
                <Users className="size-4 text-accent-text" aria-hidden="true" />
                Company technicians <span className="font-normal text-muted">{number(technicians.length)}</span>
              </h2>
              {technicians.length === 0 ? (
                <p className="px-6 pb-6 text-sm text-muted">No active technicians listed yet.</p>
              ) : (
                <ul>
                  {technicians.map((t) => (
                    <li key={t.user_id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-6 py-4 text-sm">
                      <div>
                        <Link to={`/customer/technicians/${t.user_id}`} className="font-medium underline-offset-2 hover:underline">
                          {fullName(t)}
                        </Link>
                        <p className="text-xs text-muted">
                          {t.address_governorate ?? 'Egypt'} · {t.years_of_experience === 1 ? '1 year' : `${t.years_of_experience} years`}
                        </p>
                        {t.skills.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {t.skills.map((s) => <Tag key={s} tone="accent">{s}</Tag>)}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {t.next_free_slot
                          ? <Tag tone="brass"><CalendarClock className="size-3.5" aria-hidden="true" />Free {when(t.next_free_slot)}</Tag>
                          : <span className="text-xs text-muted">No open slots</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {sells && (
            <section aria-labelledby="company-parts-title" className={`${frame.clipboard} is-deep`}>
              <FrameArt kind="clipboard" />
              <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-2">
                <h2 id="company-parts-title" className="text-[15px] font-semibold">Parts for sale <span className="font-normal text-muted">{number(parts.length)}</span></h2>
                <Link to={`/customer/parts?q=${encodeURIComponent(c.company_name)}`} className={button.chip}>Shop in catalog</Link>
              </div>
              {parts.length === 0 ? (
                <p className="px-6 pb-6 text-sm text-muted">No parts listed yet.</p>
              ) : (
                <ul>
                  {parts.slice(0, 6).map((p) => (
                    <li key={p.part_id} className="flex items-center justify-between gap-3 border-t border-line px-6 py-3 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{p.name}</span>
                        <span className="block truncate text-xs text-muted">{[p.brand, p.model_number].filter(Boolean).join(', ') || `${number(p.stock_qty)} in stock`}</span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums">{money(p.unit_price)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section aria-labelledby="company-reviews-title" className={`${frame.clipboard} is-deep`}>
            <FrameArt kind="clipboard" />
            <h2 id="company-reviews-title" className="px-6 pt-5 pb-2 text-[15px] font-semibold">Reviews <span className="font-normal text-muted">{number(reviews.length)}</span></h2>
            {reviews.length === 0 ? <p className="px-6 pb-6 text-sm text-muted">No reviews yet.</p> : (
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

        {employs ? (
          <CompanyBookingPanel company={c} />
        ) : (
          <section className={`${frame.tower} is-deep p-6 lg:sticky lg:top-6`}>
            <FrameArt kind="tower" />
            <h2 className="flex items-center gap-2 text-[15px] font-semibold">
              <Building2 className="size-4 text-accent-text" aria-hidden="true" />
              Parts supplier
            </h2>
            <p className="mt-1 text-sm text-muted">
              {c.company_name} sells spare parts. Browse their items in the Parts catalog or message them directly.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to={`/customer/parts?q=${encodeURIComponent(c.company_name)}`} className={`${button.accent} rounded-full`}>Browse parts catalog</Link>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}

function CompanyBookingPanel({ company: c }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const catalog = useApi('/services')
  const assetsRes = useApi('/me/assets')
  const [form, setForm] = useState({
    service_id: '',
    asset_id: '',
    priority_level: 'normal',
    location_governorate: user.address_governorate ?? '',
    location_street: user.address_street ?? '',
    budget: '',
  })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    const errs = {}
    if (!form.service_id) errs.service_id = 'Choose the service you need.'
    if (!form.location_governorate) errs.location_governorate = 'Choose the governorate.'
    if (!form.location_street.trim()) errs.location_street = 'Enter the street and building.'
    const rawBudget = form.budget.trim()
    if (rawBudget && (!(Number(rawBudget) > 0) || !Number.isFinite(Number(rawBudget)))) {
      errs.budget = 'Enter a budget above zero, or leave it empty.'
    }
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      const { request } = await api('/requests', {
        method: 'POST',
        body: {
          company_id: c.user_id,
          service_id: Number(form.service_id),
          ...(form.asset_id ? { asset_id: Number(form.asset_id) } : {}),
          priority_level: form.priority_level,
          location_governorate: form.location_governorate,
          location_city: user.address_city ?? '',
          location_district: user.address_district ?? '',
          location_street: form.location_street.trim(),
          ...(rawBudget ? { budget: Number(rawBudget) } : {}),
        },
      })
      navigate(`/customer/requests/${request.service_request_id}`, {
        state: { notice: `Request sent to ${c.company_name}. A technician has been assigned.` },
      })
    } catch (err) {
      const fields = err.fields ?? {}
      setErrors(Object.keys(fields).length ? fields : { root: err.message })
    } finally {
      setBusy(false)
    }
  }

  const services = catalog.data?.services ?? []
  const assets = assetsRes.data?.assets ?? []

  return (
    <section aria-labelledby="book-company-title" className={`${frame.tower} is-deep p-6 lg:sticky lg:top-6`}>
      <FrameArt kind="tower" />
      <h2 id="book-company-title" className="text-[15px] font-semibold">Book with {c.company_name}</h2>
      <p className="mt-1 mb-4 text-[13px] text-muted">
        TechSync automatically assigns your request to the nearest available technician at {c.company_name} in your governorate.
      </p>
      <form onSubmit={submit} noValidate>
        <SelectField
          label="Service"
          placeholder="Choose a service"
          options={services.map((s) => ({ value: String(s.service_id), label: s.name }))}
          value={form.service_id}
          onChange={set('service_id')}
          error={errors.service_id}
        />
        {assets.length > 0 && (
          <SelectField
            label="Vehicle or appliance (optional)"
            placeholder="None selected"
            options={assets.map((a) => ({
              value: String(a.asset_id),
              label: a.asset_type === 'vehicle'
                ? `${[a.make ?? a.brand, a.model, a.year].filter(Boolean).join(' ') || 'Vehicle'} · ${a.plate_number}`
                : [a.appliance_type, a.brand, a.model].filter(Boolean).join(' · '),
            }))}
            value={form.asset_id}
            onChange={set('asset_id')}
            error={errors.asset_id}
          />
        )}
        <SelectField
          label="Priority"
          options={PRIORITIES}
          value={form.priority_level}
          onChange={set('priority_level')}
          error={errors.priority_level}
        />
        <SelectField
          label="Governorate"
          placeholder="Choose a governorate"
          options={GOVERNORATES.map((g) => ({ value: g, label: g }))}
          value={form.location_governorate}
          onChange={set('location_governorate')}
          error={errors.location_governorate}
        />
        <Field label="Street and building" value={form.location_street} onChange={set('location_street')} error={errors.location_street} />
        <Field label="Budget in EGP (optional)" inputMode="decimal" value={form.budget} onChange={set('budget')} error={errors.budget} />
        {errors.root && <p role="alert" className="mb-3 text-sm text-danger">{errors.root}</p>}
        <button type="submit" disabled={busy} className={`${button.accent} w-full rounded-full`}>
          {busy ? 'Assigning technician…' : `Request from ${c.company_name}`}
        </button>
      </form>
    </section>
  )
}
