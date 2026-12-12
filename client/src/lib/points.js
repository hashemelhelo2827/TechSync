import { number } from './format.js'

// Royal Points wording shared by the points pages (PLAN.md §5, DECISIONS D-068).

// tiers.privileges (report §3.12 row 32) in plain words. A key not listed here is shown as it is stored.
const PRIVILEGE = {
  parts_discount_percent: (v) => `${v}% off every parts order`,
  priority_support: () => 'Priority support: your tickets are answered first',
  featured_profile: () => 'Featured at the top of search results',
}

export function perks(privileges = {}) {
  return Object.entries(privileges)
    .filter(([, v]) => v)
    .map(([k, v]) => (PRIVILEGE[k] ? PRIVILEGE[k](v) : `${k.replaceAll('_', ' ')}: ${v}`))
}

// The perks a tier adds over the one below it.
export function newPerks(tier, below) {
  const have = new Set(perks(below?.privileges))
  return perks(tier?.privileges).filter((p) => !have.has(p))
}

// How a badge's progress reads ("3 of 10 jobs"). badges.metric values are D-068's sample set (Q-010).
const UNIT = {
  first_completion: ['service or order', 'services or orders'],
  jobs_completed: ['job', 'jobs'],
  reviews_written: ['review', 'reviews'],
  assets_serviced: ['asset', 'assets'],
  jobs_paid: ['paid job', 'paid jobs'],
  lifetime_points: ['point', 'points'],
  service_categories: ['category', 'categories'],
  five_star_streak: ['five-star review', 'five-star reviews'],
  active_listings: ['listed part', 'listed parts'],
  orders_fulfilled: ['order', 'orders'],
}

export function progressLabel(badge) {
  const { metric, progress, threshold } = badge
  if (progress === null) return 'TechSync checks this one for you'
  if (metric === 'verified') return progress ? 'Verified' : 'Not verified yet'
  if (metric === 'on_time_percent') return `${progress}% on time, ${threshold}% needed`
  const [one, many] = UNIT[metric] ?? ['', '']
  return `${number(Math.min(progress, threshold))} of ${number(threshold)} ${threshold === 1 ? one : many}`.trim()
}

// A challenge's goal and progress in words (challenges.metric, D-069's sample set, Q-010).
const GOAL = {
  jobs_completed: ['Complete', 'job', 'jobs'],
  reviews_written: ['Write', 'review', 'reviews'],
  orders_delivered: ['Get', 'parts order delivered', 'parts orders delivered'],
  orders_fulfilled: ['Deliver', 'parts order', 'parts orders'],
}
const goalWords = (metric) => GOAL[metric] ?? ['Reach', metric.replaceAll('_', ' '), metric.replaceAll('_', ' ')]

export function challengeGoal(c) {
  const [verb, one, many] = goalWords(c.metric)
  return `${verb} ${number(c.target_value)} ${c.target_value === 1 ? one : many}`
}

export function challengeProgress(c, progress) {
  const [, one, many] = goalWords(c.metric)
  return `${number(progress)} of ${number(c.target_value)} ${c.target_value === 1 ? one : many}`
}

// The rule builder's words (staff, D-070). point_rules.action values are PLAN.md §5's list.
export const RULE_LABEL = {
  job_completed: 'Job completed',
  order_delivered: 'Parts order delivered',
  line_fulfilled: 'Order line fulfilled',
  review_5star_received: 'Five-star review received',
  review_written: 'Review written',
  request_on_time: 'Job finished on the booked day',
  referral_first_job: 'Referred account’s first job',
  dispute_lost: 'Dispute lost',
  late_completion: 'Job finished late',
  cancellation_after_accept: 'Cancelled after accepting',
}
export const ruleLabel = (action) => RULE_LABEL[action] ?? action.replaceAll('_', ' ')

// What a badge or challenge metric counts, for the editors' pickers.
export const METRIC_LABEL = {
  first_completion: 'First service or order completed',
  jobs_completed: 'Jobs completed',
  reviews_written: 'Reviews written',
  assets_serviced: 'Assets serviced',
  jobs_paid: 'Jobs paid on time',
  lifetime_points: 'Lifetime points',
  verified: 'Account verified',
  on_time_percent: 'Jobs finished on time, %',
  service_categories: 'Service categories worked in',
  five_star_streak: 'Five-star reviews in a row',
  active_listings: 'Parts listed',
  orders_fulfilled: 'Parts orders delivered to buyers',
  orders_delivered: 'Parts orders received',
}
export const metricLabel = (metric) => METRIC_LABEL[metric] ?? metric.replaceAll('_', ' ')

export const ACCOUNT_LABEL = { customer: 'Customers', technician: 'Technicians', company: 'Companies' }

// "customers, technicians and companies"
const list = new Intl.ListFormat('en-GB', { type: 'conjunction' })
export const audience = (roles) => list.format(roles.map((r) => ACCOUNT_LABEL[r]?.toLowerCase() ?? r))
