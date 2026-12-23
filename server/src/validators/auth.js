// Request bodies for the account endpoints (docs/api/CONTRACT.md "Auth" and
// "Account"). Field names are report §3.12 column names, and the client applies
// the same rules before it sends (D-032), so a 422 here means something slipped
// past a form rather than that the form is wrong.

import { z } from 'zod';

const name = z.string().trim().min(1, 'Enter a name.').max(80, 'That is too long.');

const email = z
  .string()
  .trim()
  .min(1, 'Enter your email.')
  .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'Enter a valid email address.')
  .transform((value) => value.toLowerCase());

const phoneNumber = z
  .string()
  .trim()
  .regex(/^\+?[\d\s-]{8,20}$/, 'Use 8 to 20 digits, like 010 1234 5678.')
  .refine((v) => {
    const digits = v.replace(/\D/g, '');
    return digits.length >= 8 && digits.length <= 20;
  }, 'Use 8 to 20 digits, like 010 1234 5678.');

const password = z.string().min(8, 'Use at least 8 characters.').max(72, 'That is too long.');

/** Optional text: an empty string means "not given", which is stored as null. */
const optionalText = (max = 400) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.string().trim().max(max, 'That is too long.').nullable().optional(),
  );

const website = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z
    .string()
    .trim()
    .max(200, 'That is too long.')
    .regex(/^https?:\/\/[^\s.]+\.[^\s]+$/i, 'Enter a full web address, starting with http.')
    .nullable()
    .optional(),
);

/** Case-insensitive de-duplication, so `Electrical` and `electrical` are one skill. */
const stringList = (limit = 30) =>
  z
    .array(z.string().trim().min(1, 'Enter a value.').max(80, 'That is too long.'))
    .max(limit, `Use at most ${limit} values.`)
    .transform((values) => {
      const seen = new Set();
      return values.filter((value) => {
        const key = value.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    })
    .optional()
    .default([]);

const address = {
  address_governorate: optionalText(80),
  address_district: optionalText(80),
  address_city: optionalText(80),
  address_street: optionalText(160),
};

const baseAccount = z.object({
  first_name: name,
  last_name: name,
  email,
  phone_number: phoneNumber,
  password,
  ...address,
  bio: optionalText(400),
});

const customerSignup = baseAccount.extend({
  user_type: z.literal('customer'),
  preferred_language: z.enum(['en', 'ar']).optional(),
});

const technicianSignup = baseAccount.extend({
  user_type: z.literal('technician'),
  years_of_experience: z.coerce
    .number()
    .int('Use whole years.')
    .min(0, 'Years of experience cannot be negative.')
    .max(70, 'That is not a believable number of years.')
    .optional()
    .default(0),
  skills: stringList(),
  qualifications: stringList(),
  // D-031: this is a request to join, not a link. The company decides.
  pending_company_name: optionalText(120),
});

const companySignup = baseAccount.extend({
  user_type: z.literal('company'),
  company_name: z.string().trim().min(1, 'Enter the company name.').max(120, 'That is too long.'),
  company_type: z.enum(['technician_only', 'supplier_only', 'both'], {
    message: 'Choose what the company does.',
  }),
  registration_number: z.string().trim().min(1, 'Enter the registration number.').max(60),
  tax_number: z.string().trim().min(1, 'Enter the tax number.').max(60),
  owner_first_name: z.string().trim().min(1, "Enter the owner's first name.").max(80),
  owner_last_name: z.string().trim().min(1, "Enter the owner's last name.").max(80),
  website,
  business_category: optionalText(80),
});

export const registerSchema = z.discriminatedUnion('user_type', [
  customerSignup,
  technicianSignup,
  companySignup,
]);

export const loginSchema = z.object({
  email,
  // No length rule: a short wrong password is a failed sign-in (401), not a form
  // error (422), because saying which rule it broke narrows the guess.
  password: z.string().min(1, 'Enter your password.'),
});

export const updateMeSchema = z.object({
  first_name: name.optional(),
  last_name: name.optional(),
  phone_number: phoneNumber.optional(),
  preferred_language: z.enum(['en', 'ar']).optional(),
  ...Object.fromEntries(Object.entries(address).map(([key, schema]) => [key, schema])),
  bio: optionalText(400),
});

export const passwordSchema = z.object({
  current_password: z.string().min(1, 'Enter your current password.'),
  new_password: password,
});
