import { z } from 'zod'

// Client-side checks for "Add an admin" (Admin functionality 2); the server checks again.
// Field names: report §3.12 users and staff.
const text = z.string().trim()

export const adminSchema = z.object({
  first_name: text.min(1, 'Enter their first name.'),
  last_name: text.min(1, 'Enter their last name.'),
  email: text.min(1, 'Enter their email.').pipe(z.email('Enter an email like name@example.com.')),
  phone_number: text.min(1, 'Enter their phone number.').regex(/^\+?[\d\s-]{8,20}$/, 'Use digits only, like 010 1234 5678.'),
  role: z.enum(['admin', 'support']).default('admin'),
  department_shift: text,
  password: z.string().min(8, 'Use at least 8 characters.'),
  confirm: z.string(),
}).refine((v) => v.confirm === v.password, { path: ['confirm'], message: 'The two passwords don’t match.' })

// The points rule builder (D-070, D-075); field names: report §3.12 rows 28, 33 and 35. Numbers arrive from the
// inputs as strings, so each is coerced; the server checks again (mocks/handlers/staffPoints.js).
const wholeIn = (min, max, message) => z.coerce.number({ message }).int(message).min(min, message).max(max, message)

// A reward (report §3.12 row 35, D-075): what it costs in points and what it takes off at checkout.
export const rewardSchema = z.object({
  name: text.min(1, 'Give the reward a name.').max(60, 'Keep the name to 60 characters.'),
  point_cost: wholeIn(1, 10_000, 'Enter whole points from 1 to 10,000.'),
  discount_egp: z.coerce.number({ message: 'Enter an amount in pounds above 0.' }).gt(0, 'Enter an amount in pounds above 0.').max(100_000, 'Keep it to EGP 100,000 or less.')
    .refine((v) => Math.round(v * 100) === v * 100, 'Use at most two decimals.'),
  applies_to: z.enum(['services', 'orders', 'payouts'], { message: 'Pick where it can be used.' }),
  stock: wholeIn(0, 100_000, 'Enter a whole number from 0.'),
})

export const badgeSchema = z.object({
  name: text.min(1, 'Give the badge a name.').max(60, 'Keep the name to 60 characters.'),
  category: z.enum(['customer', 'technician', 'company'], { message: 'Pick who can earn it.' }),
  tier_label: z.enum(['Bronze', 'Silver', 'Gold', 'Royal'], { message: 'Pick a rung.' }),
  metric: text.min(1, 'Pick what is counted.'),
  threshold: wholeIn(1, 100_000, 'Enter a whole number from 1 to 100,000.'),
  points_value: wholeIn(0, 10_000, 'Enter whole points from 0 to 10,000.'),
  criteria: text.min(1, 'Say what earns the badge.'),
  icon_url: text.min(1, 'Pick an icon.'),
})

export const challengeSchema = z.object({
  title: text.min(1, 'Give the challenge a title.').max(60, 'Keep the title to 60 characters.'),
  metric: text.min(1, 'Pick what is counted.'),
  target_value: wholeIn(1, 10_000, 'Enter a whole number from 1 to 10,000.'),
  reward_points: wholeIn(1, 10_000, 'Enter whole points from 1 to 10,000.'),
  starts_at: text.min(1, 'Pick the first day.'),
  ends_at: text.min(1, 'Pick the last day.'),
}).refine((v) => !v.starts_at || !v.ends_at || v.ends_at >= v.starts_at, { path: ['ends_at'], message: 'The last day can’t come before the first.' })
