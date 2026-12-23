import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate, useSearchParams } from 'react-router'
import BackLink from '../../components/ui/BackLink.jsx'
import Field, { SelectField } from '../../components/ui/Field.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { useAuth } from '../../lib/auth/context.js'
import { fullName, money } from '../../lib/format.js'
import { PRIORITIES, slotLabel } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'
import { GOVERNORATES } from '../../lib/validation/company.js'
import { requestSchema } from '../../lib/validation/jobs.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Customer functionality 3 (report §2.2): post a request for technicians to bid on, with its service,
// budget, priority and location. Opened from a technician's free slot it is a direct booking instead
// (functionality 5). POST /requests; the catalog comes from GET /services (DECISIONS D-044).

export default function NewRequest() {
  const [params] = useSearchParams()
  const technicianId = params.get('technician')
  const catalog = useApi('/services')
  const profile = useApi(technicianId ? `/technicians/${technicianId}` : null)
  const assets = useApi('/me/assets')

  const failed = catalog.error ?? profile.error
  if (failed) return <LoadError error={failed} onRetry={() => { catalog.reload(); profile.reload() }} />
  if (catalog.loading || profile.loading) return <Loading label="Loading the form…" />
  if (profile.data?.technician?.company) {
    const t = profile.data.technician
    return (
      <div className="flex flex-col gap-5">
        <BackLink to={`/customer/technicians/${t.user_id}`}>{fullName(t)}</BackLink>
        <section className={`${frame.toolbox} max-w-2xl p-6 sm:p-8`}>
          <FrameArt kind="toolbox" />
          <h2 className="text-xl font-semibold tracking-tight">Book through {t.company.company_name}</h2>
          <p className="mt-2 text-sm text-muted">
            {t.first_name} works for <strong>{t.company.company_name}</strong>, so bookings go through the company instead of directly to the technician.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to={`/customer/companies/${t.company.user_id}`} className={button.accent}>Open {t.company.company_name} &amp; book</Link>
            <Link to="/customer/requests/new" className={button.secondary}>Post an open request</Link>
          </div>
        </section>
      </div>
    )
  }
  return <RequestForm catalog={catalog.data} booking={profile.data} slotId={params.get('slot') ?? ''} assets={assets.data?.assets ?? []} />
}

function RequestForm({ catalog, booking, slotId, assets }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const slots = booking?.slots ?? []
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(requestSchema),
    defaultValues: {
      service_id: '', priority_level: 'normal', budget: '',
      location_governorate: user.address_governorate ?? '', location_district: user.address_district ?? '',
      location_city: user.address_city ?? '', location_street: user.address_street ?? '',
      slot_id: slots.some((s) => String(s.slot_id) === slotId) ? slotId : String(slots[0]?.slot_id ?? ''),
      asset_id: '',
    },
  })
  const err = (n) => errors[n]?.message
  const direct = Boolean(booking)

  const categoryName = Object.fromEntries(catalog.categories.map((c) => [c.category_id, c.name]))
  const services = catalog.services
    .map((s) => ({ value: String(s.service_id), label: `${s.name} (${categoryName[s.category_id]}), from ${money(s.base_price)}` }))
    .sort((a, b) => a.label.localeCompare(b.label))

  const onSubmit = async (values) => {
    const body = {
      ...values,
      service_id: Number(values.service_id),
      slot_id: direct ? Number(values.slot_id) : null,
      ...(values.asset_id ? { asset_id: Number(values.asset_id) } : {}),
    }
    try {
      const { request } = await api('/requests', { method: 'POST', body })
      navigate(`/customer/requests/${request.service_request_id}`, {
        state: { notice: direct ? `Booked. ${booking.technician.first_name} will accept with a price, or decline.` : 'Posted. Technicians can bid on it now.' },
      })
    } catch (e) {
      const fields = Object.entries(e.fields ?? {})
      if (fields.length) fields.forEach(([k, message]) => setError(k, { message }))
      else setError('root', { message: e.message })
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <BackLink to={direct ? `/customer/technicians/${booking.technician.user_id}` : '/customer/requests'}>
        {direct ? fullName(booking.technician) : 'My requests'}
      </BackLink>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className={`${frame.toolbox} max-w-3xl p-6 sm:p-8`}>
        <FrameArt kind="toolbox" />
        <h2 className="text-xl font-semibold tracking-tight">{direct ? `Book ${fullName(booking.technician)}` : 'Post a request'}</h2>
        <p className="mt-1 mb-6 text-sm text-muted">
          {direct
            ? `${booking.technician.first_name} sees your booking, then accepts it with a price or declines it.`
            : 'Technicians who do this work send you bids. You choose one, then pay into escrow.'}
        </p>

        {direct && (
          slots.length ? (
            <SelectField label="Time" options={slots.map((s) => ({ value: String(s.slot_id), label: slotLabel(s) }))} error={err('slot_id')} {...register('slot_id')} />
          ) : (
            <p role="alert" className="mb-4 text-sm text-danger">{booking.technician.first_name} has no free times left. Post a request instead.</p>
          )
        )}
        <SelectField label="Service" placeholder="Choose a service" options={services} error={err('service_id')} {...register('service_id')} />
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
            error={err('asset_id')}
            {...register('asset_id')}
          />
        )}
        <div className="grid gap-x-4 sm:grid-cols-2">
          <SelectField label="How urgent" options={PRIORITIES} error={err('priority_level')} {...register('priority_level')} />
          <Field label="Budget in EGP (optional)" inputMode="decimal" hint={direct ? undefined : 'Helps technicians price their bids.'} error={err('budget')} {...register('budget')} />
        </div>

        <fieldset className="mt-2">
          <legend className="mb-3 text-[15px] font-semibold">Where the job is</legend>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <SelectField label="Governorate" placeholder="Choose a governorate" options={GOVERNORATES.map((g) => ({ value: g, label: g }))} error={err('location_governorate')} {...register('location_governorate')} />
            <Field label="City (optional)" error={err('location_city')} {...register('location_city')} />
            <Field label="District (optional)" error={err('location_district')} {...register('location_district')} />
            <Field label="Street and building" autoComplete="street-address" hint="Only the technician on the job sees this." error={err('location_street')} {...register('location_street')} />
          </div>
        </fieldset>

        {errors.root && <p role="alert" className="mb-4 text-sm text-danger">{errors.root.message}</p>}
        <div className="mt-2 flex flex-wrap gap-3">
          <button type="submit" disabled={isSubmitting || (direct && !slots.length)} className={button.primary}>
            {isSubmitting ? 'Sending…' : direct ? 'Book this time' : 'Post request'}
          </button>
        </div>
      </form>
    </div>
  )
}
