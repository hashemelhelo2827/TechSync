import { delay, http, HttpResponse } from 'msw'
import { awardBadges } from '../badges.js'
import { refreshChallenges } from '../challenges.js'
import { notify } from '../notifications.js'
import { db, nextId, save } from '../db.js'
import { blank, clean, currentUserId, fail, trgmMatch } from './http.js'
import { discountOf, payBonus, returnRedemption, spendRedemption, usableRedemption } from '../rewards.js'

// Fake job-loop endpoints (PLAN.md §4 "Customer" and "Technician", DECISIONS D-044): search technicians,
// post or book a request, bid, accept a bid, pay into escrow, run the job, invoice, review.
// Shapes: docs/api/CONTRACT.md "Job loop". Statuses: report §3.12.2.

const PRIORITIES = ['low', 'normal', 'urgent']
const BID_TYPES = ['fixed', 'hourly']
const ESCROW_METHODS = ['card', 'wallet'] // cash can't be held in escrow (D-044)
const REVIEW_SUBJECTS = ['customer_id', 'technician_id', 'company_id', 'part_id', 'service_id']

// The signed-in user if their account type is `type`, or the error response to send instead.
function me(request, type) {
  const id = currentUserId(request)
  if (!id) return { error: fail(401, 'Your session has ended. Sign in again.') }
  const t = db()
  const user = t.users.find((u) => u.user_id === id)
  if (type && user.user_type !== type) {
    return { error: fail(403, type === 'customer' ? 'Only customer accounts can do this.' : 'Only technician accounts can do this.') }
  }
  return { t, user, id }
}

const now = () => new Date().toISOString()
const money = (v) => Math.round(Number(v) * 100) / 100

const person = (t, id) => {
  const u = t.users.find((x) => x.user_id === id)
  return u ? { user_id: u.user_id, user_type: u.user_type, first_name: u.first_name, last_name: u.last_name } : null
}

export const serviceOf = (t, id) => {
  const s = t.services.find((x) => x.service_id === id)
  const c = t.categories.find((x) => x.category_id === s.category_id)
  return { service_id: s.service_id, name: s.name, category: c.name, base_price: s.base_price }
}

const acceptedBid = (t, r) => t.bids.find((b) => b.request_id === r.service_request_id && b.status === 'accepted')
const slotOf = (t, r) => (r.slot_id ? t.technician_slots.find((s) => s.slot_id === r.slot_id) : null)

// The technician on a request: the accepted bid's, or for a direct booking the owner of the booked slot.
export function technicianIdOf(t, r) {
  return acceptedBid(t, r)?.technician_id ?? slotOf(t, r)?.technician_id ?? null
}

// The live payment of a request (a refunded one no longer counts).
const paymentOf = (t, r) => t.payments.find((p) => p.service_request_id === r.service_request_id && p.status !== 'refunded') ?? null
const latestPaymentOf = (t, r) =>
  t.payments
    .filter((p) => p.service_request_id === r.service_request_id)
    .sort((a, b) => b.payment_id - a.payment_id)[0] ?? null
const invoiceOf = (t, r) => t.invoices.find((i) => i.request_id === r.service_request_id) ?? null

export const isFree = (t, slot) => {
  const tech = t.technicians.find((x) => x.user_id === slot.technician_id)
  const u = t.users.find((x) => x.user_id === slot.technician_id)
  return Boolean(tech?.is_active && u?.is_active) && !slot.is_blocked && slot.start_time > now() && !t.service_requests.some((r) => r.slot_id === slot.slot_id)
}

const freeSlots = (t, technicianId) =>
  t.technician_slots
    .filter((s) => s.technician_id === technicianId && isFree(t, s))
    .sort((a, b) => a.start_time.localeCompare(b.start_time))
    .map(({ slot_id, start_time, end_time }) => ({ slot_id, start_time, end_time }))

// A technician as search results and profiles show them.
function technicianCard(t, tech) {
  const u = t.users.find((x) => x.user_id === tech.user_id)
  const company = tech.company_id ? t.companies.find((c) => c.user_id === tech.company_id) : null
  return {
    user_id: u.user_id, first_name: u.first_name, last_name: u.last_name, address_governorate: u.address_governorate,
    bio: u.bio, is_verified: u.is_verified, is_active: tech.is_active, years_of_experience: tech.years_of_experience, rating_cache: tech.rating_cache,
    skills: t.technician_skills.filter((s) => s.technician_id === u.user_id).map((s) => s.skill),
    company: company ? { user_id: company.user_id, company_name: company.company_name } : null,
    finished_jobs: t.service_requests.filter((r) => r.status === 'completed' && technicianIdOf(t, r) === u.user_id).length,
    next_free_slot: freeSlots(t, u.user_id)[0]?.start_time ?? null,
  }
}

const bidView = (t, b) => {
  const tech = t.technicians.find((x) => x.user_id === b.technician_id)
  const u = t.users.find((x) => x.user_id === b.technician_id)
  return {
    ...b,
    technician: { ...person(t, b.technician_id), is_verified: u.is_verified, rating_cache: tech.rating_cache, years_of_experience: tech.years_of_experience },
  }
}

function assetSummary(t, assetId) {
  if (!assetId) return null
  const a = (t.assets ?? []).find((x) => x.asset_id === assetId)
  if (!a) return null
  const v = (t.vehicles ?? []).find((x) => x.asset_id === assetId)
  if (v) {
    const brand = v.make ?? a.brand ?? null
    const model = a.model ?? v.model ?? null
    const label = ([brand, model, v.year].filter(Boolean).join(' ') || 'Vehicle') + (v.plate_number ? ` · ${v.plate_number}` : '')
    return { asset_id: a.asset_id, asset_type: 'vehicle', label, brand, model, year: v.year ?? null, plate_number: v.plate_number ?? null, appliance_type: null }
  }
  const h = (t.household_assets ?? []).find((x) => x.asset_id === assetId)
  const brand = a.brand ?? null
  const model = a.model ?? null
  const appliance_type = h?.appliance_type ?? null
  const label = [appliance_type, brand, model].filter(Boolean).join(' · ') || 'Appliance'
  return { asset_id: a.asset_id, asset_type: 'household', label, brand, model, year: null, plate_number: null, appliance_type }
}

// A request in a list. `forOutsider` hides the street from a technician who isn't on the job yet.
export function requestSummary(t, r, { forOutsider = false } = {}) {
  const payment = paymentOf(t, r) ?? (r.status === 'cancelled' ? latestPaymentOf(t, r) : null)
  const slot = slotOf(t, r)
  const out = {
    ...r,
    service: serviceOf(t, r.service_id),
    asset: assetSummary(t, r.asset_id),
    customer: person(t, r.customer_id),
    technician: person(t, technicianIdOf(t, r)),
    accepted_price: acceptedBid(t, r)?.proposed_price ?? null,
    bid_count: t.bids.filter((b) => b.request_id === r.service_request_id && b.status !== 'rejected').length,
    payment_status: payment?.status ?? null,
    has_invoice: Boolean(invoiceOf(t, r)),
    reviewed: t.reviews.some((v) => v.service_request_id === r.service_request_id && v.reviewer_id === r.customer_id),
    slot: slot && { slot_id: slot.slot_id, start_time: slot.start_time, end_time: slot.end_time },
  }
  if (forOutsider) out.location_street = null
  return out
}

// One request with its history. The customer and staff see every bid; a technician sees only their own.
function requestDetail(t, r, viewerId, { staff = false } = {}) {
  const seesAll = viewerId === r.customer_id || staff
  const onJob = technicianIdOf(t, r) === viewerId
  const review = t.reviews.find((v) => v.service_request_id === r.service_request_id && v.reviewer_id === r.customer_id)
  const payment = paymentOf(t, r)
  return {
    ...requestSummary(t, r, { forOutsider: !seesAll && !onJob }),
    events: t.request_events
      .filter((e) => e.request_id === r.service_request_id)
      .sort((a, b) => a.happened_at.localeCompare(b.happened_at) || a.event_id - b.event_id)
      .map((e) => ({ event_id: e.event_id, status: e.status, happened_at: e.happened_at, actor: person(t, e.actor_user_id) })),
    bids: t.bids
      .filter((b) => b.request_id === r.service_request_id && (seesAll || b.technician_id === viewerId))
      .map((b) => bidView(t, b)),
    payment: payment && { payment_id: payment.payment_id, amount: payment.amount, discount: discountOf(t, payment), method: payment.method, status: payment.status, reference_number: payment.reference_number ?? null, created_at: payment.created_at },
    invoice: invoiceOf(t, r),
    review: review ? { review_id: review.review_id, rating: review.rating, comment: review.comment, review_date: review.review_date } : null,
  }
}

const addEvent = (t, r, status, actor) => {
  t.request_events.push({ event_id: nextId(t.request_events, 'event_id'), request_id: r.service_request_id, status, happened_at: now(), actor_user_id: actor })
}

const findRequest = (t, params) => t.service_requests.find((r) => r.service_request_id === Number(params.id))

// The request behind :id if this technician is on it, or the error to send.
function myJob(t, params, id) {
  const r = findRequest(t, params)
  if (!r || technicianIdOf(t, r) !== id) return { error: fail(404, "That job isn't yours.") }
  return { r }
}

function ratingOf(t, technicianId) {
  const ratings = t.reviews.filter((v) => v.technician_id === technicianId).map((v) => v.rating)
  return ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 100) / 100 : null
}

export const jobHandlers = [
  // The service catalog, for the request form (D-044).
  http.get('*/services', async ({ request }) => {
    await delay()
    const { error, t } = me(request)
    if (error) return error
    return HttpResponse.json({ categories: t.categories, services: t.services })
  }),

  // Customer functionality 2: search by skill/qualification, technician name, company, governorate, rating and availability (D-123).
  http.get('*/technicians', async ({ request }) => {
    await delay()
    const { error, t } = me(request)
    if (error) return error
    const q = new URL(request.url).searchParams
    const skill = q.get('skill')?.trim()
    const name = q.get('name')?.trim()
    const company = q.get('company')?.trim()
    const governorate = q.get('governorate')
    const minRating = Number(q.get('min_rating') ?? 0)
    const available = q.get('available') === 'true'
    const weekAhead = new Date(Date.now() + 7 * 86400_000).toISOString()

    const technicians = t.technicians
      .filter((tech) => tech.is_active && t.users.find((u) => u.user_id === tech.user_id).is_active)
      .map((tech) => technicianCard(t, tech))
      .filter((c) => {
        if (!skill) return true
        const quals = t.technician_qualifications.filter((x) => x.technician_id === c.user_id).map((x) => x.qualification)
        return c.skills.some((s) => trgmMatch(s, skill)) || quals.some((x) => trgmMatch(x, skill))
      })
      .filter((c) => !name || trgmMatch(`${c.first_name} ${c.last_name}`, name))
      .filter((c) => !company || (c.company && trgmMatch(c.company.company_name, company)))
      .filter((c) => !governorate || c.address_governorate === governorate)
      .filter((c) => !minRating || (c.rating_cache ?? 0) >= minRating)
      .filter((c) => !available || (c.next_free_slot && c.next_free_slot <= weekAhead))
      .sort((a, b) => (b.rating_cache ?? -1) - (a.rating_cache ?? -1) || b.finished_jobs - a.finished_jobs)
    return HttpResponse.json({ technicians })
  }),

  // Customer functionalities 4 and 5: the profile, its reviews and the free slots to book.
  http.get('*/technicians/:id', async ({ request, params }) => {
    await delay()
    const { error, t } = me(request)
    if (error) return error
    const tech = t.technicians.find((x) => x.user_id === Number(params.id))
    const u = tech && t.users.find((x) => x.user_id === tech.user_id)
    if (!tech || !u?.is_active) return fail(404, 'No technician with that id.')
    const reviews = t.reviews
      .filter((v) => v.technician_id === tech.user_id)
      .sort((a, b) => b.review_date.localeCompare(a.review_date))
      .map((v) => ({ review_id: v.review_id, rating: v.rating, comment: v.comment, review_date: v.review_date, service_request_id: v.service_request_id, reviewer: person(t, v.reviewer_id) }))
    return HttpResponse.json({
      technician: {
        ...technicianCard(t, tech),
        qualifications: t.technician_qualifications.filter((q) => q.technician_id === tech.user_id).map((q) => q.qualification),
      },
      reviews,
      slots: tech.is_active ? freeSlots(t, tech.user_id) : [],
    })
  }),

  // Customer functionality 3 (posted for bids), or 5 when slot_id names a free slot (a direct booking).
  http.post('*/requests', async ({ request }) => {
    await delay()
    const { error, t, id } = me(request, 'customer')
    if (error) return error
    const body = await request.json()
    const fields = {}
    if (!t.services.some((s) => s.service_id === Number(body.service_id))) fields.service_id = 'Choose the service you need.'
    if (!PRIORITIES.includes(body.priority_level)) fields.priority_level = 'Choose how urgent it is.'
    if (!blank(body.budget) && !(Number(body.budget) > 0)) fields.budget = 'Enter a budget above zero, or leave it empty.'
    if (blank(body.location_governorate)) fields.location_governorate = 'Choose the governorate.'
    if (blank(body.location_street)) fields.location_street = 'Enter the street and building.'
    let slot = null
    if (!blank(body.slot_id) && !blank(body.company_id)) {
      fields.slot_id = 'Book either a freelance technician slot or a company, not both.'
    } else if (!blank(body.slot_id)) {
      slot = t.technician_slots.find((s) => s.slot_id === Number(body.slot_id))
      if (!slot || !isFree(t, slot)) fields.slot_id = 'That time was just taken. Pick another one.'
      else {
        const slotTech = t.technicians.find((x) => x.user_id === slot.technician_id)
        if (slotTech?.company_id != null) fields.slot_id = 'This technician works for a company. Book through their company instead.'
      }
    } else if (!blank(body.company_id)) {
      const compId = Number(body.company_id)
      const comp = t.companies.find((c) => c.user_id === compId && ['technician_only', 'both'].includes(c.company_type))
      const compUser = comp && t.users.find((u) => u.user_id === compId && u.is_active)
      if (!comp || !compUser) {
        fields.company_id = 'That company does not offer technician services.'
      } else {
        const gov = String(body.location_governorate ?? '').trim().toLowerCase()
        const candidates = t.technicians
          .filter((x) => x.company_id === compId && x.is_active && t.users.find((u) => u.user_id === x.user_id)?.is_active)
          .flatMap((x) => {
            const u = t.users.find((y) => y.user_id === x.user_id)
            const sameGov = gov && (u?.address_governorate ?? '').toLowerCase() === gov ? 0 : 1
            return freeSlots(t, x.user_id).map((s) => ({ slot: s, sameGov }))
          })
          .sort((a, b) => a.sameGov - b.sameGov || a.slot.start_time.localeCompare(b.slot.start_time))
        if (!candidates[0]) return fail(409, 'No technician at this company has an open slot right now.')
        slot = candidates[0].slot
      }
    }
    let assetId = null
    if (!blank(body.asset_id)) {
      const a = (t.assets ?? []).find((x) => x.asset_id === Number(body.asset_id) && x.owner_customer_id === id)
      if (!a) fields.asset_id = 'Choose one of your saved vehicles or appliances.'
      else assetId = a.asset_id
    }
    if (Object.keys(fields).length) return fail(422, 'Some details need fixing.', fields)

    const r = {
      service_request_id: nextId(t.service_requests, 'service_request_id'), customer_id: id, asset_id: assetId,
      service_id: Number(body.service_id), slot_id: slot?.slot_id ?? null, status: 'open',
      request_type: slot ? 'direct' : 'posted', priority_level: body.priority_level,
      location_governorate: clean(body.location_governorate), location_district: clean(body.location_district),
      location_city: clean(body.location_city), location_street: clean(body.location_street),
      budget: blank(body.budget) ? null : money(body.budget), created_at: now(),
    }
    t.service_requests.push(r)
    addEvent(t, r, 'open', id)
    if (slot) {
      notify(t, slot.technician_id, 'booking_received', { service_request_id: r.service_request_id })
      if (!blank(body.company_id)) {
        notify(t, Number(body.company_id), 'booking_received', { service_request_id: r.service_request_id })
      }
    }
    save()
    return HttpResponse.json({ request: requestDetail(t, r, id) }, { status: 201 })
  }),

  // The customer's requests, or the technician's jobs (accepted bids and direct bookings).
  http.get('*/requests/mine', async ({ request }) => {
    await delay()
    const { error, t, id, user } = me(request)
    if (error) return error
    if (!['customer', 'technician'].includes(user.user_type)) return fail(403, 'Only customers and technicians have requests.')
    const mine = user.user_type === 'customer'
      ? t.service_requests.filter((r) => r.customer_id === id)
      : t.service_requests.filter((r) => technicianIdOf(t, r) === id)
    const requests = mine.map((r) => requestSummary(t, r)).sort((a, b) => b.created_at.localeCompare(a.created_at))
    return HttpResponse.json({ requests })
  }),

  // Technician functionality 4: posted requests still taking bids, with this technician's own bid.
  http.get('*/requests/open', async ({ request }) => {
    await delay()
    const { error, t, id } = me(request, 'technician')
    if (error) return error
    const requests = t.service_requests
      .filter((r) => r.status === 'open' && r.request_type === 'posted')
      .map((r) => {
        const mine = t.bids.find((b) => b.request_id === r.service_request_id && b.technician_id === id)
        return { ...requestSummary(t, r, { forOutsider: true }), my_bid: mine ?? null }
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
    return HttpResponse.json({ requests })
  }),

  // Customer functionality 6: one request and its progress.
  http.get('*/requests/:id', async ({ request, params }) => {
    await delay()
    const { error, t, id } = me(request)
    if (error) return error
    const r = findRequest(t, params)
    const biddable = r && r.status === 'open' && r.request_type === 'posted' && t.technicians.some((x) => x.user_id === id)
    // Staff read any request in full to monitor it (Support functionality 3, DECISIONS D-064).
    const staff = t.staff.some((s) => s.user_id === id)
    if (!r || (r.customer_id !== id && technicianIdOf(t, r) !== id && !biddable && !staff)) return fail(404, 'No request with that number.')
    return HttpResponse.json({ request: requestDetail(t, r, id, { staff }) })
  }),

  // The customer cancels a request that hasn't started. A held payment is refunded and the slot freed.
  http.patch('*/requests/:id', async ({ request, params }) => {
    await delay()
    const { error, t, id } = me(request, 'customer')
    if (error) return error
    const r = findRequest(t, params)
    if (!r || r.customer_id !== id) return fail(404, 'No request with that number.')
    const body = await request.json()
    if (body.status !== 'cancelled') return fail(422, 'A request can only be cancelled here.', { status: 'Only "cancelled" is allowed.' })
    if (!['open', 'assigned'].includes(r.status)) return fail(422, 'Work has started, so this request can no longer be cancelled. Contact support.')
    for (const b of t.bids) if (b.request_id === r.service_request_id && b.status === 'pending') b.status = 'rejected'
    const payment = paymentOf(t, r)
    if (payment?.status === 'pending' || payment?.status === 'held') { payment.status = 'refunded'; returnRedemption(t, payment) }
    r.slot_id = null
    r.status = 'cancelled'
    addEvent(t, r, 'cancelled', id)
    save()
    return HttpResponse.json({ request: requestDetail(t, r, id) })
  }),

  // Technician functionality 4: a bid on a posted request.
  http.post('*/requests/:id/bids', async ({ request, params }) => {
    await delay()
    const { error, t, id } = me(request, 'technician')
    if (error) return error
    const r = findRequest(t, params)
    if (!r || r.request_type !== 'posted') return fail(404, 'No request with that number.')
    if (r.status !== 'open') return fail(422, 'This request has stopped taking bids.')
    if (t.bids.some((b) => b.request_id === r.service_request_id && b.technician_id === id)) return fail(409, 'You already bid on this request.')
    const meTech = t.technicians.find((x) => x.user_id === id)
    if (!meTech?.is_active) return fail(422, 'Turn on "Taking new work" in your profile before bidding.')
    const body = await request.json()
    const fields = {}
    if (!BID_TYPES.includes(body.bid_type)) fields.bid_type = 'Choose a fixed or an hourly price.'
    if (!(Number(body.proposed_price) > 0)) fields.proposed_price = 'Enter a price above zero.'
    if (!(Number.isInteger(Number(body.estimated_minutes)) && Number(body.estimated_minutes) > 0)) fields.estimated_minutes = 'Enter how long the job takes, in whole minutes.'
    if (Object.keys(fields).length) return fail(422, 'Some details need fixing.', fields)
    const bid = {
      bid_id: nextId(t.bids, 'bid_id'), request_id: r.service_request_id, technician_id: id,
      estimated_minutes: Number(body.estimated_minutes), status: 'pending', bid_type: body.bid_type, proposed_price: money(body.proposed_price),
    }
    t.bids.push(bid)
    notify(t, r.customer_id, 'bid_received', { service_request_id: r.service_request_id, bid_id: bid.bid_id })
    save()
    return HttpResponse.json({ bid: bidView(t, bid) }, { status: 201 })
  }),

  // Customer functionality 5 (sp_accept_bid): one winner, the rest rejected, the request assigned.
  http.post('*/bids/:id/accept', async ({ request, params }) => {
    await delay()
    const { error, t, id } = me(request, 'customer')
    if (error) return error
    const bid = t.bids.find((b) => b.bid_id === Number(params.id))
    const r = bid && t.service_requests.find((x) => x.service_request_id === bid.request_id)
    if (!r || r.customer_id !== id) return fail(404, 'No bid with that number.')
    if (r.status !== 'open' || bid.status !== 'pending') return fail(422, 'This request already has a technician.')
    for (const b of t.bids) {
      if (b.request_id === r.service_request_id && b.status === 'pending') b.status = b.bid_id === bid.bid_id ? 'accepted' : 'rejected'
    }
    r.status = 'assigned'
    addEvent(t, r, 'assigned', id)
    notify(t, bid.technician_id, 'bid_accepted', { service_request_id: r.service_request_id, bid_id: bid.bid_id })
    save()
    return HttpResponse.json({ request: requestDetail(t, r, id) })
  }),

  // Customer functionality 7: pay the accepted price into escrow. It is released when the job completes.
  http.post('*/requests/:id/pay', async ({ request, params }) => {
    await delay()
    const { error, t, id } = me(request, 'customer')
    if (error) return error
    const r = findRequest(t, params)
    if (!r || r.customer_id !== id) return fail(404, 'No request with that number.')
    if (paymentOf(t, r)) return fail(409, 'This request is already paid.')
    if (r.status !== 'assigned') return fail(422, 'You can pay once a technician is assigned.')
    const body = await request.json()
    if (!ESCROW_METHODS.includes(body.method)) return fail(422, 'Choose card or wallet.', { method: 'Choose card or wallet.' })
    // A reward (D-075) lowers what the customer pays; the escrow amount stays the accepted bid, paid in full.
    const { redemption, message } = usableRedemption(t, id, body.redemption_id, 'services')
    if (message) return fail(422, message, { redemption_id: message })
    const ref = typeof body.reference_number === 'string' ? body.reference_number.trim() : ''
    const payment = {
      payment_id: nextId(t.payments, 'payment_id'), order_id: null, service_request_id: r.service_request_id, payer_user_id: id,
      payee_technician_id: technicianIdOf(t, r), payee_company_id: null, amount: acceptedBid(t, r).proposed_price,
      method: body.method, status: ref ? 'pending' : 'held', reference_number: ref || null, created_at: now(),
    }
    t.payments.push(payment)
    spendRedemption(redemption, payment)
    if (ref) {
      for (const s of t.staff) {
        if (t.users.some((u) => u.user_id === s.user_id && u.is_active)) {
          notify(t, s.user_id, 'payment_submitted', { payment_id: payment.payment_id, service_request_id: r.service_request_id })
        }
      }
    }
    save()
    return HttpResponse.json({ request: requestDetail(t, r, id) }, { status: 201 })
  }),

  // Technician functionality 5 (sp_respond_booking): take a direct booking at a price, or turn it down.
  http.post('*/requests/:id/accept', async ({ request, params }) => {
    await delay()
    const { error, t, id } = me(request, 'technician')
    if (error) return error
    const { error: notMine, r } = myJob(t, params, id)
    if (notMine) return notMine
    if (r.request_type !== 'direct' || r.status !== 'open') return fail(422, 'This booking has already been answered.')
    const body = await request.json()
    const fields = {}
    if (!(Number(body.proposed_price) > 0)) fields.proposed_price = 'Enter your price for the job.'
    if (!(Number.isInteger(Number(body.estimated_minutes)) && Number(body.estimated_minutes) > 0)) fields.estimated_minutes = 'Enter how long the job takes, in whole minutes.'
    if (Object.keys(fields).length) return fail(422, 'Some details need fixing.', fields)
    t.bids.push({
      bid_id: nextId(t.bids, 'bid_id'), request_id: r.service_request_id, technician_id: id,
      estimated_minutes: Number(body.estimated_minutes), status: 'accepted', bid_type: 'fixed', proposed_price: money(body.proposed_price),
    })
    r.status = 'assigned'
    addEvent(t, r, 'assigned', id)
    notify(t, r.customer_id, 'booking_accepted', { service_request_id: r.service_request_id })
    save()
    return HttpResponse.json({ request: requestDetail(t, r, id) })
  }),

  http.post('*/requests/:id/decline', async ({ request, params }) => {
    await delay()
    const { error, t, id } = me(request, 'technician')
    if (error) return error
    const { error: notMine, r } = myJob(t, params, id)
    if (notMine) return notMine
    if (r.request_type !== 'direct' || r.status !== 'open') return fail(422, 'This booking has already been answered.')
    // If the technician works for a company, auto-reassign to another active colleague (D-127).
    const tech = t.technicians.find((x) => x.user_id === id)
    if (tech?.company_id != null) {
      const gov = (r.location_governorate ?? '').toLowerCase()
      const colleagues = t.technicians
        .filter((x) => x.company_id === tech.company_id && x.user_id !== id && x.is_active && t.users.find((u) => u.user_id === x.user_id)?.is_active)
      const candidates = colleagues
        .flatMap((x) => {
          const u = t.users.find((y) => y.user_id === x.user_id)
          const sameGov = gov && (u?.address_governorate ?? '').toLowerCase() === gov ? 0 : 1
          return freeSlots(t, x.user_id).map((s) => ({ slot: s, sameGov }))
        })
        .sort((a, b) => a.sameGov - b.sameGov || a.slot.start_time.localeCompare(b.slot.start_time))
      let target = candidates[0]?.slot ?? null
      if (!target && colleagues.length > 0) {
        const bestColleague = [...colleagues].sort((a, b) => {
          const ua = t.users.find((u) => u.user_id === a.user_id)
          const ub = t.users.find((u) => u.user_id === b.user_id)
          const ga = gov && (ua?.address_governorate ?? '').toLowerCase() === gov ? 0 : 1
          const gb = gov && (ub?.address_governorate ?? '').toLowerCase() === gov ? 0 : 1
          return ga - gb || a.user_id - b.user_id
        })[0]
        const lastEnd = t.technician_slots
          .filter((s) => s.technician_id === bestColleague.user_id)
          .map((s) => new Date(s.end_time).getTime())
          .reduce((m, v) => Math.max(m, v), Date.now() + 2 * 3600_000)
        target = {
          slot_id: nextId(t.technician_slots, 'slot_id'),
          technician_id: bestColleague.user_id,
          start_time: new Date(lastEnd + 3600_000).toISOString(),
          end_time: new Date(lastEnd + 3 * 3600_000).toISOString(),
          is_blocked: false,
        }
        t.technician_slots.push(target)
      }
      if (target) {
        r.slot_id = target.slot_id
        notify(t, target.technician_id, 'booking_reassigned', { service_request_id: r.service_request_id, technician_id: target.technician_id })
        notify(t, tech.company_id, 'booking_reassigned', { service_request_id: r.service_request_id, technician_id: target.technician_id })
        save()
        return new HttpResponse(null, { status: 204 })
      }
    }
    r.slot_id = null
    r.status = 'cancelled'
    addEvent(t, r, 'cancelled', id)
    notify(t, r.customer_id, 'booking_declined', { service_request_id: r.service_request_id })
    save()
    return new HttpResponse(null, { status: 204 })
  }),

  // Technician functionality 6: start the job once it is paid; complete it once it is invoiced
  // (sp_complete_job releases the escrow and marks the invoice paid).
  http.patch('*/jobs/:id/status', async ({ request, params }) => {
    await delay()
    const { error, t, id } = me(request, 'technician')
    if (error) return error
    const { error: notMine, r } = myJob(t, params, id)
    if (notMine) return notMine
    const { status } = await request.json()
    const payment = paymentOf(t, r)
    if (status === 'in_progress') {
      if (r.status !== 'assigned') return fail(422, 'Only an assigned job can be started.')
      if (payment?.status !== 'held') return fail(422, "The customer hasn't paid into escrow yet. Start once they have.")
    } else if (status === 'completed') {
      if (r.status !== 'in_progress') return fail(422, 'Only a job in progress can be completed.')
      if (!invoiceOf(t, r)) return fail(422, 'Submit your invoice before completing the job.')
      payment.status = 'released'
      payBonus(t, payment) // the technician's company, if they have one, gets a waiting payout bonus (D-076)
      invoiceOf(t, r).status = 'paid'
      notify(t, r.customer_id, 'job_completed', { service_request_id: r.service_request_id })
      notify(t, id, 'payment_released', { service_request_id: r.service_request_id })
    } else {
      return fail(422, 'Choose in_progress or completed.', { status: 'Not a step a technician can take.' })
    }
    r.status = status
    addEvent(t, r, status, id)
    save()
    return HttpResponse.json({ request: requestDetail(t, r, id) })
  }),

  // Technician functionality 9: bill the job. The amount is what the customer holds in escrow.
  http.post('*/jobs/:id/invoice', async ({ request, params }) => {
    await delay()
    const { error, t, id } = me(request, 'technician')
    if (error) return error
    const { error: notMine, r } = myJob(t, params, id)
    if (notMine) return notMine
    if (invoiceOf(t, r)) return fail(409, 'This job is already invoiced.')
    if (r.status !== 'in_progress') return fail(422, 'You can invoice a job once you have started it.')
    t.invoices.push({
      invoice_id: nextId(t.invoices, 'invoice_id'), request_id: r.service_request_id, technician_id: id,
      amount: paymentOf(t, r).amount, status: 'submitted', submitted_at: now(),
    })
    save()
    return HttpResponse.json({ request: requestDetail(t, r, id) }, { status: 201 })
  }),

  // Customer functionality 8: rate the technician after a completed job. A review names exactly one
  // subject (report §5 item 16); only the technician-after-a-job review is drafted so far.
  http.post('*/reviews', async ({ request }) => {
    await delay()
    const { error, t, id } = me(request)
    if (error) return error
    const body = await request.json()
    const subjects = REVIEW_SUBJECTS.filter((k) => !blank(body[k]))
    if (subjects.length !== 1) return fail(422, 'A review is about exactly one thing.')
    const subject = subjects[0]
    if (!['technician_id', 'company_id', 'part_id'].includes(subject)) {
      return fail(422, 'Only a review of a technician, company, or part can be written.')
    }
    const rating = Number(body.rating)
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return fail(422, 'Choose a rating from 1 to 5.', { rating: 'Choose a rating from 1 to 5.' })

    if (subject === 'technician_id') {
      if (blank(body.service_request_id)) return fail(422, 'A technician review needs the service request id.')
      const r = t.service_requests.find((x) => x.service_request_id === Number(body.service_request_id))
      if (!r || r.customer_id !== id || technicianIdOf(t, r) !== Number(body.technician_id)) return fail(404, 'No job of yours with that technician.')
      if (r.status !== 'completed') return fail(422, 'You can review the technician once the job is completed.')
      if (t.reviews.some((v) => v.service_request_id === r.service_request_id && v.reviewer_id === id)) return fail(409, 'You already reviewed this job.')
      const review = {
        review_id: nextId(t.reviews, 'review_id'), reviewer_id: id, rating, comment: clean(body.comment), review_date: now(),
        customer_id: null, technician_id: Number(body.technician_id), company_id: null, part_id: null, service_id: null,
        service_request_id: r.service_request_id, order_id: null,
      }
      t.reviews.push(review)
      t.technicians.find((x) => x.user_id === review.technician_id).rating_cache = ratingOf(t, review.technician_id)
      refreshChallenges(t, id)
      awardBadges(t, id)
      awardBadges(t, review.technician_id)
      save()
      return HttpResponse.json({ review }, { status: 201 })
    }

    if (subject === 'company_id') {
      const cid = Number(body.company_id)
      if (!blank(body.order_id)) {
        const oid = Number(body.order_id)
        const order = t.orders.find((o) => o.order_id === oid && o.placed_by_user_id === id && o.company_id === cid)
        if (!order) return fail(404, 'No order of yours with that company.')
        if (order.status !== 'delivered') return fail(422, 'You can review the company once your order is delivered.')
        if (t.reviews.some((v) => v.order_id === oid && v.company_id === cid && v.reviewer_id === id)) return fail(409, 'You already reviewed this company for this order.')
        const review = {
          review_id: nextId(t.reviews, 'review_id'), reviewer_id: id, rating, comment: clean(body.comment), review_date: now(),
          customer_id: null, technician_id: null, company_id: cid, part_id: null, service_id: null,
          service_request_id: null, order_id: oid,
        }
        t.reviews.push(review)
        refreshChallenges(t, id)
        awardBadges(t, id)
        save()
        return HttpResponse.json({ review }, { status: 201 })
      }
      if (!blank(body.service_request_id)) {
        const rid = Number(body.service_request_id)
        const r = t.service_requests.find((x) => x.service_request_id === rid && x.customer_id === id)
        const tech = r && t.technicians.find((x) => x.user_id === technicianIdOf(t, r))
        if (!r || tech?.company_id !== cid) return fail(404, 'No job of yours with that company.')
        if (r.status !== 'completed') return fail(422, 'You can review the company once the job is completed.')
        if (t.reviews.some((v) => v.service_request_id === rid && v.company_id === cid && v.reviewer_id === id)) return fail(409, 'You already reviewed this company for this job.')
        const review = {
          review_id: nextId(t.reviews, 'review_id'), reviewer_id: id, rating, comment: clean(body.comment), review_date: now(),
          customer_id: null, technician_id: null, company_id: cid, part_id: null, service_id: null,
          service_request_id: rid, order_id: null,
        }
        t.reviews.push(review)
        refreshChallenges(t, id)
        awardBadges(t, id)
        save()
        return HttpResponse.json({ review }, { status: 201 })
      }
      return fail(422, 'Include the order or service request id for a company review.')
    }

    // part_id
    if (blank(body.order_id)) return fail(422, 'A part review needs the order id.')
    const oid = Number(body.order_id)
    const pid = Number(body.part_id)
    const order = t.orders.find((o) => o.order_id === oid && o.placed_by_user_id === id)
    if (!order || !t.order_items.some((i) => i.order_id === oid && i.part_id === pid)) return fail(404, 'That part was not in your order.')
    if (order.status !== 'delivered') return fail(422, 'You can review a part once your order is delivered.')
    if (t.reviews.some((v) => v.order_id === oid && v.part_id === pid && v.reviewer_id === id)) return fail(409, 'You already reviewed this part for this order.')
    const review = {
      review_id: nextId(t.reviews, 'review_id'), reviewer_id: id, rating, comment: clean(body.comment), review_date: now(),
      customer_id: null, technician_id: null, company_id: null, part_id: pid, service_id: null,
      service_request_id: null, order_id: oid,
    }
    t.reviews.push(review)
    refreshChallenges(t, id)
    awardBadges(t, id)
    save()
    return HttpResponse.json({ review }, { status: 201 })
  }),
]
