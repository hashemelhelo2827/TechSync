import { z } from 'zod'

// Client-side checks for Settings and the technician profile; the server checks again (D-047).
// Field names: report §3.12 users, customers, technicians, technician_skills, technician_qualifications.
const text = z.string().trim()

export const accountSchema = z.object({
  first_name: text.min(1, 'Enter your first name.'),
  last_name: text.min(1, 'Enter your last name.'),
  phone_number: text.min(1, 'Enter your phone number.').regex(/^\+?[\d\s-]{8,20}$/, 'Use digits only, like 010 1234 5678.'),
  address_governorate: text,
  address_district: text,
  address_city: text,
  address_street: text,
  preferred_language: z.enum(['en', 'ar'], { error: 'Choose English or Arabic.' }),
})

export const passwordSchema = z.object({
  current_password: z.string().min(1, 'Enter your current password.'),
  new_password: z.string().min(8, 'Use at least 8 characters.').max(72, 'Keep it to 72 characters or fewer.'),
  confirm: z.string(),
}).refine((v) => v.confirm === v.new_password, { path: ['confirm'], message: 'The two passwords don’t match.' })

export const technicianSchema = z.object({
  years_of_experience: z.coerce.number({ error: 'Enter whole years.' }).int('Enter whole years.').min(0, "Years can't be negative.").max(70, 'Check the number of years.'),
  bio: text.max(600, 'Keep it under 600 characters.'),
})
