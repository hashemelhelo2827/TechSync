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
  password: z.string().min(8, 'Use at least 8 characters.'),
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
    owner_first_name: required("the owner's first name"),
    owner_last_name: required("the owner's last name"),
    registration_number: required('the commercial registration number'),
    tax_number: required('the tax number'),
    website: z.union([z.literal(''), z.url({ error: 'Enter a full address, like https://example.com.' })]).optional(),
    business_category: optionalText,
  },
}

export function registerSchema(role) {
  return z.object({ user_type: z.enum(ROLES), ...base, ...byRole[role] })
    .refine((v) => v.password === v.password_confirm, { path: ['password_confirm'], message: "Passwords don't match." })
}

// "Split AC, refrigerator" -> ["Split AC", "refrigerator"]  (technician_skills / technician_qualifications rows)
export const splitList = (text = '') => [...new Set(text.split(',').map((s) => s.trim()).filter(Boolean))]
