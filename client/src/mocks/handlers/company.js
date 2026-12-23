import { delay, http, HttpResponse } from 'msw'
import { notify } from '../notifications.js'
import { db, findBy, nextId, save } from '../db.js'
import { blank, clean, currentUserId, fail, trgmMatch } from './http.js'
import { bonusOf, payBonus, returnRedemption } from '../rewards.js'

// Fake Company endpoints (PLAN.md §4 "Company"). Shapes: docs/api/CONTRACT.md "Company".

const SELLS = ['supplier_only', 'both']
const EMPLOYS = ['technician_only', 'both']
const ORDER_STEPS = { placed: ['shipped', 'cancelled'], shipped: ['delivered'] } // DECISIONS D-035

// The signed-in company, or the error response to send instead.
function me(request, { needs } = {}) {
  const id = currentUserId(request)
  if (!id) return { error: fail(401, 'Your session has ended. Sign in again.') }
  const t = db()
  const company = t.companies.find((c) => c.user_id === id)
  if (!company) return { error: fail(403, 'Only company accounts can do this.') }
  if (needs === 'sells' && !SELLS.includes(company.company_type)) {
    return { error: fail(403, 'Only companies that sell spare parts have an inventory and orders.') }
  }
  if (needs === 'employs' && !EMPLOYS.includes(company.company_type)) {
    return { error: fail(403, 'Only companies that employ technicians can link them.') }
  }
  return { t, company, user: t.users.find((u) => u.user_id === id) }
}

const person = (t, id, { withPhone = false } = {}) => {
  const u = t.users.find((x) => x.user_id === id)
  return u && {
    user_id: u.user_id,
    user_type: u.user_type,
    first_name: u.first_name,
    last_name: u.last_name,
    ...(withPhone ? { phone_number: u.phone_number } : {}),
  }
}

const inventoryItem = (t, cp) => {
  const part = t.parts.find((p) => p.part_id === cp.part_id)
  return { ...part, unit_price: cp.unit_price, stock_qty: cp.stock_qty, reorder_level: cp.reorder_level, is_listed: cp.is_listed }
}

const orderView = (t, o) => {
  const p = t.payments.find((x) => x.order_id === o.order_id) ?? null
  return {
    ...o,
    // a payout bonus TechSync added to this order's payment (D-076), or 0
    bonus: p ? bonusOf(t, p) : 0,
    payment_status: p?.status ?? null,
    payment_method: p?.method ?? null,
    placed_by: person(t, o.placed_by_user_id, { withPhone: true }),
    items: t.order_items.filter((i) => i.order_id === o.order_id).map((i) => ({
      part_id: i.part_id, name: t.parts.find((pt) => pt.part_id === i.part_id).name, qty: i.qty, unit_price_at_order: i.unit_price_at_order,
    })),
  }
}

const technicianView = (t, tech) => {
  const u = t.users.find((x) => x.user_id === tech.user_id)
  return {
    user_id: u.user_id, first_name: u.first_name, last_name: u.last_name, email: u.email, phone_number: u.phone_number,
    address_governorate: u.address_governorate, is_verified: u.is_verified, is_active: tech.is_active, user_is_active: u.is_active, created_at: u.created_at,
    years_of_experience: tech.years_of_experience, rating_cache: tech.rating_cache,
    skills: t.technician_skills.filter((s) => s.technician_id === u.user_id).map((s) => s.skill),
  }
}

export function reassignCompanyTechnicianJobsMock(t, companyId, techId) {
  const nowIso = new Date().toISOString()
  let reassigned = 0
  let unassigned = 0
  const activeJobs = t.service_requests.filter((r) => {
    if (!['open', 'assigned', 'in_progress'].includes(r.status)) return false
    const slot = r.slot_id ? t.technician_slots.find((s) => s.slot_id === r.slot_id) : null
    const acc = t.bids.find((b) => b.request_id === r.service_request_id && b.status === 'accepted')
    return slot?.technician_id === techId || acc?.technician_id === techId
  })
  for (const job of activeJobs) {
    const gov = (job.location_governorate ?? '').toLowerCase()
    const colleagues = t.technicians
      .filter((x) => x.company_id === companyId && x.user_id !== techId && x.is_active && t.users.find((u) => u.user_id === x.user_id)?.is_active)
    const candidates = colleagues
      .flatMap((x) => {
        const u = t.users.find((y) => y.user_id === x.user_id)
        const sameGov = gov && (u?.address_governorate ?? '').toLowerCase() === gov ? 0 : 1
        return t.technician_slots
          .filter((s) => s.technician_id === x.user_id && !s.is_blocked && s.start_time > nowIso && !t.service_requests.some((r2) => r2.slot_id === s.slot_id))
          .map((s) => ({ slot: s, sameGov }))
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
      job.slot_id = target.slot_id
      job.request_type = 'direct'
      t.bids = t.bids.filter((b) => !(b.request_id === job.service_request_id && b.technician_id === target.technician_id && b.status !== 'accepted'))
      const acc = t.bids.find((b) => b.request_id === job.service_request_id && b.technician_id === techId && b.status === 'accepted')
      if (acc) acc.technician_id = target.technician_id
      for (const p of t.payments) {
        if (p.service_request_id === job.service_request_id && ['pending', 'held'].includes(p.status)) {
          p.payee_technician_id = target.technician_id
        }
      }
      for (const inv of t.invoices) {
        if (inv.request_id === job.service_request_id && inv.status !== 'paid') {
          inv.technician_id = target.technician_id
        }
      }
      notify(t, target.technician_id, 'booking_reassigned', { service_request_id: job.service_request_id, technician_id: target.technician_id })
      notify(t, companyId, 'booking_reassigned', { service_request_id: job.service_request_id, technician_id: target.technician_id })
      reassigned += 1
    } else {
      for (const p of t.payments) {
        if (p.service_request_id === job.service_request_id && ['pending', 'held'].includes(p.status)) {
          p.status = 'refunded'
          returnRedemption(t, p)
        }
      }
      t.invoices = t.invoices.filter((inv) => !(inv.request_id === job.service_request_id && inv.status !== 'paid'))
      job.slot_id = null
      job.request_type = 'posted'
      job.status = 'open'
      const acc = t.bids.find((b) => b.request_id === job.service_request_id && b.technician_id === techId && b.status === 'accepted')
      if (acc) acc.status = 'rejected'
      t.request_events.push({ event_id: nextId(t.request_events, 'event_id'), request_id: job.service_request_id, status: 'open', happened_at: nowIso, actor_user_id: companyId })
      notify(t, job.customer_id, 'booking_declined', { service_request_id: job.service_request_id })
      unassigned += 1
    }
  }
  return { reassigned, unassigned }
}

const companyView = (user, company) => {
  const { hashed_password: _hidden, ...u } = user
  return { ...u, ...company }
}

// Money as the server sends numeric(12,2): a number with at most two decimals.
const money = (v) => Math.round(Number(v) * 100) / 100
const count = (v) => Number(v)
const isCount = (v) => Number.isInteger(count(v)) && count(v) >= 0

function inventoryErrors(body, { partial = false } = {}) {
  const fields = {}
  const check = (key, ok, message) => { if ((!partial || key in body) && !ok) fields[key] = message }
  check('unit_price', !blank(body.unit_price) && Number(body.unit_price) > 0, 'Enter a price above zero.')
  check('stock_qty', !blank(body.stock_qty) && isCount(body.stock_qty), 'Enter a whole number, zero or more.')
  check('reorder_level', !blank(body.reorder_level) && isCount(body.reorder_level), 'Enter a whole number, zero or more.')
  return fields
}

export const companyHandlers = [
  http.get('*/companies', async ({ request }) => {
    await delay()
    const id = currentUserId(request)
    if (!id) return fail(401, 'Your session has ended. Sign in again.')
    const t = db()
    const url = new URL(request.url)
    const q = url.searchParams.get('q')?.trim()
    const gov = url.searchParams.get('governorate')?.trim()
    const nowIso = new Date().toISOString()
    const companies = t.companies
      .map((c) => {
        const u = t.users.find((x) => x.user_id === c.user_id)
        if (!u?.is_active) return null
        const techs = t.technicians.filter((x) => x.company_id === c.user_id && x.is_active && t.users.find((y) => y.user_id === x.user_id)?.is_active)
        const freeSlotsCount = techs.reduce((sum, tech) => sum + t.technician_slots.filter((s) => s.technician_id === tech.user_id && !s.is_blocked && s.start_time > nowIso && !t.service_requests.some((r) => r.slot_id === s.slot_id)).length, 0)
        const partsCount = t.company_parts.filter((cp) => cp.company_id === c.user_id && cp.is_listed && cp.stock_qty > 0).length
        const revs = t.reviews.filter((r) => r.company_id === c.user_id)
        const ratingAvg = revs.length ? Math.round((revs.reduce((s, r) => s + r.rating, 0) / revs.length) * 100) / 100 : null
        return {
          user_id: c.user_id, company_name: c.company_name, company_type: c.company_type, business_category: c.business_category,
          website: c.website, address_governorate: u.address_governorate, bio: u.bio, is_verified: u.is_verified, created_at: u.created_at,
          technician_count: techs.length, free_slots_count: freeSlotsCount, parts_count: partsCount, rating_avg: ratingAvg, review_count: revs.length,
        }
      })
      .filter(Boolean)
      .filter((c) => !q || trgmMatch(c.company_name, q) || trgmMatch(c.business_category, q))
      .filter((c) => !gov || c.address_governorate === gov)
      .sort((a, b) => (b.rating_avg ?? -1) - (a.rating_avg ?? -1) || b.technician_count - a.technician_count || a.company_name.localeCompare(b.company_name))
    return HttpResponse.json({ companies })
  }),

  http.get('*/companies/employers', async ({ request }) => {
    await delay()
    const id = currentUserId(request)
    if (!id) return fail(401, 'Your session has ended. Sign in again.')
    const t = db()
    const companies = t.companies
      .filter((c) => EMPLOYS.includes(c.company_type) && t.users.some((u) => u.user_id === c.user_id && u.is_active))
      .map((c) => {
        const u = t.users.find((x) => x.user_id === c.user_id)
        return {
          user_id: c.user_id,
          company_name: c.company_name,
          business_category: c.business_category,
          address_governorate: u?.address_governorate ?? null,
        }
      })
      .sort((a, b) => a.company_name.localeCompare(b.company_name))
    return HttpResponse.json({ companies })
  }),

  http.get('*/companies/me', async ({ request }) => {
    await delay()
    const { error, user, company } = me(request)
    if (error) return error
    return HttpResponse.json({ company: companyView(user, company) })
  }),

  http.put('*/companies/me', async ({ request }) => {
    await delay()
    const { error, t, user, company } = me(request)
    if (error) return error
    const body = await request.json()
    const fields = {}
    for (const key of ['company_name', 'company_type', 'registration_number', 'tax_number', 'owner_first_name', 'owner_last_name', 'first_name', 'last_name', 'phone_number']) {
      if (key in body && blank(body[key])) fields[key] = 'Required.'
    }
    if ('company_type' in body && !['technician_only', 'supplier_only', 'both'].includes(body.company_type)) {
      fields.company_type = 'Choose what your company does.'
    } else if ('company_type' in body) {
      if (!SELLS.includes(body.company_type) && t.orders.some((o) => o.company_id === company.user_id && ['placed', 'shipped'].includes(o.status))) {
        fields.company_type = 'Finish or cancel your open orders before switching away from selling parts.'
      } else if (!EMPLOYS.includes(body.company_type) && t.technicians.some((x) => x.company_id === company.user_id)) {
        fields.company_type = 'Unlink your technicians before switching away from employing technicians.'
      }
    }
    const others = t.companies.filter((c) => c.user_id !== company.user_id)
    for (const [key, message] of [
      ['company_name', 'A company with this name is already on TechSync.'],
      ['registration_number', 'This registration number is already registered.'],
      ['tax_number', 'This tax number is already registered.'],
      ['website', 'Another company already uses this website.'],
    ]) {
      if (!blank(body[key]) && findBy(others, key, body[key])) fields[key] ??= message
    }
    if (!blank(body.phone_number) && findBy(t.users.filter((u) => u.user_id !== user.user_id), 'phone_number', body.phone_number)) {
      fields.phone_number ??= 'An account already uses this phone number.'
    }
    if (Object.keys(fields).length) return fail(422, 'Some details need fixing.', fields)

    for (const key of ['company_name', 'company_type', 'registration_number', 'tax_number', 'website', 'business_category', 'owner_first_name', 'owner_last_name']) {
      if (key in body) company[key] = clean(body[key])
    }
    for (const key of ['first_name', 'last_name', 'phone_number', 'address_governorate', 'address_district', 'address_city', 'address_street', 'bio']) {
      if (key in body) user[key] = clean(body[key])
    }
    user.updated_at = new Date().toISOString()
    save()
    return HttpResponse.json({ company: companyView(user, company) })
  }),

  http.get('*/companies/me/inventory', async ({ request }) => {
    await delay()
    const { error, t, company } = me(request, { needs: 'sells' })
    if (error) return error
    const items = t.company_parts.filter((cp) => cp.company_id === company.user_id).map((cp) => inventoryItem(t, cp))
    return HttpResponse.json({ items })
  }),

  // One part's price, stock, reorder level or listing (Company functionality 4).
  http.put('*/companies/me/inventory', async ({ request }) => {
    await delay()
    const { error, t, company } = me(request, { needs: 'sells' })
    if (error) return error
    const body = await request.json()
    const row = t.company_parts.find((cp) => cp.company_id === company.user_id && cp.part_id === Number(body.part_id))
    if (!row) return fail(404, "That part isn't in your inventory.")
    const fields = inventoryErrors(body, { partial: true })
    if (Object.keys(fields).length) return fail(422, 'Some values need fixing.', fields)
    if ('unit_price' in body) row.unit_price = money(body.unit_price)
    if ('stock_qty' in body) row.stock_qty = count(body.stock_qty)
    if ('reorder_level' in body) row.reorder_level = count(body.reorder_level)
    if ('is_listed' in body) row.is_listed = Boolean(body.is_listed)
    save()
    return HttpResponse.json({ item: inventoryItem(t, row) })
  }),

  // A new part in the catalog (Company functionality 3). Parts are shared between companies, so a part
  // with the same brand and model number is reused and only the company's own row is added.
  http.post('*/companies/me/parts', async ({ request }) => {
    await delay()
    const { error, t, company } = me(request, { needs: 'sells' })
    if (error) return error
    const body = await request.json()
    const fields = inventoryErrors(body)
    if (blank(body.name)) fields.name = 'Enter the part name.'
    if (!blank(body.weight_grams) && !(Number.isInteger(Number(body.weight_grams)) && Number(body.weight_grams) > 0)) {
      fields.weight_grams = 'Enter the weight in whole grams.'
    }
    if (Object.keys(fields).length) return fail(422, 'Some values need fixing.', fields)

    let part = !blank(body.brand) && !blank(body.model_number)
      ? t.parts.find((p) => findBy([p], 'brand', body.brand) && findBy([p], 'model_number', body.model_number))
      : null
    if (part && t.company_parts.some((cp) => cp.company_id === company.user_id && cp.part_id === part.part_id)) {
      return fail(409, 'This part is already in your inventory.', { model_number: 'You already list this brand and model number. Edit it in the inventory instead.' })
    }
    if (!part) {
      part = {
        part_id: nextId(t.parts, 'part_id'), name: body.name.trim(), colour: clean(body.colour),
        weight_grams: blank(body.weight_grams) ? null : Number(body.weight_grams), brand: clean(body.brand), model_number: clean(body.model_number),
      }
      t.parts.push(part)
    }
    const row = {
      company_id: company.user_id, part_id: part.part_id, unit_price: money(body.unit_price),
      stock_qty: count(body.stock_qty), reorder_level: count(body.reorder_level), is_listed: body.is_listed ?? true,
    }
    t.company_parts.push(row)
    save()
    return HttpResponse.json({ item: inventoryItem(t, row) }, { status: 201 })
  }),

  http.get('*/companies/me/orders', async ({ request }) => {
    await delay()
    const { error, t, company } = me(request, { needs: 'sells' })
    if (error) return error
    const orders = t.orders.filter((o) => o.company_id === company.user_id)
      .sort((a, b) => b.order_date.localeCompare(a.order_date))
      .map((o) => orderView(t, o))
    return HttpResponse.json({ orders })
  }),

  // Moves an order along placed -> shipped -> delivered, or cancels a placed one (D-035).
  http.patch('*/companies/me/orders/:id', async ({ request, params }) => {
    await delay()
    const { error, t, company } = me(request, { needs: 'sells' })
    if (error) return error
    const order = t.orders.find((o) => o.order_id === Number(params.id) && o.company_id === company.user_id)
    if (!order) return fail(404, "That order isn't one of yours.")
    const { status } = await request.json()
    if (!(ORDER_STEPS[order.status] ?? []).includes(status)) {
      return fail(422, `A ${order.status} order can't be marked ${status}.`)
    }
    if ((status === 'shipped' || status === 'delivered') && t.payments.some((p) => p.order_id === order.order_id && p.status === 'pending')) {
      return fail(422, 'This order’s payment is still waiting for staff approval.')
    }
    order.status = status
    // The order's payment follows it: released on delivery, refunded on cancellation (DECISIONS D-047, D-116).
    const payment = t.payments.find((p) => p.order_id === order.order_id && (p.status === 'pending' || p.status === 'held'))
    if (payment && payment.status === 'held' && status === 'delivered') { payment.status = 'released'; payBonus(t, payment) }
    if (payment && status === 'cancelled') { payment.status = 'refunded'; returnRedemption(t, payment) }
    // sp_place_order took the stock when the order was placed; a cancelled order puts it back.
    if (status === 'cancelled') {
      for (const line of t.order_items.filter((i) => i.order_id === order.order_id)) {
        const row = t.company_parts.find((cp) => cp.company_id === line.company_id && cp.part_id === line.part_id)
        if (row) row.stock_qty += line.qty
      }
    }
    const notifKind = status === 'shipped' ? 'order_shipped' : status === 'delivered' ? 'order_delivered' : status === 'cancelled' ? 'order_cancelled' : null
    if (notifKind) notify(t, order.placed_by_user_id, notifKind, { order_id: order.order_id })
    save()
    return HttpResponse.json({ order: orderView(t, order) })
  }),

  // Service requests assigned to the company's technicians (D-127).
  http.get('*/companies/me/requests', async ({ request }) => {
    await delay()
    const { error, t, company } = me(request, { needs: 'employs' })
    if (error) return error
    const techIds = new Set(t.technicians.filter((x) => x.company_id === company.user_id).map((x) => x.user_id))
    const requests = t.service_requests
      .map((r) => {
        const accepted = t.bids.find((b) => b.request_id === r.service_request_id && b.status === 'accepted')
        const slot = r.slot_id ? t.technician_slots.find((s) => s.slot_id === r.slot_id) : null
        const tid = accepted?.technician_id ?? slot?.technician_id ?? null
        if (!tid || !techIds.has(tid)) return null
        const s = t.services.find((x) => x.service_id === r.service_id)
        const cu = t.users.find((x) => x.user_id === r.customer_id)
        const tu = t.users.find((x) => x.user_id === tid)
        return {
          service_request_id: r.service_request_id, status: r.status, request_type: r.request_type,
          priority_level: r.priority_level, location_governorate: r.location_governorate,
          location_street: r.location_street, budget: r.budget, created_at: r.created_at,
          service_name: s?.name ?? 'Service',
          customer: cu && { user_id: cu.user_id, user_type: cu.user_type, first_name: cu.first_name, last_name: cu.last_name, phone_number: cu.phone_number },
          technician: tu && { user_id: tu.user_id, user_type: tu.user_type, first_name: tu.first_name, last_name: tu.last_name, address_governorate: tu.address_governorate },
          slot: slot && { slot_id: slot.slot_id, start_time: slot.start_time, end_time: slot.end_time },
          accepted_price: accepted?.proposed_price ?? null,
          payment_status: t.payments.filter((p) => p.service_request_id === r.service_request_id).sort((a, b) => b.payment_id - a.payment_id)[0]?.status ?? null,
          events: t.request_events
            .filter((e) => e.request_id === r.service_request_id)
            .sort((a, b) => a.happened_at.localeCompare(b.happened_at) || a.event_id - b.event_id)
            .map((e) => ({ status: e.status, happened_at: e.happened_at })),
        }
      })
      .filter(Boolean)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.service_request_id - a.service_request_id)
    return HttpResponse.json({ requests })
  }),

  // Linked technicians and the requests waiting for an answer (Company functionality C2, D-031).
  http.get('*/companies/me/technicians', async ({ request }) => {
    await delay()
    const { error, t, company } = me(request, { needs: 'employs' })
    if (error) return error
    const mine = (key) => t.technicians.filter((x) => x[key] === company.user_id).map((x) => technicianView(t, x))
    return HttpResponse.json({ members: mine('company_id'), requests: mine('pending_company_id') })
  }),

  http.post('*/companies/me/technicians', async ({ request }) => {
    await delay()
    const { error, t, company } = me(request, { needs: 'employs' })
    if (error) return error
    const { technician_id, decision } = await request.json()
    const tech = t.technicians.find((x) => x.user_id === Number(technician_id) && x.pending_company_id === company.user_id)
    if (!tech) return fail(404, 'This technician has no request waiting for you.')
    if (!['accept', 'decline'].includes(decision)) return fail(422, 'Choose accept or decline.')
    const techUser = t.users.find((u) => u.user_id === tech.user_id)
    if (decision === 'accept' && !techUser?.is_active) {
      return fail(409, 'This technician account is deactivated and cannot be accepted.')
    }
    if (decision === 'accept') tech.company_id = company.user_id
    tech.pending_company_id = null
    notify(t, tech.user_id, decision === 'accept' ? 'company_request_accepted' : 'company_request_declined', { company_id: company.user_id, company_name: company.company_name })
    save()
    return HttpResponse.json({ technician: technicianView(t, tech), decision })
  }),

  http.delete('*/companies/me/technicians/:id', async ({ request, params }) => {
    await delay()
    const { error, t, company } = me(request, { needs: 'employs' })
    if (error) return error
    const techId = Number(params.id)
    const tech = t.technicians.find((x) => x.user_id === techId && x.company_id === company.user_id)
    if (!tech) return fail(404, 'That technician does not work for your company.')
    const { reassigned, unassigned } = reassignCompanyTechnicianJobsMock(t, company.user_id, techId)
    tech.company_id = null
    notify(t, techId, 'removed_from_company', { company_id: company.user_id, company_name: company.company_name })
    save()
    return HttpResponse.json({ reassigned, unassigned })
  }),

  // Reviews about the company, its technicians and the parts it sells (Company functionality C4).
  http.get('*/companies/me/reviews', async ({ request }) => {
    await delay()
    const { error, t, company } = me(request)
    if (error) return error
    const sells = SELLS.includes(company.company_type)
    const employs = EMPLOYS.includes(company.company_type)
    const techIds = new Set(employs ? t.technicians.filter((x) => x.company_id === company.user_id).map((x) => x.user_id) : [])
    const partIds = new Set(sells ? t.company_parts.filter((cp) => cp.company_id === company.user_id).map((cp) => cp.part_id) : [])
    const subjectOf = (r) => {
      if (r.company_id === company.user_id) return { type: 'company', id: company.user_id, name: company.company_name }
      if (techIds.has(r.technician_id)) {
        const u = t.users.find((x) => x.user_id === r.technician_id)
        return { type: 'technician', id: u.user_id, name: `${u.first_name} ${u.last_name}` }
      }
      if (partIds.has(r.part_id)) {
        const ord = r.order_id != null ? t.orders.find((o) => o.order_id === r.order_id) : null
        if (r.order_id == null || ord?.company_id === company.user_id) {
          return { type: 'part', id: r.part_id, name: t.parts.find((p) => p.part_id === r.part_id).name }
        }
      }
      return null
    }
    const reviews = t.reviews.map((r) => ({ r, subject: subjectOf(r) })).filter((x) => x.subject)
      .sort((a, b) => b.r.review_date.localeCompare(a.r.review_date))
      .map(({ r, subject }) => ({
        review_id: r.review_id, rating: r.rating, comment: r.comment, review_date: r.review_date, order_id: r.order_id,
        reviewer: person(t, r.reviewer_id), subject,
      }))
    return HttpResponse.json({ reviews })
  }),

  // Sales from shipped and delivered orders, the last six calendar months (Company functionality 7).
  http.get('*/companies/me/sales', async ({ request }) => {
    await delay()
    const { error, t, company } = me(request, { needs: 'sells' })
    if (error) return error
    const now = new Date()
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1))
      return d.toISOString().slice(0, 7)
    })
    const sold = t.orders.filter((o) => o.company_id === company.user_id && ['shipped', 'delivered'].includes(o.status) && months.includes(o.order_date.slice(0, 7)))
    const byMonth = months.map((month) => {
      const inMonth = sold.filter((o) => o.order_date.startsWith(month))
      return { month, revenue: money(inMonth.reduce((s, o) => s + o.total_price, 0)), orders: inMonth.length }
    })
    const lines = t.order_items.filter((i) => sold.some((o) => o.order_id === i.order_id))
    const byPart = new Map()
    for (const i of lines) {
      const row = byPart.get(i.part_id) ?? { part_id: i.part_id, name: t.parts.find((p) => p.part_id === i.part_id).name, qty: 0, revenue: 0 }
      row.qty += i.qty
      row.revenue = money(row.revenue + i.qty * i.unit_price_at_order)
      byPart.set(i.part_id, row)
    }
    const top_parts = [...byPart.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5)
    return HttpResponse.json({ months: byMonth, top_parts })
  }),

  http.get('*/companies/:id', async ({ request, params }) => {
    await delay()
    const uid = currentUserId(request)
    if (!uid) return fail(401, 'Your session has ended. Sign in again.')
    const t = db()
    const cid = Number(params.id)
    const comp = t.companies.find((c) => c.user_id === cid)
    const u = comp && t.users.find((x) => x.user_id === cid && x.is_active)
    if (!comp || !u) return fail(404, 'No company with that id.')
    const nowIso = new Date().toISOString()
    const reviews = t.reviews
      .filter((r) => r.company_id === cid)
      .sort((a, b) => b.review_date.localeCompare(a.review_date))
      .map((r) => ({ review_id: r.review_id, rating: r.rating, comment: r.comment, review_date: r.review_date, reviewer: person(t, r.reviewer_id) }))
    const ratingAvg = reviews.length ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 100) / 100 : null
    const technicians = t.technicians
      .filter((x) => x.company_id === cid && x.is_active && t.users.find((y) => y.user_id === x.user_id)?.is_active)
      .map((x) => {
        const tu = t.users.find((y) => y.user_id === x.user_id)
        const nextSlot = t.technician_slots
          .filter((s) => s.technician_id === x.user_id && !s.is_blocked && s.start_time > nowIso && !t.service_requests.some((r) => r.slot_id === s.slot_id))
          .sort((a, b) => a.start_time.localeCompare(b.start_time))[0]?.start_time ?? null
        return {
          user_id: tu.user_id, first_name: tu.first_name, last_name: tu.last_name, address_governorate: tu.address_governorate,
          is_verified: tu.is_verified, years_of_experience: x.years_of_experience, rating_cache: x.rating_cache,
          skills: t.technician_skills.filter((s) => s.technician_id === x.user_id).map((s) => s.skill),
          next_free_slot: nextSlot,
        }
      })
    const parts = t.company_parts
      .filter((cp) => cp.company_id === cid && cp.is_listed)
      .map((cp) => {
        const p = t.parts.find((x) => x.part_id === cp.part_id)
        return { part_id: p.part_id, name: p.name, brand: p.brand, model_number: p.model_number, unit_price: cp.unit_price, stock_qty: cp.stock_qty }
      })
    return HttpResponse.json({
      company: {
        user_id: comp.user_id, company_name: comp.company_name, company_type: comp.company_type, business_category: comp.business_category,
        website: comp.website, first_name: u.first_name, last_name: u.last_name, address_governorate: u.address_governorate,
        address_city: u.address_city, bio: u.bio, is_verified: u.is_verified, created_at: u.created_at,
        rating_avg: ratingAvg, review_count: reviews.length,
      },
      technicians,
      parts,
      reviews,
    })
  }),
]
