// Challenges for the fake API (report §3.12 rows 33–34, PLAN.md §5 item 6; DECISIONS D-069). A challenge is a
// time-bound goal on one metric; joining enrols the account, progress counts the same domain events as points,
// from the later of joining and the start, up to the end; reaching the target pays `reward_points` once, as a
// ledger row with `source_type` 'user_challenges'. `challenges` has no audience column, so who can take part
// follows from the metric (METRICS below). Metric names are sample values, like the badges' (open question Q-010).
// No other module is imported, so the seed and the handlers can both use this file.

const DAY = 86_400_000

// The challenges, dated around the day the seed is built so the demo always has some running.
// [challenge_id, title, metric, target_value, reward_points, start (days from today), end (days from today)]
const ROWS = [
  [1, 'Winter fix-a-thon', 'jobs_completed', 5, 250, -40, 19],
  [2, 'Review rally', 'reviews_written', 3, 60, -30, 9],
  [3, 'Parts run', 'orders_delivered', 2, 80, -40, 19],
  [4, 'Fulfilment sprint', 'orders_fulfilled', 10, 300, -40, 19],
  [5, 'New year rush', 'jobs_completed', 8, 400, 20, 45],
  [6, 'Autumn starter', 'orders_delivered', 1, 40, -120, -60],
]

export function challengeRows(now = Date.now()) {
  const day = (n) => new Date(Math.floor(now / DAY) * DAY + n * DAY).toISOString()
  return ROWS.map(([challenge_id, title, metric, target_value, reward_points, from, to]) => ({
    challenge_id, title, metric, target_value, reward_points, starts_at: day(from), ends_at: day(to),
  }))
}

const technicianOf = (t, requestId) => {
  const bid = t.bids.find((b) => b.request_id === requestId && b.status === 'accepted')
  if (bid) return bid.technician_id
  const r = t.service_requests.find((x) => x.service_request_id === requestId)
  return r?.slot_id ? t.technician_slots.find((s) => s.slot_id === r.slot_id)?.technician_id ?? null : null
}

// Each metric: who it is for, and the events it counts for a user between two times.
export const METRICS = {
  jobs_completed: {
    for: ['technician'],
    count: (t, id, inside) => t.request_events.filter((e) => e.status === 'completed' && inside(e.happened_at) && technicianOf(t, e.request_id) === id).length,
  },
  reviews_written: {
    for: ['customer', 'technician', 'company'],
    count: (t, id, inside) => t.reviews.filter((v) => v.reviewer_id === id && inside(v.review_date)).length,
  },
  orders_delivered: {
    for: ['customer', 'technician'],
    count: (t, id, inside) => t.orders.filter((o) => o.placed_by_user_id === id && o.status === 'delivered' && inside(o.order_date)).length,
  },
  orders_fulfilled: {
    for: ['company'],
    count: (t, id, inside) => t.orders.filter((o) => o.company_id === id && o.status === 'delivered' && inside(o.order_date)).length,
  },
}

export const openTo = (challenge, userType) => METRICS[challenge.metric]?.for.includes(userType) ?? false

// Bring one user's progress up to date and pay any challenge they have just finished. Returns the challenges paid.
export function refreshChallenges(t, userId, now = new Date().toISOString()) {
  const paid = []
  for (const uc of t.user_challenges.filter((x) => x.user_id === userId && !x.completed_at)) {
    const c = t.challenges.find((x) => x.challenge_id === uc.challenge_id)
    const from = uc.joined_at > c.starts_at ? uc.joined_at : c.starts_at
    const until = c.ends_at < now ? c.ends_at : now
    uc.progress = Math.min(c.target_value, METRICS[c.metric].count(t, userId, (at) => at >= from && at <= until))
    if (uc.progress >= c.target_value) {
      // finished when last checked, or on the closing day for a challenge checked after it ended
      uc.completed_at = until
      t.points_ledger.push({
        ledger_id: t.points_ledger.reduce((m, l) => Math.max(m, l.ledger_id), 0) + 1, user_id: userId, delta: c.reward_points,
        reason: `Challenge completed: ${c.title}`, rule_id: null, source_type: 'user_challenges', source_id: c.challenge_id, created_at: until, expires_at: null,
      })
      paid.push(c)
    }
  }
  return paid
}
