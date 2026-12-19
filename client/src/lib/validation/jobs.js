import { z } from 'zod'

// Client-side checks for the job loop; the server checks again. Names follow report §3.12
// (service_requests row 18, bids row 20, reviews row 25) and values §3.12.2.

const amount = (what, { optional = false } = {}) => z.union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => optional || v !== '', `Enter ${what}.`)
  .refine((v) => v === '' || (/^\d+(\.\d{1,2})?$/.test(v) && Number(v) > 0), 'Enter an amount above zero, like 750 or 749.50.')
  .transform((v) => (v === '' ? null : Number(v)))

// estimated_minutes: whole minutes above zero (report §7.1 C12).
const minutes = z.union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => v !== '', 'Enter how long the job takes.')
  .refine((v) => /^\d+$/.test(v) && Number(v) > 0, 'Enter whole minutes, like 90.')
  .transform(Number)

const optionalText = z.string().trim().optional()

// Customer functionality 3, and 5 when a slot is chosen.
export const requestSchema = z.object({
  service_id: z.string().min(1, 'Choose the service you need.'),
  priority_level: z.enum(['low', 'normal', 'urgent'], { error: 'Choose how urgent it is.' }),
  budget: amount('a budget', { optional: true }),
  location_governorate: z.string().min(1, 'Choose the governorate.'),
  location_district: optionalText,
  location_city: optionalText,
  location_street: z.string().trim().min(1, 'Enter the street and building.'),
  slot_id: z.string().optional(),
  asset_id: z.string().optional(),
})

// Technician functionality 4: a bid. bids.proposed_price and estimated_minutes, both above zero.
export const bidSchema = z.object({
  bid_type: z.enum(['fixed', 'hourly'], { error: 'Choose a fixed or an hourly price.' }),
  proposed_price: amount('your price'),
  estimated_minutes: minutes,
})

// Technician functionality 5: accepting a direct booking names the price (DECISIONS D-044).
export const bookingAnswerSchema = bidSchema.pick({ proposed_price: true, estimated_minutes: true })

// Customer functionality 8: a review, rating 1 to 5 (report §7.1 C22).
export const reviewSchema = z.object({
  rating: z.string().regex(/^[1-5]$/, 'Choose a rating from 1 to 5.').transform(Number),
  comment: z.string().trim().max(1000, 'Keep it under 1,000 characters.').optional(),
})
