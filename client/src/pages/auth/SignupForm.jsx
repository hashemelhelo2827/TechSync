import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'react-router'
import { Building2, House, Wrench } from 'lucide-react'
import Field from '../../components/ui/Field.jsx'
import { button, card } from '../../components/ui/button.js'
import { useAuth } from '../../lib/auth/context.js'
import { registerPayload, registerSchema } from '../../lib/validation/auth.js'

// The three account types a visitor can create (report §2); staff accounts are made by an admin.
const ROLE_TILES = [
  { value: 'customer', label: 'Customer', Icon: House, blurb: 'Get your car or home appliances repaired.' },
  { value: 'technician', label: 'Technician', Icon: Wrench, blurb: 'Bid on repair jobs and get paid for your skills.' },
  { value: 'company', label: 'Company', Icon: Building2, blurb: 'Employ technicians, sell spare parts, or both.' },
]
const COMPANY_TYPES = [
  { value: 'technician_only', label: 'Employs technicians' },
  { value: 'supplier_only', label: 'Sells spare parts' },
  { value: 'both', label: 'Both' },
]
const roleName = (v) => ROLE_TILES.find((r) => r.value === v)?.label

const EMPTY = {
  user_type: '', first_name: '', last_name: '', email: '', phone_number: '', password: '', password_confirm: '',
  years_of_experience: '', skills: '', qualifications: '', pending_company_name: '',
  company_name: '', company_type: '', is_owner: true, owner_first_name: '', owner_last_name: '',
  registration_number: '', tax_number: '', website: '', business_category: '',
}

export default function SignupForm() {
  const { register: createAccount } = useAuth()
  const [step, setStep] = useState(1)
  const step1Heading = useRef(null)
  const {
    register, handleSubmit, control, setFocus, setError, clearErrors,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: EMPTY,
    // the schema depends on the chosen account type, and for a company on who owns it
    resolver: (values, ctx, options) =>
      zodResolver(registerSchema(values.user_type || 'customer', { isOwner: values.is_owner }))(values, ctx, options),
  })
  const role = useWatch({ control, name: 'user_type' })
  const isOwner = useWatch({ control, name: 'is_owner' })
  const shownStep = useRef(step)

  // Move focus only when the step actually changes (not on page load, and not on StrictMode's re-run).
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    if (step === 2) setFocus('first_name')
    else step1Heading.current?.focus()
  }, [step, setFocus])

  // POST /auth/register. On success, SignedOutOnly (components/layout/guards.jsx) opens the new account's area.
  // A problem with one field (a taken email, an unknown company) is shown under that field.
  const onSubmit = async (values) => {
    try {
      await createAccount(registerPayload(values))
    } catch (error) {
      const fields = Object.entries(error.fields ?? {}).filter(([name]) => name in EMPTY)
      if (!fields.length) return setError('root', { message: error.message })
      fields.forEach(([name, message], i) => setError(name, { message }, { shouldFocus: i === 0 }))
    }
  }
  const back = () => { clearErrors(); setStep(1) }
  const err = (name) => errors[name]?.message

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className={`w-full max-w-[580px] ${card}`} data-keepout>
      {step === 1 && (
        <section>
          <p className="mb-2 text-[13px] text-muted">Step 1 of 2</p>
          <h2 ref={step1Heading} tabIndex={-1} className="mb-1.5 text-[22px] font-semibold outline-none">Create an account</h2>
          <p className="mb-6 text-sm text-muted">Choose how you'll use TechSync.</p>

          <fieldset className="mb-4 grid gap-3 sm:grid-cols-3">
            <legend className="sr-only">Account type</legend>
            {ROLE_TILES.map(({ value, label, Icon, blurb }) => (
              <div key={value} className="relative">
                <input type="radio" id={`r-${value}`} value={value} className="peer sr-only" {...register('user_type')} />
                <label
                  htmlFor={`r-${value}`}
                  className="flex h-full cursor-pointer flex-col gap-2 rounded-lg border border-line p-4 transition-colors hover:border-muted peer-checked:border-ink peer-checked:bg-select peer-checked:shadow-[inset_0_0_0_1px_var(--ink)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink"
                >
                  <Icon className="size-[26px]" aria-hidden="true" />
                  <strong className="text-[15px]">{label}</strong>
                  <span className="text-[13px] leading-snug text-muted">{blurb}</span>
                </label>
              </div>
            ))}
          </fieldset>
          <p className="mb-5 text-[13px] text-muted">Staff accounts are created by an administrator.</p>

          <button type="button" disabled={!role} onClick={() => setStep(2)} className={`${button.primary} mt-2 w-full`}>Continue</button>
          <p className="mt-5 text-center text-sm text-muted">
            Already have an account? <Link to="/login" className="font-semibold text-ink underline">Sign in</Link>
          </p>
        </section>
      )}

      {step === 2 && (
        <section>
          <p className="mb-2 text-[13px] text-muted">Step 2 of 2</p>
          <h2 className="mb-1.5 text-[22px] font-semibold">Your details</h2>
          <p className="mb-5 flex items-center gap-2 text-[13px] text-muted">
            Signing up as <b className="text-ink">{roleName(role)}</b> ·
            <button type="button" onClick={back} className="cursor-pointer text-ink underline">Change</button>
          </p>

          <div className="grid gap-x-4 sm:grid-cols-2">
            <Field label="First name" autoComplete="given-name" error={err('first_name')} {...register('first_name')} />
            <Field label="Last name" autoComplete="family-name" error={err('last_name')} {...register('last_name')} />
            <Field label="Email" type="email" autoComplete="email" placeholder="name@example.com" error={err('email')} {...register('email')} />
            <Field label="Phone" type="tel" autoComplete="tel" placeholder="010 1234 5678" error={err('phone_number')} {...register('phone_number')} />
            <Field label="Password" type="password" autoComplete="new-password" hint="At least 8 characters." error={err('password')} {...register('password')} />
            <Field label="Confirm password" type="password" autoComplete="new-password" error={err('password_confirm')} {...register('password_confirm')} />
          </div>

          {role === 'technician' && (
            <div className="mt-2 border-t border-line pt-4">
              <p className="mb-3 text-sm font-semibold">Your work</p>
              <Field label="Years of experience" type="number" min="0" inputMode="numeric" className="max-w-40"
                     error={err('years_of_experience')} {...register('years_of_experience')} />
              <Field label="Skills" placeholder="Split AC, refrigerator, car electrics" hint="Separate skills with commas."
                     error={err('skills')} {...register('skills')} />
              <Field label="Qualifications" placeholder="HVAC certificate, technical diploma"
                     hint="Separate qualifications with commas. We verify them before your first job."
                     error={err('qualifications')} {...register('qualifications')} />
              <Field label="Company you work for (optional)" autoComplete="organization" placeholder="Company name"
                     hint="Leave empty if you work freelance. Your company confirms you before you appear under its name."
                     error={err('pending_company_name')} {...register('pending_company_name')} />
            </div>
          )}

          {role === 'company' && (
            <div className="mt-2 border-t border-line pt-4">
              <p className="mb-3 text-sm font-semibold">Your company</p>
              <Field label="Company name" autoComplete="organization" error={err('company_name')} {...register('company_name')} />
              <fieldset className="mb-4" aria-describedby={err('company_type') ? 'company-type-error' : undefined}>
                <legend className="mb-1.5 text-[13px]">What does your company do?</legend>
                <div className={`grid grid-cols-3 overflow-hidden rounded-md border ${err('company_type') ? 'border-danger' : 'border-line'}`}>
                  {COMPANY_TYPES.map(({ value, label }, i) => (
                    <div key={value} className={`relative ${i ? 'border-l border-line' : ''}`}>
                      <input type="radio" id={`ct-${value}`} value={value} className="peer sr-only" {...register('company_type')} />
                      <label htmlFor={`ct-${value}`}
                             className="block h-full cursor-pointer px-2 py-2.5 text-center text-[13px] peer-checked:bg-ink peer-checked:font-semibold peer-checked:text-card peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-3 peer-focus-visible:outline-ink">
                        {label}
                      </label>
                    </div>
                  ))}
                </div>
                {err('company_type') && <p id="company-type-error" className="mt-1.5 text-xs text-danger">{err('company_type')}</p>}
              </fieldset>
              <label className="mb-4 flex cursor-pointer items-center gap-2.5 text-sm">
                <input type="checkbox" className="size-4 accent-ink" {...register('is_owner')} />
                I own this company
              </label>
              <div className="grid gap-x-4 sm:grid-cols-2">
                {!isOwner && (
                  <>
                    <Field label="Owner first name" error={err('owner_first_name')} {...register('owner_first_name')} />
                    <Field label="Owner last name" error={err('owner_last_name')} {...register('owner_last_name')} />
                  </>
                )}
                <Field label="Commercial registration no." error={err('registration_number')} {...register('registration_number')} />
                <Field label="Tax number" error={err('tax_number')} {...register('tax_number')} />
                <Field label="Website (optional)" type="url" placeholder="https://" error={err('website')} {...register('website')} />
                <Field label="Business category (optional)" placeholder="HVAC, auto parts" error={err('business_category')} {...register('business_category')} />
              </div>
            </div>
          )}

          <div className="mt-2 flex justify-between gap-3">
            <button type="button" onClick={back} className={button.secondary}>Back</button>
            <button type="submit" disabled={isSubmitting} className={button.primary}>
              {isSubmitting ? 'Creating account…' : 'Create account'}
            </button>
          </div>
          {errors.root && <p role="alert" className="mt-4 text-center text-sm text-danger">{errors.root.message}</p>}
        </section>
      )}
    </form>
  )
}
