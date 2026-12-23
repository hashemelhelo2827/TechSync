import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Field, { SelectField } from '../../components/ui/Field.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { useAuth } from '../../lib/auth/context.js'
import { useApi } from '../../lib/useApi.js'
import { GOVERNORATES, profileSchema } from '../../lib/validation/company.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Company functionalities 2 and C1 (report §2.4, §2.7): the company's details, owner, contact person and
// address. GET/PUT /companies/me. Email changes and passwords belong to Settings.

const COMPANY_TYPES = [
  { value: 'technician_only', label: 'Employs technicians' },
  { value: 'supplier_only', label: 'Sells spare parts' },
  { value: 'both', label: 'Employs technicians and sells parts' },
]
const FIELDS = Object.keys(profileSchema.shape)
const pick = (company) => Object.fromEntries(FIELDS.map((k) => [k, company[k] ?? '']))

export default function Profile() {
  const { data, error, loading, reload } = useApi('/companies/me')
  if (error && !data) return <LoadError error={error} onRetry={reload} />
  if (loading && !data) return <Loading label="Loading your profile…" />
  return <ProfileForm company={data.company} />
}

function Section({ title, note, children }) {
  return (
    <section className="grid gap-x-10 gap-y-3 border-b border-line py-7 first:pt-0 last:border-b-0 md:grid-cols-[220px_1fr]">
      <div>
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {note && <p className="mt-1 text-[13px] text-muted">{note}</p>}
      </div>
      <div className="max-w-2xl">{children}</div>
    </section>
  )
}

function ProfileForm({ company }) {
  const { updateUser } = useAuth()
  const [saved, setSaved] = useState('')
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting, isDirty } } = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: pick(company),
  })
  const err = (n) => errors[n]?.message

  const onSubmit = async (values) => {
    setSaved('')
    try {
      const { company: next } = await api('/companies/me', { method: 'PUT', body: values })
      reset(pick(next))
      // The shell shows the company name and gates pages by company_type (lib/roles.js).
      updateUser({
        company_name: next.company_name,
        company_type: next.company_type,
        first_name: next.first_name,
        last_name: next.last_name,
        phone_number: next.phone_number,
        address_governorate: next.address_governorate,
        address_city: next.address_city,
        address_district: next.address_district,
        address_street: next.address_street,
        bio: next.bio,
      })
      setSaved('Your profile is saved.')
    } catch (e) {
      const fields = Object.entries(e.fields ?? {}).filter(([k]) => FIELDS.includes(k))
      if (!fields.length) return setError('root', { message: e.message })
      fields.forEach(([k, message], i) => setError(k, { message }, { shouldFocus: i === 0 }))
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className={`${frame.toolbox} is-deep p-6 sm:p-9`}>
      <FrameArt kind="toolbox" />
      <Section title="Company" note="Shown on your parts, orders and reviews.">
        <Field label="Company name" autoComplete="organization" error={err('company_name')} {...register('company_name')} />
        <SelectField label="What your company does" options={COMPANY_TYPES} error={err('company_type')}
                     hint="This decides which pages you see: inventory and orders, technicians, or both." {...register('company_type')} />
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field label="Commercial registration no." error={err('registration_number')} {...register('registration_number')} />
          <Field label="Tax number" error={err('tax_number')} {...register('tax_number')} />
          <Field label="Website (optional)" type="url" placeholder="https://" error={err('website')} {...register('website')} />
          <Field label="Business category (optional)" placeholder="Car repair and parts" error={err('business_category')} {...register('business_category')} />
        </div>
        <label htmlFor="bio" className="mb-1.5 block text-[13px]">About your company (optional)</label>
        <textarea
          id="bio"
          rows={4}
          aria-invalid={err('bio') ? true : undefined}
          aria-describedby={err('bio') ? 'bio-error' : undefined}
          className={`w-full rounded-md border bg-transparent px-3 py-2 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${err('bio') ? 'border-danger' : 'border-line'}`}
          {...register('bio')}
        />
        {err('bio') && <p id="bio-error" className="mt-1.5 text-xs text-danger">{err('bio')}</p>}
      </Section>

      <Section title="Owner" note="The company's legal owner. They don't need a TechSync account.">
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field label="Owner first name" error={err('owner_first_name')} {...register('owner_first_name')} />
          <Field label="Owner last name" error={err('owner_last_name')} {...register('owner_last_name')} />
        </div>
      </Section>

      <Section title="Contact person" note="You: the person who signs in to this account.">
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field label="First name" autoComplete="given-name" error={err('first_name')} {...register('first_name')} />
          <Field label="Last name" autoComplete="family-name" error={err('last_name')} {...register('last_name')} />
          <Field label="Phone" type="tel" autoComplete="tel" error={err('phone_number')} {...register('phone_number')} />
          <Field label="Email" type="email" value={company.email} readOnly disabled hint="Email cannot be changed here." />
        </div>
      </Section>

      <Section title="Address" note="Where your company is based.">
        <div className="grid gap-x-4 sm:grid-cols-2">
          <SelectField label="Governorate" options={GOVERNORATES.map((g) => ({ value: g, label: g }))} placeholder="Choose a governorate" error={err('address_governorate')} {...register('address_governorate')} />
          <Field label="City" autoComplete="address-level2" error={err('address_city')} {...register('address_city')} />
          <Field label="District" error={err('address_district')} {...register('address_district')} />
          <Field label="Street and building" autoComplete="street-address" error={err('address_street')} {...register('address_street')} />
        </div>
      </Section>

      <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
        {errors.root && <p role="alert" className="mr-auto text-sm text-danger">{errors.root.message}</p>}
        <p role="status" className="mr-auto text-sm text-muted empty:hidden">{saved}</p>
        <button type="button" disabled={!isDirty || isSubmitting} onClick={() => { reset(); setSaved('') }} className={button.secondary}>Discard changes</button>
        <button type="submit" disabled={!isDirty || isSubmitting} className={button.primary}>{isSubmitting ? 'Saving…' : 'Save profile'}</button>
      </div>
    </form>
  )
}
