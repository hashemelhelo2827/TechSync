import { delay, http, HttpResponse } from 'msw'
import { db } from '../db.js'
import { currentUserId, fail } from './http.js'

// Fake report endpoints (PLAN.md §3.3, §4 "Common"). Each function stands in for one report view
// (v_rep_*) and returns what that view would. Shapes: docs/api/CONTRACT.md "Reports".
// ?from=YYYY-MM-DD&to=YYYY-MM-DD limit each report to rows whose date falls in the range (both ends kept).

const round = (v, places = 2) => (v === null ? null : Math.round(v * 10 ** places) / 10 ** places)
const sum = (xs) => xs.reduce((s, x) => s + x, 0)
const avg = (xs) => (xs.length ? sum(xs) / xs.length : null)
const min = (xs) => (xs.length ? Math.min(...xs) : null)
const max = (xs) => (xs.length ? Math.max(...xs) : null)
const stats = (xs) => ({ count: xs.length, sum: round(sum(xs)), min: round(min(xs)), max: round(max(xs)), avg: round(avg(xs)) })
const countBy = (rows, key) => Object.entries(rows.reduce((m, r) => ({ ...m, [key(r)]: (m[key(r)] ?? 0) + 1 }), {}))

const DAY = /^\d{4}-\d{2}-\d{2}$/
const isDay = (v) => typeof v === 'string' && DAY.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v

function range(url) {
  const from = url.searchParams.get('from')
  const to = url.searchParams.get('to')
  const fields = {}
  if (from && !isDay(from)) fields.from = 'Use a day as YYYY-MM-DD.'
  if (to && !isDay(to)) fields.to = 'Use a day as YYYY-MM-DD.'
  if (Object.keys(fields).length) return { error: fail(422, 'Check the dates.', fields) }
  return { inRange: (iso) => (!from || iso.slice(0, 10) >= from) && (!to || iso.slice(0, 10) <= to) }
}

const name = (t, id) => {
  const u = t.users.find((x) => x.user_id === id)
  if (!u) return null
  if (u.user_type === 'company') return t.companies.find((c) => c.user_id === id).company_name
  return `${u.first_name} ${u.last_name}`
}
const hired = (t, requestId) => t.bids.find((b) => b.request_id === requestId && b.status === 'accepted') ?? null

// --- managerial (min, max, avg, sum, count) ---

function revenue(t, inRange) {
  const paid = t.payments.filter((p) => p.status !== 'refunded' && p.status !== 'pending' && inRange(p.created_at))
  const months = {}
  for (const p of paid) {
    const m = (months[p.created_at.slice(0, 7)] ??= { month: p.created_at.slice(0, 7), count: 0, sum: 0 })
    m.count += 1
    m.sum = round(m.sum + p.amount)
  }
  return {
    ...stats(paid.map((p) => p.amount)),
    services_sum: round(sum(paid.filter((p) => p.service_request_id).map((p) => p.amount))),
    parts_sum: round(sum(paid.filter((p) => p.order_id).map((p) => p.amount))),
    months: Object.values(months).sort((a, b) => a.month.localeCompare(b.month)),
  }
}

function jobs(t, inRange) {
  const reqs = t.service_requests.filter((r) => inRange(r.created_at))
  const hours = reqs.filter((r) => r.status === 'completed').map((r) => {
    const ev = t.request_events.filter((e) => e.request_id === r.service_request_id)
    const opened = ev.find((e) => e.status === 'open')?.happened_at
    const done = ev.find((e) => e.status === 'completed')?.happened_at
    if (!opened || !done) return null
    return (new Date(done) - new Date(opened)) / 3600_000
  }).filter((v) => v !== null)
  const STATUSES = ['open', 'assigned', 'in_progress', 'completed', 'cancelled'] // report §3.12.2
  return {
    total: reqs.length,
    by_status: STATUSES.map((status) => ({ status, count: reqs.filter((r) => r.status === status).length })),
    completed: hours.length,
    completion_hours: { min: round(min(hours), 1), max: round(max(hours), 1), avg: round(avg(hours), 1) },
  }
}

function ratings(t, inRange) {
  const rows = t.reviews.filter((r) => inRange(r.review_date))
  const techIds = [...new Set(rows.filter((r) => r.technician_id).map((r) => r.technician_id))]
  return {
    ...stats(rows.map((r) => r.rating)),
    technicians: techIds.map((id) => {
      const rs = rows.filter((r) => r.technician_id === id).map((r) => r.rating)
      return { technician_id: id, name: name(t, id), reviews: rs.length, avg: round(avg(rs)), min: min(rs), max: max(rs) }
    }).sort((a, b) => b.avg - a.avg),
  }
}

function bids(t, inRange) {
  const reqIds = new Set(t.service_requests.filter((r) => inRange(r.created_at)).map((r) => r.service_request_id))
  const rows = t.bids.filter((b) => reqIds.has(b.request_id))
  const perRequest = [...new Set(rows.map((b) => b.request_id))].map((id) => {
    const bs = rows.filter((b) => b.request_id === id)
    const req = t.service_requests.find((r) => r.service_request_id === id)
    const service = t.services.find((s) => s.service_id === req.service_id).name
    return { service_request_id: id, service, bids: bs.length, avg_price: round(avg(bs.map((b) => b.proposed_price))), min_price: min(bs.map((b) => b.proposed_price)) }
  }).sort((a, b) => a.service_request_id - b.service_request_id)
  const accepted = rows.filter((b) => b.status === 'accepted').length
  return {
    bids: rows.length,
    requests_with_bids: perRequest.length,
    avg_per_request: perRequest.length ? round(rows.length / perRequest.length, 1) : null,
    price: stats(rows.map((b) => b.proposed_price)),
    accepted,
    acceptance_rate: rows.length ? round(accepted / rows.length, 3) : null,
    per_request: perRequest,
  }
}

function users(t, inRange) {
  const rows = t.users.filter((u) => inRange(u.created_at))
  return {
    total: rows.length,
    verified: rows.filter((u) => u.is_verified).length,
    active: rows.filter((u) => u.is_active).length,
    by_type: ['customer', 'technician', 'company', 'staff'].map((user_type) => ({ user_type, count: rows.filter((u) => u.user_type === user_type).length })),
    by_governorate: countBy(rows, (u) => u.address_governorate ?? 'Not given').map(([governorate, count]) => ({ governorate, count })).sort((a, b) => b.count - a.count),
  }
}

function escrow(t, inRange) {
  const rows = t.payments.filter((p) => inRange(p.created_at))
  const of = (status) => rows.filter((p) => p.status === status).map((p) => p.amount)
  const disputes = t.disputes.filter((d) => {
    const p = d.payment_id && t.payments.find((x) => x.payment_id === d.payment_id)
    return !p || inRange(p.created_at)
  })
  return {
    by_status: ['pending', 'held', 'released', 'refunded'].map((status) => ({ status, ...stats(of(status)) })), // report §3.12.2
    disputes: disputes.length,
    open_disputes: disputes.filter((d) => ['open', 'investigating'].includes(d.status)).length,
  }
}

function points(t, inRange) {
  const rows = t.points_ledger.filter((l) => inRange(l.created_at))
  const holders = [...new Set(rows.map((l) => l.user_id))]
  const net = (id) => sum(rows.filter((l) => l.user_id === id).map((l) => l.delta))
  const type = (id) => t.users.find((u) => u.user_id === id).user_type
  return {
    issued: sum(rows.filter((l) => l.delta > 0).map((l) => l.delta)),
    spent: sum(rows.filter((l) => l.delta < 0).map((l) => l.delta)),
    entries: rows.length,
    users: holders.length,
    all_users: t.users.length,
    avg_per_user: round(avg(holders.map(net)), 1),
    // where points come from and go (D-075): badges and challenge rewards add them, rewards bought spend them
    by_source: ['user_badges', 'user_challenges', 'redemptions'].map((source_type) => {
      const ds = rows.filter((l) => l.source_type === source_type).map((l) => l.delta)
      return { source_type, count: ds.length, points: sum(ds) }
    }).filter((r) => r.count),
    by_role: ['customer', 'technician', 'company'].map((user_type) => ({ user_type, points: sum(rows.filter((l) => type(l.user_id) === user_type).map((l) => l.delta)) })),
    top: holders.map((id) => ({ user_id: id, name: name(t, id), user_type: type(id), points: net(id) })).sort((a, b) => b.points - a.points).slice(0, 5),
  }
}

// A tier comes from lifetime points (awards only; spending points never takes a tier away, report §5 item 19).
function tiers(t, inRange) {
  const rows = t.points_ledger.filter((l) => inRange(l.created_at) && l.delta > 0)
  const holders = [...new Set(rows.map((l) => l.user_id))]
  const lifetime = holders.map((id) => sum(rows.filter((l) => l.user_id === id).map((l) => l.delta)))
  const ladder = [...t.tiers].sort((a, b) => a.min_lifetime_points - b.min_lifetime_points)
  const tierOf = (pts) => ladder.filter((x) => pts >= x.min_lifetime_points).at(-1)?.tier_name ?? null
  return {
    users: holders.length,
    lifetime: stats(lifetime),
    by_tier: ladder.map((x) => {
      const pts = lifetime.filter((p) => tierOf(p) === x.tier_name)
      return { tier_name: x.tier_name, min_lifetime_points: x.min_lifetime_points, users: pts.length, avg_lifetime: round(avg(pts), 1) }
    }),
  }
}

// --- detailed (table form, group by, sorted on the page) ---

function orderLines(t, inRange) {
  return t.order_items.flatMap((i) => {
    const o = t.orders.find((x) => x.order_id === i.order_id)
    if (!inRange(o.order_date)) return []
    return [{
      order_id: o.order_id, order_date: o.order_date, status: o.status,
      company: name(t, o.company_id), part: t.parts.find((p) => p.part_id === i.part_id).name,
      qty: i.qty, unit_price_at_order: i.unit_price_at_order, line_total: i.qty * i.unit_price_at_order,
    }]
  })
}

function serviceJobs(t, inRange) {
  return t.service_requests.filter((r) => inRange(r.created_at)).map((r) => {
    const service = t.services.find((s) => s.service_id === r.service_id)
    const bid = hired(t, r.service_request_id)
    return {
      service_request_id: r.service_request_id, created_at: r.created_at, customer: name(t, r.customer_id),
      technician: bid ? name(t, bid.technician_id) : null, service: service.name,
      category: t.categories.find((c) => c.category_id === service.category_id).name,
      governorate: r.location_governorate, status: r.status, amount: bid ? bid.proposed_price : null,
    }
  })
}

// Running balance per user, in ledger order (report §5 item 19: the balance is the sum of the entries).
function ledger(t, inRange) {
  const balance = {}
  return t.points_ledger.map((l) => {
    balance[l.user_id] = (balance[l.user_id] ?? 0) + l.delta
    return {
      ledger_id: l.ledger_id, created_at: l.created_at, user: name(t, l.user_id),
      user_type: t.users.find((u) => u.user_id === l.user_id).user_type,
      delta: l.delta, reason: l.reason, source_type: l.source_type, source_id: l.source_id, balance: balance[l.user_id],
    }
  }).filter((r) => inRange(r.created_at))
}

const MANAGERIAL = { revenue, jobs, ratings, bids, users, escrow, points, tiers }

// group_by: the column a detailed report may be grouped on, and the number each group sums.
const DETAILED = {
  order_lines: { rows: orderLines, groups: { company: 'company', part: 'part', status: 'status' }, measure: 'line_total' },
  service_jobs: { rows: serviceJobs, groups: { category: 'category', governorate: 'governorate', status: 'status', technician: 'technician' }, measure: 'amount' },
  points_ledger: { rows: ledger, groups: { user: 'user', source: 'source_type' }, measure: 'delta' },
}

function grouped(rows, column, measure) {
  const keys = [...new Set(rows.map((r) => r[column] ?? 'None'))]
  return keys.map((group) => {
    const values = rows.filter((r) => (r[column] ?? 'None') === group).map((r) => r[measure]).filter((v) => v !== null)
    return { group, rows: rows.filter((r) => (r[column] ?? 'None') === group).length, ...stats(values), count: values.length }
  })
}

function staffOnly(request) {
  const id = currentUserId(request)
  if (!id) return fail(401, 'Your session has ended. Sign in again.')
  if (db().users.find((u) => u.user_id === id).user_type !== 'staff') return fail(403, 'Only staff can see reports.')
  return null
}

export const reportHandlers = [
  // One call for the reports page's list: every managerial report, and the row counts of the detailed ones.
  http.get('*/reports', async ({ request }) => {
    await delay()
    const denied = staffOnly(request)
    if (denied) return denied
    const t = db()
    const { inRange, error } = range(new URL(request.url))
    if (error) return error
    const managerial = Object.fromEntries(Object.entries(MANAGERIAL).map(([k, f]) => [k, f(t, inRange)]))
    const lines = orderLines(t, inRange)
    const jobRows = serviceJobs(t, inRange)
    const entries = ledger(t, inRange)
    return HttpResponse.json({
      managerial,
      detailed: {
        order_lines: { rows: lines.length, delivered: lines.filter((r) => r.status === 'delivered').length },
        service_jobs: { rows: jobRows.length, completed: jobRows.filter((r) => r.status === 'completed').length },
        points_ledger: { rows: entries.length, awards: entries.filter((r) => r.delta > 0).length },
      },
    })
  }),

  http.get('*/reports/managerial/:key', async ({ request, params }) => {
    await delay()
    const denied = staffOnly(request)
    if (denied) return denied
    const report = MANAGERIAL[params.key]
    if (!report) return fail(404, 'There is no report with that name.')
    const { inRange, error } = range(new URL(request.url))
    if (error) return error
    return HttpResponse.json(report(db(), inRange))
  }),

  http.get('*/reports/detailed/:key', async ({ request, params }) => {
    await delay()
    const denied = staffOnly(request)
    if (denied) return denied
    const report = DETAILED[params.key]
    if (!report) return fail(404, 'There is no report with that name.')
    const url = new URL(request.url)
    const { inRange, error } = range(url)
    if (error) return error
    const rows = report.rows(db(), inRange)
    const by = url.searchParams.get('group_by')
    if (!by) return HttpResponse.json({ rows })
    if (!report.groups[by]) return fail(422, `This report can be grouped by ${Object.keys(report.groups).join(', ')}.`, { group_by: 'Not a column of this report.' })
    return HttpResponse.json({ group_by: by, groups: grouped(rows, report.groups[by], report.measure) })
  }),
]
