import { z } from 'zod'

// Client-side checks only: the server validates again. Field names follow report §3.12
// (users, technicians, companies); company_type values follow §3.12.2.
const required = (what) => z.string().trim().min(1, `Enter ${what}.`)
const email = z.string().trim().min(1, 'Enter your email.').pipe(z.email('Enter an email like name@example.com.'))

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password.'),
})

export const ROLES = ['customer', 'technician', 'company']
export const COMPANY_TYPES = ['technician_only', 'supplier_only', 'both']

const base = {
  first_name: required('your first name'),
  last_name: required('your last name'),
  email,
  phone_number: z.string().trim().min(1, 'Enter your phone number.')
    .regex(/^\+?[\d\s-]{8,20}$/, 'Use digits only, like 010 1234 5678.'),
  password: z.string().min(8, 'Use at least 8 characters.').max(72, 'Keep it to 72 characters or fewer.'),
  password_confirm: z.string(),
}

const optionalText = z.string().trim().optional()

const byRole = {
  customer: {},
  technician: {
    years_of_experience: z.union([z.literal(''), z.coerce.number().int('Use whole years.').min(0, "Years can't be negative.").max(70, 'Check the number of years.')]).optional(),
    skills: optionalText,
    qualifications: optionalText,
    // a request the company accepts (DECISIONS D-031); empty = freelance
    pending_company_name: optionalText,
  },
  company: {
    company_name: required("your company's name"),
    company_type: z.enum(COMPANY_TYPES, { error: 'Choose what your company does.' }),
    // DECISIONS D-034: the person signing up is the owner unless they untick "I own this company".
    is_owner: z.boolean(),
    registration_number: required('the commercial registration number'),
    tax_number: required('the tax number'),
    website: z.union([z.literal(''), z.url({ error: 'Enter a full address, like https://example.com.' })]).optional(),
    business_category: optionalText,
  },
}

const ownerNames = (isOwner) => isOwner
  ? { owner_first_name: optionalText, owner_last_name: optionalText }
  : { owner_first_name: required("the owner's first name"), owner_last_name: required("the owner's last name") }

export function registerSchema(role, { isOwner = true } = {}) {
  const extra = role === 'company' ? { ...byRole.company, ...ownerNames(isOwner) } : byRole[role]
  return z.object({ user_type: z.enum(ROLES), ...base, ...extra })
    .refine((v) => v.password === v.password_confirm, { path: ['password_confirm'], message: "Passwords don't match." })
}

// The POST /auth/register body (docs/api/CONTRACT.md): form-only fields dropped, lists split into rows,
// empty optional text sent as null.
export function registerPayload(values) {
  const v = Object.fromEntries(Object.entries(values).map(([k, x]) => [k, typeof x === 'string' ? x.trim() : x]))
  const orNull = (x) => (x === '' || x === undefined ? null : x)
  const body = {
    user_type: v.user_type, first_name: v.first_name, last_name: v.last_name,
    email: v.email, phone_number: v.phone_number, password: values.password,
  }
  if (v.user_type === 'technician') {
    Object.assign(body, {
      years_of_experience: v.years_of_experience === '' ? 0 : Number(v.years_of_experience),
      skills: splitList(v.skills), qualifications: splitList(v.qualifications),
      pending_company_name: orNull(v.pending_company_name),
    })
  }
  if (v.user_type === 'company') {
    Object.assign(body, {
      company_name: v.company_name, company_type: v.company_type,
      owner_first_name: v.is_owner ? v.first_name : v.owner_first_name,
      owner_last_name: v.is_owner ? v.last_name : v.owner_last_name,
      registration_number: v.registration_number, tax_number: v.tax_number,
      website: orNull(v.website), business_category: orNull(v.business_category),
    })
  }
  return body
}

// "Split AC, refrigerator" -> ["Split AC", "refrigerator"]  (technician_skills / technician_qualifications rows)
export const splitList = (text = '') => [...new Set(text.split(',').map((s) => s.trim()).filter(Boolean))]
