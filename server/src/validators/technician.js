// Request bodies for the technician endpoints (docs/api/CONTRACT.md
// "Technician" and "Parts and orders"; PLAN.md §4 "Technician").
// Messages mirror the fake API's technician/jobs handlers.

import { z } from 'zod';

const optionalText = (max = 400) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.string().trim().max(max, 'That is too long.').nullable().optional(),
  );

/** Case-insensitive de-duplication (the sign-up rule, reused for profile edits). */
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
    .optional();

export const slotSchema = z.object({
  start_time: z.string().trim().min(1, 'Choose when it starts.'),
  end_time: z.string().trim().min(1, 'Choose when it ends.'),
  is_blocked: z.coerce.boolean().optional().default(false),
});

export const updateTechnicianSchema = z.object({
  years_of_experience: z.coerce
    .number()
    .int('Enter whole years, 0 or more.')
    .min(0, 'Enter whole years, 0 or more.')
    .max(70, 'Enter whole years, 0 or more.')
    .optional(),
  is_active: z.coerce.boolean().optional(),
  bio: optionalText(400),
  skills: stringList(),
  qualifications: stringList(),
});

export const bidSchema = z.object({
  bid_type: z.enum(['fixed', 'hourly'], { message: 'Choose a fixed or an hourly price.' }),
  proposed_price: z.coerce.number().positive('Enter a price above zero.'),
  estimated_minutes: z.coerce
    .number()
    .int('Enter how long the job takes, in whole minutes.')
    .positive('Enter how long the job takes, in whole minutes.'),
});

export const respondBookingSchema = z.object({
  proposed_price: z.coerce.number().positive('Enter your price for the job.'),
  estimated_minutes: z.coerce
    .number()
    .int('Enter how long the job takes, in whole minutes.')
    .positive('Enter how long the job takes, in whole minutes.'),
});

export const jobStatusSchema = z.object({
  status: z.enum(['in_progress', 'completed'], {
    message: 'Not a step a technician can take.',
  }),
});

export const placeOrderSchema = z.object({
  company_id: z.coerce.number().int().positive('Choose the company.'),
  items: z
    .array(
      z.object({
        part_id: z.coerce.number().int().positive(),
        qty: z.coerce.number(),
      }),
    )
    .default([]),
  location_governorate: z.string().trim().max(80).optional().default(''),
  location_district: optionalText(80),
  location_city: optionalText(80),
  location_street: z.string().trim().max(160).optional().default(''),
  method: z.string().trim().optional().default(''),
  reference_number: optionalText(120),
  redemption_id: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? undefined : value),
    z.coerce.number().int().positive().optional(),
  ),
});
