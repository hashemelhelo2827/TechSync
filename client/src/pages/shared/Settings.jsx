import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Building2, KeyRound, UserRound } from 'lucide-react'
import { Link } from 'react-router'
import Field, { SelectField } from '../../components/ui/Field.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { useAuth } from '../../lib/auth/context.js'
import { GOVERNORATES } from '../../lib/validation/company.js'
import { accountSchema, passwordSchema } from '../../lib/validation/account.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Account settings in every area (report §2.2–§2.7): Customer functionalities 1 and 10, Technician 11, Company 8 and
// C5, Admin 1 and 7, Support 1 and 8. Everyone changes their password here (PUT /me/password, sp_change_password).
// Customers, technicians and staff change their own details here too (PUT /me, D-047, D-073); a company's details
// live on its Company profile page (PUT /companies/me), so its settings point there. Email stays as signed up.

const LANGUAGES = [{ value: 'en', label: 'English' }, { value: 'ar', label: 'العربية (Arabic)' }]

const ROLE = { admin: 'Admin', support: 'Support' }
// The settings forms are blue in dark mode (D-074): Frost, navy into cobalt, instead of the toolbox's default Aurora.
const TINT = { light: 'meadow', dark: 'frost' }

export default function Settings() {
  const { user } = useAuth()
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start">
      {user.user_type === 'company' ? <CompanyAccount user={user} /> : <DetailsForm />}
      <PasswordForm />
    </div>
  )
}

function Heading({ Icon, id, title, note }) {
  return (
    <div className="mb-6 flex items-start gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-accent-soft text-accent-text"><Icon className="size-5" aria-hidden="true" /></span>
      <div>
        <h2 id={id} className="text-[15px] font-semibold">{title}</h2>
        <p className="text-[13px] text-muted">{note}</p>
      </div>
    </div>
  )
}

function DetailsForm() {
  const { user, updateUser } = useAuth()
  const customer = user.user_type === 'customer'
  const fields = Object.keys(accountSchema.shape).filter((k) => customer || k !== 'preferred_language')
  const pick = (u) => Object.fromEntries(fields.map((k) => [k, u[k] ?? (k === 'preferred_language' ? 'en' : '')]))
  const [saved, setSaved] = useState({ text: '', failed: false })
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting, isDirty } } = useForm({
    resolver: zodResolver(customer ? accountSchema : accountSchema.omit({ preferred_language: true })),
    defaultValues: pick(user),
  })
  const err = (n) => errors[n]?.message

  const onSubmit = async (values) => {
    setSaved({ text: '', failed: false })
    try {
      const { user: next } = await api('/me', { method: 'PUT', body: values })
      updateUser(next)
      reset(pick(next))
      setSaved({ text: 'Your details are saved.', failed: false })
    } catch (e) {
      const bad = Object.entries(e.fields ?? {}).filter(([k]) => fields.includes(k))
      bad.forEach(([k, message]) => setError(k, { message }))
      setSaved({ text: bad.length ? 'Some details need fixing.' : e.message, failed: true })
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate aria-labelledby="details-title" className={`${frame.toolbox} p-6 sm:p-8`}>
      <FrameArt kind="toolbox" tint={TINT} />
      <Heading Icon={UserRound} id="details-title" title="Your details" note={`Signed in as ${user.email}. Your email can’t be changed here.`} />
      {user.user_type === 'staff' && <StaffFacts user={user} />}
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label="First name" autoComplete="given-name" error={err('first_name')} {...register('first_name')} />
        <Field label="Last name" autoComplete="family-name" error={err('last_name')} {...register('last_name')} />
        <Field label="Phone number" type="tel" autoComplete="tel" error={err('phone_number')} {...register('phone_number')} />
        {customer && <SelectField label="Language" options={LANGUAGES} error={err('preferred_language')} {...register('preferred_language')} />}
      </div>
      <p className="mt-2 mb-3 text-[13px] font-semibold">Address</p>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <SelectField label="Governorate" placeholder="Choose a governorate" options={GOVERNORATES.map((g) => ({ value: g, label: g }))} error={err('address_governorate')} {...register('address_governorate')} />
        <Field label="District" error={err('address_district')} {...register('address_district')} />
        <Field label="City" error={err('address_city')} {...register('address_city')} />
        <Field label="Street and building" autoComplete="street-address" error={err('address_street')} {...register('address_street')} />
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={isSubmitting || !isDirty} className={`${button.accent} rounded-full`}>{isSubmitting ? 'Saving…' : 'Save details'}</button>
        <Notice {...saved} />
      </div>
    </form>
  )
}

// What a staff account is allowed to do (`staff` row, report §3.12 row 2). Read-only: it is set when the account is made.
function StaffFacts({ user }) {
  return (
    <div className="mb-6 rounded-[14px] bg-select px-4 py-3">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        <div><dt className="text-xs text-muted">Role</dt><dd className="mt-0.5 font-medium">{ROLE[user.role] ?? user.role}</dd></div>
        <div><dt className="text-xs text-muted">Access level</dt><dd className="mt-0.5 font-medium">{user.privilege ? user.privilege.charAt(0).toUpperCase() + user.privilege.slice(1) : 'Standard'}</dd></div>
        <div><dt className="text-xs text-muted">Department or shift</dt><dd className="mt-0.5 font-medium">{user.department_shift || 'Not set'}</dd></div>
      </dl>
      <p className="mt-2 text-xs text-muted">These are set when a staff account is made. You can’t change them here.</p>
    </div>
  )
}

// A company's account: who signs in and how to reach them. Everything but the email is edited on the Company profile.
function CompanyAccount({ user }) {
  const rows = [
    ['Company', user.company_name],
    ['Signs in with', user.email],
    ['Account holder', `${user.first_name} ${user.last_name}`],
    ['Phone number', user.phone_number],
  ]
  return (
    <section aria-labelledby="details-title" className={`${frame.toolbox} p-6 sm:p-8`}>
      <FrameArt kind="toolbox" tint={TINT} />
      <Heading Icon={Building2} id="details-title" title="Your account" note="The email you sign in with can’t be changed here." />
      <dl className="grid grid-cols-1 gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="min-w-0"><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 truncate font-medium">{value || '—'}</dd></div>
        ))}
      </dl>
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-5">
        <Link to="/company/profile" className={`${button.accent} rounded-full`}>Edit company profile</Link>
        <p className="text-[13px] text-muted">Names, phone, address and the company’s registration details are all edited there.</p>
      </div>
    </section>
  )
}

function PasswordForm() {
  const [done, setDone] = useState({ text: '', failed: false })
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(passwordSchema),
    defaultValues: { current_password: '', new_password: '', confirm: '' },
  })
  const err = (n) => errors[n]?.message

  const onSubmit = async ({ current_password, new_password }) => {
    setDone({ text: '', failed: false })
    try {
      await api('/me/password', { method: 'PUT', body: { current_password, new_password } })
      reset()
      setDone({ text: 'Password changed. Use it next time you sign in.', failed: false })
    } catch (e) {
      Object.entries(e.fields ?? {}).forEach(([k, message]) => setError(k, { message }))
      setDone({ text: e.message, failed: true })
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate aria-labelledby="password-title" className={`${frame.toolbox} p-6 sm:p-8`}>
      <FrameArt kind="toolbox" tint={TINT} />
      <Heading Icon={KeyRound} id="password-title" title="Password" note="At least 8 characters." />
      <Field label="Current password" type="password" autoComplete="current-password" error={err('current_password')} {...register('current_password')} />
      <Field label="New password" type="password" autoComplete="new-password" error={err('new_password')} {...register('new_password')} />
      <Field label="Type it again" type="password" autoComplete="new-password" error={err('confirm')} {...register('confirm')} />
      <button type="submit" disabled={isSubmitting} className={`${button.secondary} w-full rounded-full`}>{isSubmitting ? 'Changing…' : 'Change password'}</button>
      <Notice {...done} className="mt-3" />
    </form>
  )
}
