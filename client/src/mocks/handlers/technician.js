import { delay, http, HttpResponse } from 'msw'
import { notify } from '../notifications.js'
import { db, nextId, save } from '../db.js'
import { blank, clean, currentUserId, fail, trgmMatch } from './http.js'
import { buyerOrder } from './account.js'
import { returnRedemption, spendRedemption, usableRedemption } from '../rewards.js'
import { reassignCompanyTechnicianJobsMock } from './company.js'
import { serviceOf, technicianIdOf } from './jobs.js'

// Fake Technician endpoints beyond the job loop (PLAN.md §4 "Technician"; DECISIONS D-047): availability
// (GET/POST/DELETE /technicians/me/slots), the professional profile (PUT /me/technician), statistics
// (GET /me/stats), the parts catalog (GET /parts) and placing orders (POST /orders, sp_place_order).
// Shapes: docs/api/CONTRACT.md "Technician" and "Parts and orders".

const SELLS = ['supplier_only', 'both']
const METHODS = ['card', 'wallet', 'cash']

function me(request, type) {
  const id = currentUserId(request)
  if (!id) return { error: fail(401, 'Your session has ended. Sign in again.') }
  const t = db()
  const user = t.users.find((u) => u.user_id === id)
  if (type === 'technician' && user.user_type !== 'technician') return { error: fail(403, 'Only technician accounts can do this.') }
  if (type === 'buyer' && !['customer', 'technician'].includes(user.user_type)) return { error: fail(403, 'Only customers and technicians can buy parts.') }
  return { t, id, user }
}

const person = (t, id) => {
  const u = t.users.find((x) => x.user_id === id)
  return { user_id: u.user_id, first_name: u.first_name, last_name: u.last_name }
}

// A slot with what occupies it: the request (D-007, booked is derived) or nothing.
function slotView(t, s) {
  const r = t.service_requests.find((x) => x.slot_id === s.slot_id)
  return {
    ...s,
    request: r ? { service_request_id: r.service_request_id, status: r.status, service: serviceOf(t, r.service_id).name, customer: person(t, r.customer_id) } : null,
  }
}

const overlaps = (a0, a1, b0, b1) => a0 < b1 && b0 < a1
const monthKey = (iso) => iso.slice(0, 7)

function profileView(t, id) {
  const u = t.users.find((x) => x.user_id === id)
  const tech = t.technicians.find((x) => x.user_id === id)
  const comp = tech.company_id ? t.companies.find((c) => c.user_id === tech.company_id) : null
  const pendingComp = tech.pending_company_id ? t.companies.find((c) => c.user_id === tech.pending_company_id) : null
  return {
    user_id: id, bio: u.bio, is_verified: u.is_verified,
    years_of_experience: tech.years_of_experience, is_active: tech.is_active, rating_cache: tech.rating_cache,
    company_id: tech.company_id, company_name: comp?.company_name ?? null,
    pending_company_id: tech.pending_company_id, pending_company_name: pendingComp?.company_name ?? null,
    skills: t.technician_skills.filter((s) => s.technician_id === id).map((s) => s.skill),
    qualifications: t.technician_qualifications.filter((q) => q.technician_id === id).map((q) => q.qualification),
  }
}

// Free values, trimmed, without repeats (case-insensitive), as technician_skills' primary key demands.
const tidyList = (list) => {
  const seen = new Set()
  return (Array.isArray(list) ? list : []).map((v) => String(v).trim()).filter((v) => v && !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()))
}

export const technicianHandlers = [
  // Technician functionality 3: this technician's slots from today on, soonest first.
  http.get('*/technicians/me/slots', async ({ request }) => {
    await delay()
    const { error, t, id } = me(request, 'technician')
    if (error) return error
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const slots = t.technician_slots
      .filter((s) => s.technician_id === id && s.end_time > today.toISOString())
      .sort((a, b) => a.start_time.localeCompare(b.start_time))
      .map((s) => slotView(t, s))
    return HttpResponse.json({ slots })
  }),

  // sp_set_availability: a free slot, or time off when is_blocked. Report §7.1 C07 (end after start),
  // C08/C09 (no two slots of one technician overlap).
  http.post('*/technicians/me/slots', async ({ request }) => {
    await delay()
    const { error, t, id } = me(request, 'technician')
    if (error) return error
    const body = await request.json()
    const start = new Date(body.start_time)
    const end = new Date(body.end_time)
    const fields = {}
    if (Number.isNaN(start.getTime())) fields.start_time = 'Choose when it starts.'
    else if (start <= new Date()) fields.start_time = 'Choose a time that is still ahead.'
    if (Number.isNaN(end.getTime())) fields.end_time = 'Choose when it ends.'
    else if (!fields.start_time && end <= start) fields.end_time = 'It has to end after it starts.'
    if (Object.keys(fields).length) return fail(422, 'Some details need fixing.', fields)
    const s0 = start.toISOString()
    const s1 = end.toISOString()
    if (t.technician_slots.some((s) => s.technician_id === id && overlaps(s0, s1, s.start_time, s.end_time))) {
      return fail(409, 'This overlaps a time you already have.', { start_time: 'This overlaps a time you already have.' })
    }
    const slot = { slot_id: nextId(t.technician_slots, 'slot_id'), technician_id: id, start_time: s0, end_time: s1, is_blocked: Boolean(body.is_blocked) }
    t.technician_slots.push(slot)
    save()
    return HttpResponse.json({ slot: slotView(t, slot) }, { status: 201 })
  }),

  // A booked slot can't be removed: the request holds it (C10). Answer or finish the booking instead.
  http.delete('*/technicians/me/slots/:id', async ({ request, params }) => {
    await delay()
    const { error, t, id } = me(request, 'technician')
    if (error) return error
    const slot = t.technician_slots.find((s) => s.slot_id === Number(params.id) && s.technician_id === id)
    if (!slot) return fail(404, "That time isn't yours.")
    if (t.service_requests.some((r) => r.slot_id === slot.slot_id)) return fail(409, 'A customer booked this time, so it stays. Decline the booking to free it.')
    t.technician_slots.splice(t.technician_slots.indexOf(slot), 1)
    save()
    return new HttpResponse(null, { status: 204 })
  }),

  // Technician functionality 2: experience, skills, qualifications, bio, and whether they take new work.
  http.get('*/me/technician', async ({ request }) => {
    await delay()
    const { error, t, id } = me(request, 'technician')
    if (error) return error
    return HttpResponse.json({ technician: profileView(t, id) })
  }),

  http.put('*/me/technician', async ({ request }) => {
    await delay()
    const { error, t, id, user } = me(request, 'technician')
    if (error) return error
    const body = await request.json()
    const years = Number(body.years_of_experience)
    if ('years_of_experience' in body && !(Number.isInteger(years) && years >= 0 && years <= 70)) {
      return fail(422, 'Some details need fixing.', { years_of_experience: 'Enter whole years, 0 or more.' })
    }
    const tech = t.technicians.find((x) => x.user_id === id)
    if ('years_of_experience' in body) tech.years_of_experience = years
    if ('is_active' in body) tech.is_active = Boolean(body.is_active)
    if ('bio' in body) user.bio = clean(body.bio)
    if ('skills' in body) {
      t.technician_skills = t.technician_skills.filter((s) => s.technician_id !== id)
      t.technician_skills.push(...tidyList(body.skills).map((skill) => ({ technician_id: id, skill })))
    }
    if ('qualifications' in body) {
      t.technician_qualifications = t.technician_qualifications.filter((q) => q.technician_id !== id)
      t.technician_qualifications.push(...tidyList(body.qualifications).map((qualification) => ({ technician_id: id, qualification })))
    }
    user.updated_at = new Date().toISOString()
    save()
    return HttpResponse.json({ technician: profileView(t, id) })
  }),

  // Technician company affiliation (D-118): request to join (requires company approval) or leave/cancel freely.
  http.post('*/me/technician/company', async ({ request }) => {
    await delay()
    const { error, t, id } = me(request, 'technician')
    if (error) return error
    const body = await request.json()
    const companyId = Number(body.company_id)
    if (!Number.isInteger(companyId) || companyId <= 0) {
      return fail(422, 'Choose a company to request joining.', { company_id: 'Choose a company.' })
    }
    const tech = t.technicians.find((x) => x.user_id === id)
    if (tech.company_id != null) {
      return fail(409, 'Leave your current company before requesting to join another.')
    }
    const comp = t.companies.find(
      (c) => c.user_id === companyId && ['technician_only', 'both'].includes(c.company_type) && t.users.some((u) => u.user_id === c.user_id && u.is_active),
    )
    if (!comp) {
      return fail(422, 'That company does not employ technicians.', { company_id: 'Choose an active company that employs technicians.' })
    }
    tech.pending_company_id = companyId
    const u = t.users.find((x) => x.user_id === id)
    const techName = u ? `${u.first_name} ${u.last_name}`.trim() : 'A technician'
    notify(t, companyId, 'technician_join_requested', { technician_id: id, technician_name: techName })
    save()
    return HttpResponse.json({ technician: profileView(t, id) })
  }),

  http.delete('*/me/technician/company', async ({ request }) => {
    await delay()
    const { error, t, id } = me(request, 'technician')
    if (error) return error
    const tech = t.technicians.find((x) => x.user_id === id)
    const prevCompanyId = tech.company_id
    if (prevCompanyId == null && tech.pending_company_id == null) {
      return fail(409, 'You are already working as a freelancer with no pending request.')
    }
    tech.company_id = null
    tech.pending_company_id = null
    if (prevCompanyId != null) {
      reassignCompanyTechnicianJobsMock(t, prevCompanyId, id)
      const u = t.users.find((x) => x.user_id === id)
      const techName = u ? `${u.first_name} ${u.last_name}`.trim() : 'A technician'
      notify(t, prevCompanyId, 'technician_left_company', { technician_id: id, technician_name: techName })
    }
    save()
    return HttpResponse.json({ technician: profileView(t, id) })
  }),

  // Technician functionality 12: figures for the overview, and the last six months of finished work.
  http.get('*/me/stats', async ({ request }) => {
    await delay()
    const { error, t, id } = me(request, 'technician')
    if (error) return error
    const jobs = t.service_requests.filter((r) => technicianIdOf(t, r) === id)
    const paid = t.payments.filter((p) => p.payee_technician_id === id)
    const bids = t.bids.filter((b) => b.technician_id === id && t.service_requests.find((r) => r.service_request_id === b.request_id).request_type === 'posted')
    const now = new Date()
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1))
      return d.toISOString().slice(0, 7)
    })
    const doneAt = (r) => t.request_events.find((e) => e.request_id === r.service_request_id && e.status === 'completed')?.happened_at
    const completed = jobs.filter((r) => r.status === 'completed')
    return HttpResponse.json({
      completed_jobs: completed.length,
      active_jobs: jobs.filter((r) => ['assigned', 'in_progress'].includes(r.status)).length,
      bookings_waiting: jobs.filter((r) => r.status === 'open' && r.request_type === 'direct').length,
      earned: paid.filter((p) => p.status === 'released').reduce((s, p) => s + p.amount, 0),
      in_escrow: paid.filter((p) => p.status === 'held').reduce((s, p) => s + p.amount, 0),
      bids_sent: bids.length,
      bids_won: bids.filter((b) => b.status === 'accepted').length,
      bids_pending: bids.filter((b) => b.status === 'pending').length,
      rating_cache: t.technicians.find((x) => x.user_id === id).rating_cache,
      months: months.map((month) => ({
        month,
        jobs: completed.filter((r) => doneAt(r) && monthKey(doneAt(r)) === month).length,
        earned: paid.filter((p) => p.status === 'released' && monthKey(doneAt(t.service_requests.find((r) => r.service_request_id === p.service_request_id)) ?? '') === month).reduce((s, p) => s + p.amount, 0),
      })),
    })
  }),

  // Technician functionality 7: listed parts from companies that sell (company_type supplier_only | both).
  http.get('*/parts', async ({ request }) => {
    await delay()
    const { error, t } = me(request, 'buyer')
    if (error) return error
    const q = new URL(request.url).searchParams.get('q')?.trim().toLowerCase()
    const items = t.company_parts
      .filter((cp) => {
        const comp = t.companies.find((c) => c.user_id === cp.company_id)
        const u = t.users.find((x) => x.user_id === cp.company_id)
        return cp.is_listed && comp && u?.is_active && SELLS.includes(comp.company_type)
      })
      .map((cp) => {
        const part = t.parts.find((p) => p.part_id === cp.part_id)
        const company = t.companies.find((c) => c.user_id === cp.company_id)
        return { ...part, company: { user_id: company.user_id, company_name: company.company_name }, unit_price: cp.unit_price, stock_qty: cp.stock_qty }
      })
      .filter((i) => !q || [i.name, i.brand, i.model_number, i.company.company_name].some((v) => trgmMatch(v, q)))
      .sort((a, b) => a.name.localeCompare(b.name) || a.unit_price - b.unit_price)
    return HttpResponse.json({ items })
  }),

  // Technician functionality 8, sp_place_order: one order with one company (D-006). Every line must be in
  // that company's listed inventory with enough stock; the stock is taken, each line keeps its unit price,
  // and the payment is held until the company delivers (D-047).
  http.post('*/orders', async ({ request }) => {
    await delay()
    const { error, t, id } = me(request, 'buyer')
    if (error) return error
    const body = await request.json()
    const company = t.companies.find((c) => c.user_id === Number(body.company_id))
    const compUser = company && t.users.find((u) => u.user_id === company.user_id && u.is_active)
    if (!company || !compUser || !SELLS.includes(company.company_type)) return fail(422, "That company doesn't sell parts.")
    const lines = Array.isArray(body.items) ? body.items : []
    if (!lines.length) return fail(422, 'Add at least one part.')
    const fields = {}
    if (blank(body.location_governorate)) fields.location_governorate = 'Choose the governorate.'
    if (blank(body.location_street)) fields.location_street = 'Enter the street and building.'
    if (!METHODS.includes(body.method)) fields.method = 'Choose how to pay.'
    // A reward (D-075) lowers what the buyer pays for this order; the company is paid the full total.
    const { redemption, message } = usableRedemption(t, id, body.redemption_id, 'orders')
    if (message) fields.redemption_id = message
    if (Object.keys(fields).length) return fail(422, 'Some details need fixing.', fields)
    const rows = []
    const seenParts = new Set()
    for (const line of lines) {
      const partId = Number(line.part_id)
      if (seenParts.has(partId)) return fail(422, 'Each part can only appear once per order.')
      seenParts.add(partId)
      const row = t.company_parts.find((cp) => cp.company_id === company.user_id && cp.part_id === partId && cp.is_listed)
      const qty = Number(line.qty)
      const name = t.parts.find((p) => p.part_id === Number(line.part_id))?.name ?? 'A part'
      if (!row) return fail(422, `${name} isn't sold by ${company.company_name}.`)
      if (!(Number.isInteger(qty) && qty > 0)) return fail(422, `Enter how many of ${name} you need.`)
      if (qty > row.stock_qty) return fail(409, `${company.company_name} has only ${row.stock_qty} of ${name} left.`)
      rows.push({ row, qty })
    }
    const order_id = nextId(t.orders, 'order_id')
    const items = rows.map(({ row, qty }) => ({ order_id, part_id: row.part_id, company_id: company.user_id, qty, unit_price_at_order: row.unit_price }))
    const total_price = Math.round(items.reduce((s, i) => s + i.qty * i.unit_price_at_order, 0) * 100) / 100
    const order = {
      order_id, company_id: company.user_id, placed_by_user_id: id, total_price, status: 'placed',
      location_governorate: clean(body.location_governorate), location_district: clean(body.location_district),
      location_city: clean(body.location_city), location_street: clean(body.location_street), order_date: new Date().toISOString(),
    }
    rows.forEach(({ row, qty }) => { row.stock_qty -= qty })
    t.orders.push(order)
    t.order_items.push(...items)
    notify(t, company.user_id, 'order_placed', { order_id }, order.order_date)
    const ref = body.method !== 'cash' && typeof body.reference_number === 'string' ? body.reference_number.trim() : ''
    const payment = {
      payment_id: nextId(t.payments, 'payment_id'), order_id, service_request_id: null, payer_user_id: id,
      payee_technician_id: null, payee_company_id: company.user_id, amount: total_price, method: body.method,
      status: ref ? 'pending' : 'held', reference_number: ref || null, created_at: order.order_date,
    }
    t.payments.push(payment)
    spendRedemption(redemption, payment)
    if (ref) {
      for (const s of t.staff) {
        if (t.users.some((u) => u.user_id === s.user_id && u.is_active)) {
          notify(t, s.user_id, 'payment_submitted', { payment_id: payment.payment_id, order_id })
        }
      }
    }
    save()
    return HttpResponse.json({ order: buyerOrder(t, order) }, { status: 201 })
  }),

  // Buyer cancels their own `placed` order: refunds payment, restores redemption & stock, notifies company.
  http.patch('*/orders/:id/cancel', async ({ request, params }) => {
    await delay()
    const { error, t, id } = me(request, 'buyer')
    if (error) return error
    const order = t.orders.find((o) => o.order_id === Number(params.id) && o.placed_by_user_id === id)
    if (!order) return fail(404, 'No order with that number.')
    if (order.status !== 'placed') return fail(422, 'Only orders that have not shipped yet can be cancelled.')
    for (const item of t.order_items.filter((i) => i.order_id === order.order_id)) {
      const cp = t.company_parts.find((x) => x.company_id === order.company_id && x.part_id === item.part_id)
      if (cp) cp.stock_qty += item.qty
    }
    const payment = t.payments.find((p) => p.order_id === order.order_id && ['pending', 'held'].includes(p.status))
    if (payment) {
      payment.status = 'refunded'
      returnRedemption(t, payment)
    }
    order.status = 'cancelled'
    notify(t, order.company_id, 'order_cancelled', { order_id: order.order_id })
    save()
    return HttpResponse.json({ order: buyerOrder(t, order) })
  }),
]
