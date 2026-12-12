// Badges for the fake API (report §3.12 rows 28–29, PLAN.md §5 item 4; DECISIONS D-068). The 18 badges are Moaz's
// "Badges Concepts" sheet (Reference/): six per account type, laddered Bronze → Silver → Gold → Royal. `category`
// is the account type a badge is for, `tier_label` its rung, `metric` and `threshold` make its criteria checkable.
// The metric names are sample values, like the tier thresholds (open question Q-010).
//
// Earning a badge writes a `user_badges` row with its points snapshot and a ledger row for the same points
// (`source_type` 'user_badges'), so a badge raises the balance and the lifetime total, and so the tier and its
// privileges (report §5 item 19). No other module is imported, so the seed and the handlers can both use this file.

// [badge_id, name, slug, category, tier_label, metric, threshold, points_value, criteria]. `threshold` is an int
// (§3.12 row 28), so Trusted Partner's 4.8 rating is stored as 48.
const ROWS = [
  [1, 'First Step', 'first-step', 'customer', 'Bronze', 'first_completion', 1, 50, 'Complete your first service or parts order.'],
  [2, 'Prime Patron', 'prime-patron', 'customer', 'Silver', 'jobs_completed', 10, 200, 'Complete 10 or more booked services.'],
  [3, 'Fair Reviewer', 'fair-reviewer', 'customer', 'Silver', 'reviews_written', 5, 100, 'Write 5 verified reviews.'],
  [4, 'Asset Guardian', 'asset-guardian', 'customer', 'Silver', 'assets_serviced', 3, 150, 'Register and service 3 or more assets.'],
  [5, 'Trusted Client', 'trusted-client', 'customer', 'Gold', 'jobs_paid', 15, 500, 'Pay on time for 15 or more jobs.'],
  [6, 'Royal Champion', 'royal-champion', 'customer', 'Royal', 'lifetime_points', 2000, 1000, 'Reach 2,000 lifetime points.'],
  [7, 'Verified Pro', 'verified-pro', 'technician', 'Bronze', 'verified', 1, 100, 'Have your skills, credentials and background verified.'],
  [8, 'Master Fixer', 'master-fixer', 'technician', 'Silver', 'jobs_completed', 25, 300, 'Complete 25 or more jobs.'],
  [9, 'On-Time Champ', 'on-time-champ', 'technician', 'Silver', 'on_time_percent', 95, 200, 'Finish 95% or more of your jobs on the booked day.'],
  [10, 'Versatile Hand', 'versatile-hand', 'technician', 'Silver', 'service_categories', 5, 250, 'Complete jobs in 5 different service categories.'],
  [11, '5-Star Expert', 'five-star-expert', 'technician', 'Gold', 'five_star_streak', 15, 600, 'Get 15 five-star reviews in a row.'],
  [12, 'Legendary Tech', 'legendary-tech', 'technician', 'Royal', 'lifetime_points', 2500, 1500, 'Reach 2,500 lifetime points.'],
  [13, 'Certified Vendor', 'certified-vendor', 'company', 'Bronze', 'verified', 1, 150, 'Have your business, tax status and credentials verified.'],
  [14, 'Rapid Dispatch', 'rapid-dispatch', 'company', 'Silver', 'dispatch_24h_percent', 95, 250, 'Ship 95% or more of your orders within 24 hours.'],
  [15, 'Inventory Titan', 'inventory-titan', 'company', 'Silver', 'active_listings', 50, 200, 'Keep 50 or more parts listed in your catalog.'],
  [16, 'Bulk Fulfiller', 'bulk-fulfiller', 'company', 'Gold', 'orders_fulfilled', 100, 750, 'Deliver 100 or more part orders.'],
  [17, 'Trusted Partner', 'trusted-partner', 'company', 'Gold', 'partner_rating', 48, 600, 'Keep a 4.8 rating over 50 or more orders, with no disputes lost.'],
  [18, 'Supply Tycoon', 'supply-tycoon', 'company', 'Royal', 'lifetime_points', 3000, 2000, 'Reach 3,000 lifetime points.'],
]

export const badgeRows = () => ROWS.map(([badge_id, name, slug, category, tier_label, metric, threshold, points_value, criteria]) => ({
  badge_id, name, icon_url: `/badges/${slug}.svg`, criteria, category, metric, threshold, points_value, prerequisite_badge_id: null, tier_label,
}))

const lifetimeOf = (t, id) => t.points_ledger.filter((l) => l.user_id === id && l.delta > 0).reduce((s, l) => s + l.delta, 0)

// The technician on a request: the accepted bid's, else the booked slot's (as in handlers/jobs.js).
function technicianOf(t, r) {
  const bid = t.bids.find((b) => b.request_id === r.service_request_id && b.status === 'accepted')
  if (bid) return bid.technician_id
  return r.slot_id ? t.technician_slots.find((s) => s.slot_id === r.slot_id)?.technician_id ?? null : null
}

// How far a user is on a metric, or null when the data to measure it is not recorded (no shipping time, no
// per-order rating): those badges are awarded by staff or the server, never by this check.
const METRICS = {
  first_completion: (t, id) => t.service_requests.filter((r) => r.customer_id === id && r.status === 'completed').length
    + t.orders.filter((o) => o.placed_by_user_id === id && o.status === 'delivered').length,
  jobs_completed: (t, id, user) => (user.user_type === 'customer'
    ? t.service_requests.filter((r) => r.customer_id === id && r.status === 'completed').length
    : t.service_requests.filter((r) => r.status === 'completed' && technicianOf(t, r) === id).length),
  reviews_written: (t, id) => t.reviews.filter((v) => v.reviewer_id === id).length,
  assets_serviced: (t, id) => new Set(t.service_requests.filter((r) => r.customer_id === id && r.status === 'completed' && r.asset_id).map((r) => r.asset_id)).size,
  jobs_paid: (t, id) => t.payments.filter((p) => p.payer_user_id === id && p.service_request_id && p.status === 'released').length,
  lifetime_points: (t, id) => lifetimeOf(t, id),
  verified: (t, id, user) => (user.is_verified ? 1 : 0),
  on_time_percent: (t, id) => {
    const rule = (action) => t.point_rules.find((r) => r.action === action)?.rule_id
    const mine = t.points_ledger.filter((l) => l.user_id === id)
    const onTime = mine.filter((l) => l.rule_id === rule('request_on_time')).length
    const late = mine.filter((l) => l.rule_id === rule('late_completion')).length
    return onTime + late ? Math.round((onTime / (onTime + late)) * 100) : 0
  },
  service_categories: (t, id) => new Set(t.service_requests.filter((r) => r.status === 'completed' && technicianOf(t, r) === id)
    .map((r) => t.services.find((s) => s.service_id === r.service_id).category_id)).size,
  five_star_streak: (t, id) => {
    const mine = t.reviews.filter((v) => v.technician_id === id).sort((a, b) => b.review_date.localeCompare(a.review_date))
    const broken = mine.findIndex((v) => v.rating < 5)
    return broken === -1 ? mine.length : broken
  },
  dispatch_24h_percent: () => null,
  active_listings: (t, id) => t.company_parts.filter((cp) => cp.company_id === id && cp.is_listed).length,
  orders_fulfilled: (t, id) => t.orders.filter((o) => o.company_id === id && o.status === 'delivered').length,
  partner_rating: () => null,
}

// Who each metric can be a badge for, for the staff badge editor (D-070). Metrics no check can measure
// (dispatch_24h_percent, partner_rating) are left out: a new badge on them could never be earned.
export const BADGE_METRICS = {
  first_completion: ['customer'], jobs_completed: ['customer', 'technician'], reviews_written: ['customer', 'technician', 'company'],
  assets_serviced: ['customer'], jobs_paid: ['customer'], lifetime_points: ['customer', 'technician', 'company'],
  verified: ['technician', 'company'], on_time_percent: ['technician'], service_categories: ['technician'],
  five_star_streak: ['technician'], active_listings: ['company'], orders_fulfilled: ['company'],
}

export const progressOf = (t, user, badge) => METRICS[badge.metric]?.(t, user.user_id, user) ?? null

// Award every badge for this user's account type that they now qualify for and don't hold yet, each once
// (report §7 C27). A badge's points can lift lifetime points over a Royal badge's threshold, so it checks again
// until nothing new is earned. Returns the badges awarded.
export function awardBadges(t, userId, when = new Date().toISOString()) {
  const user = t.users.find((u) => u.user_id === userId)
  if (!user) return []
  const awarded = []
  for (let changed = true; changed;) {
    changed = false
    for (const b of t.badges.filter((x) => x.category === user.user_type)) {
      if (t.user_badges.some((ub) => ub.user_id === userId && ub.badge_id === b.badge_id)) continue
      const p = progressOf(t, user, b)
      if (p === null || p < b.threshold) continue
      grant(t, userId, b, when)
      awarded.push(b)
      changed = true
    }
  }
  return awarded
}

// One award: the user_badges row and its ledger row (also used by the seed for badges no check can measure).
export function grant(t, userId, badge, when) {
  t.user_badges.push({ user_id: userId, badge_id: badge.badge_id, earned_date: when.slice(0, 10), points_awarded: badge.points_value, source_type: null, source_id: null })
  t.points_ledger.push({
    ledger_id: t.points_ledger.reduce((m, l) => Math.max(m, l.ledger_id), 0) + 1, user_id: userId, delta: badge.points_value,
    reason: `Badge earned: ${badge.name}`, rule_id: null, source_type: 'user_badges', source_id: badge.badge_id, created_at: when, expires_at: null,
  })
}
