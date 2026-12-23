import { z } from 'zod'

// Client-side checks for the company pages; the server checks again. Names follow report §3.12
// (parts row 15, company_parts row 16, users row 1, companies row 5).

const whole = (what) => z.union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => v !== '', `Enter ${what}.`)
  .refine((v) => /^\d+$/.test(v), 'Enter a whole number, zero or more.')
  .transform(Number)
  .refine((v) => Number.isSafeInteger(v) && v <= 1_000_000, 'Enter a smaller whole number.')

const price = z.union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => v !== '', 'Enter a price.')
  .refine((v) => /^\d+(\.\d{1,2})?$/.test(v) && Number(v) > 0, 'Enter a price above zero, like 250 or 249.50.')
  .transform(Number)
  .refine((v) => Number.isFinite(v) && v <= 10_000_000, 'Enter a smaller price.')

const optionalText = z.string().trim().optional()

// Company functionality 4 (price, stock) and Supplier functionality 5 (reorder threshold).
export const stockSchema = z.object({
  unit_price: price,
  stock_qty: whole('how many are in stock'),
  reorder_level: whole('the reorder level'),
  is_listed: z.boolean(),
})

// Company functionality 3: a new part in the catalog, with its first price and stock.
export const newPartSchema = stockSchema.extend({
  name: z.string().trim().min(1, 'Enter the part name.'),
  brand: optionalText,
  model_number: optionalText,
  colour: optionalText,
  weight_grams: z.string().trim().refine((v) => v === '' || (/^\d+$/.test(v) && Number(v) > 0), 'Enter the weight in whole grams.').optional(),
})

const required = (what) => z.string().trim().min(1, `Enter ${what}.`)

// Company functionality 2 and C1: the profile.
export const profileSchema = z.object({
  company_name: required("your company's name"),
  company_type: z.enum(['technician_only', 'supplier_only', 'both'], { error: 'Choose what your company does.' }),
  registration_number: required('the commercial registration number'),
  tax_number: required('the tax number'),
  website: z.string().trim().pipe(z.union([z.literal(''), z.url({ error: 'Enter a full address, like https://example.com.' })])).optional(),
  business_category: optionalText,
  owner_first_name: required("the owner's first name"),
  owner_last_name: required("the owner's last name"),
  first_name: required('your first name'),
  last_name: required('your last name'),
  phone_number: z.string().trim().min(1, 'Enter a phone number.').regex(/^\+?[\d\s-]{8,20}$/, 'Use digits only, like 010 1234 5678.'),
  address_governorate: optionalText,
  address_district: optionalText,
  address_city: optionalText,
  address_street: optionalText,
  bio: z.string().trim().max(600, 'Keep it under 600 characters.').optional(),
})

// The 27 governorates, for the address (report §3.1: the saved address has a governorate).
export const GOVERNORATES = [
  'Alexandria', 'Aswan', 'Asyut', 'Beheira', 'Beni Suef', 'Cairo', 'Dakahlia', 'Damietta', 'Faiyum', 'Gharbia',
  'Giza', 'Ismailia', 'Kafr El Sheikh', 'Luxor', 'Matrouh', 'Minya', 'Monufia', 'New Valley', 'North Sinai',
  'Port Said', 'Qalyubia', 'Qena', 'Red Sea', 'Sharqia', 'Sohag', 'South Sinai', 'Suez',
]
