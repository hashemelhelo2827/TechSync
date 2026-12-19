// Request bodies for the job loop (docs/api/CONTRACT.md "Job loop").
// Messages mirror the fake API's, so the client shows the same sentences
// whichever side answers (BACKEND_HANDOFF.md §2: the fake handler is the
// working reference for status codes and messages).

import { z } from 'zod';

const optionalText = (max = 400) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.string().trim().max(max, 'That is too long.').nullable().optional(),
  );

/** An id that may simply be absent (blank means absent, as in the fake API). */
const optionalId = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? undefined : value),
  z.coerce.number().int('Use a whole number.').positive('Use a whole number.').optional(),
);

export const createRequestSchema = z.object({
  service_id: z.coerce
    .number()
    .int('Choose the service you need.')
    .positive('Choose the service you need.'),
  priority_level: z.enum(['low', 'normal', 'urgent'], {
    message: 'Choose how urgent it is.',
  }),
  budget: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? null : value),
    z.coerce
      .number()
      .positive('Enter a budget above zero, or leave it empty.')
      .nullable()
      .optional(),
  ),
  location_governorate: z.string().trim().min(1, 'Choose the governorate.').max(80),
  location_street: z.string().trim().min(1, 'Enter the street and building.').max(160),
  location_district: optionalText(80),
  location_city: optionalText(80),
  slot_id: optionalId,
  company_id: optionalId,
  asset_id: optionalId,
});

export const cancelRequestSchema = z.object({
  status: z.literal('cancelled', { message: 'Only "cancelled" is allowed.' }),
});

export const payRequestSchema = z.object({
  // Cash cannot be held in escrow, so it is not offered here (D-044).
  method: z.enum(['card', 'wallet'], { message: 'Choose card or wallet.' }),
  reference_number: optionalText(120),
  redemption_id: optionalId,
});

export const reviewSchema = z.object({
  rating: z.coerce
    .number()
    .int('Choose a rating from 1 to 5.')
    .min(1, 'Choose a rating from 1 to 5.')
    .max(5, 'Choose a rating from 1 to 5.'),
  comment: optionalText(1000),
  customer_id: optionalId,
  technician_id: optionalId,
  company_id: optionalId,
  part_id: optionalId,
  service_id: optionalId,
  service_request_id: optionalId,
  order_id: optionalId,
});
