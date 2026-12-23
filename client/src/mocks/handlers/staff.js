import { delay, http, HttpResponse } from 'msw'
import { awardBadges } from '../badges.js'
import { db, findBy, nextId, publicUser, save } from '../db.js'
import { notify } from '../notifications.js'
import { blank, clean, currentUserId, fail, hash } from './http.js'
import { requestSummary } from './jobs.js'
import { bonusOf, discountOf, returnRedemption } from '../rewards.js'

// Fake Staff and Support endpoints (PLAN.md §4 "Staff", "Support"; one staff account does both, D-059).
// Shapes: docs/api/CONTRACT.md "Staff". Statuses: report §3.12.2.

export function staffMe(request) {
  const id = currentUserId(request)
  if (!id) return { error: fail(401, 'Your session has ended. Sign in again.') }
  const t = db()
  if (!t.staff.some((s) => s.user_id === id)) return { error: fail(403, 'Only staff can do this.') }
  return { t, id }
}

// A person as lists show them: company accounts by their company name.
export function person(t, id) {
  const u = t.users.find((x) => x.user_id === id)
  if (!u) return null
  const company = u.user_type === 'company' ? t.companies.find((c) => c.user_id === id) : null
  return { user_id: u.user_id, user_type: u.user_type, first_name: u.first_name, last_name: u.last_name, company_name: company?.company_name ?? null }
}

const sum = (xs) => xs.reduce((s, x) => s + x, 0)

function listRow(t, u) {
  const out = publicUser(u.user_id)
  if (u.user_type === 'technician') {
    const tech = t.technicians.find((x) => x.user_id === u.user_id)
    out.rating_cache = tech.rating_cache
    out.company_name = tech.company_id ? t.companies.find((c) => c.user_id === tech.company_id).company_name : null
  }
  if (u.user_type === 'staff') {
    const s = t.staff.find((x) => x.user_id === u.user_id)
    out.privilege = s.privilege
    out.department_shift = s.department_shift
  }
  return out
}

// Everything support needs to help one account (Support functionality 4).
function detail(t, id) {
  const u = t.users.find((x) => x.user_id === id)
  const user = listRow(t, u)
  const extra = {}
  if (u.user_type === 'technician') {
    const tech = t.technicians.find((x) => x.user_id === id)
    extra.years_of_experience = tech.years_of_experience
    extra.skills = t.technician_skills.filter((s) => s.technician_id === id).map((s) => s.skill)
    extra.qualifications = t.technician_qualifications.filter((q) => q.technician_id === id).map((q) => q.qualification)
    extra.jobs_done = t.service_requests.filter((r) => r.status === 'completed' && t.bids.some((b) => b.request_id === r.service_request_id && b.status === 'accepted' && b.technician_id === id)).length
    extra.earned = sum(t.payments.filter((p) => p.payee_technician_id === id && p.status === 'released').map((p) => p.amount))
  }
  if (u.user_type === 'company') {
    const c = t.companies.find((x) => x.user_id === id)
    Object.assign(extra, { registration_number: c.registration_number, tax_number: c.tax_number, website: c.website, business_category: c.business_category })
    extra.orders_sold = t.orders.filter((o) => o.company_id === id && o.status !== 'cancelled').length
    extra.technicians = t.technicians.filter((x) => x.company_id === id).length
    extra.earned = sum(t.payments.filter((p) => p.payee_company_id === id && p.status === 'released').map((p) => p.amount))
  }
  if (u.user_type === 'customer') {
    extra.requests = t.service_requests.filter((r) => r.customer_id === id).length
  }
  const ledger = t.points_ledger.filter((l) => l.user_id === id)
  const lifetime = sum(ledger.filter((l) => l.delta > 0).map((l) => l.delta))
  const tier = [...t.tiers].sort((a, b) => a.min_lifetime_points - b.min_lifetime_points).filter((x) => lifetime >= x.min_lifetime_points).at(-1)
  return {
    user: { ...user, ...extra },
    activity: {
      orders_placed: t.orders.filter((o) => o.placed_by_user_id === id).length,
      paid: sum(t.payments.filter((p) => p.payer_user_id === id && p.status !== 'refunded').map((p) => p.amount)),
      reviews_written: t.reviews.filter((r) => r.reviewer_id === id).length,
      tickets: t.support_tickets.filter((x) => x.author_user_id === id).length,
      points: sum(ledger.map((l) => l.delta)),
      tier: ledger.length ? (tier?.tier_name ?? null) : null,
    },
    history: t.staff_manages_user.filter((m) => m.user_id === id).sort((a, b) => b.changed_at.localeCompare(a.changed_at))
      .map((m) => ({ ...m, staff: person(t, m.staff_id) })),
  }
}

function disputeView(t, d) {
  const p = d.payment_id ? t.payments.find((x) => x.payment_id === d.payment_id) : null
  const requestId = d.request_id ?? p?.service_request_id ?? null
  const req = requestId ? t.service_requests.find((r) => r.service_request_id === requestId) : null
  const order = p?.order_id ? t.orders.find((o) => o.order_id === p.order_id) : null
  return {
    ...d,
    raised_by: person(t, d.raised_by),
    payment: p && { payment_id: p.payment_id, amount: p.amount, method: p.method, status: p.status, created_at: p.created_at, payee: person(t, p.payee_technician_id ?? p.payee_company_id) },
    request: req && {
      service_request_id: req.service_request_id, status: req.status,
      service: t.services.find((s) => s.service_id === req.service_id).name,
      events: t.request_events.filter((e) => e.request_id === req.service_request_id).map(({ status, happened_at }) => ({ status, happened_at })),
    },
    order: order && { order_id: order.order_id, status: order.status, order_date: order.order_date, company: person(t, order.company_id) },
  }
}

// The dispute a request is in: one naming the request, or one over its payment. The newest if there are several.
function disputeOf(t, r) {
  const paid = new Set(t.payments.filter((p) => p.service_request_id === r.service_request_id).map((p) => p.payment_id))
  const d = t.disputes.filter((x) => x.request_id === r.service_request_id || paid.has(x.payment_id)).at(-1)
  return d ? { dispute_id: d.dispute_id, status: d.status } : null
}

// A payment as the staff payments page shows it (Admin functionality 6, DECISIONS D-066).
function paymentView(t, p) {
  const req = p.service_request_id ? t.service_requests.find((r) => r.service_request_id === p.service_request_id) : null
  const order = p.order_id ? t.orders.find((o) => o.order_id === p.order_id) : null
  const d = t.disputes.filter((x) => x.payment_id === p.payment_id || (req && x.request_id === req.service_request_id)).at(-1)
  return {
    ...p,
    discount: discountOf(t, p),
    bonus: bonusOf(t, p),
    payer: person(t, p.payer_user_id),
    payee: person(t, p.payee_technician_id ?? p.payee_company_id),
    request: req && { service_request_id: req.service_request_id, status: req.status, service: t.services.find((s) => s.service_id === req.service_id).name },
    order: order && { order_id: order.order_id, status: order.status },
    dispute: d ? { dispute_id: d.dispute_id, status: d.status } : null,
  }
}

const ticketView = (t, x) => ({ ...x, author: person(t, x.author_user_id), assigned_to: x.assigned_staff_id ? person(t, x.assigned_staff_id) : null })

const DISPUTE_NEXT = { open: ['investigating', 'resolved', 'rejected'], investigating: ['resolved', 'rejected'] }
const TICKET_NEXT = { open: ['in_progress', 'resolved', 'closed'], in_progress: ['resolved', 'closed'], resolved: ['closed'] }

export const staffHandlers = [
  http.get('*/staff/users', async ({ request }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    const url = new URL(request.url)
    const type = url.searchParams.get('type')
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase()
    const users = t.users
      .filter((u) => !type || u.user_type === type)
      .map((u) => listRow(t, u))
      .filter((u) => !q || [u.first_name, u.last_name, u.email, u.phone_number, u.company_name].some((v) => v?.toLowerCase().includes(q)))
    return HttpResponse.json({ users })
  }),

  http.get('*/support/users/:id', async ({ request, params }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    const id = Number(params.id)
    if (!t.users.some((u) => u.user_id === id)) return fail(404, 'There is no account with that number.')
    return HttpResponse.json(detail(t, id))
  }),

  http.patch('*/staff/users/:id', async ({ request, params }) => {
    await delay()
    const { t, id: me, error } = staffMe(request)
    if (error) return error
    const id = Number(params.id)
    const u = t.users.find((x) => x.user_id === id)
    if (!u) return fail(404, 'There is no account with that number.')
    const meStaff = t.staff.find((s) => s.user_id === me)
    if (u.user_type === 'staff' && meStaff?.role !== 'admin') {
      return fail(403, 'Only admins can modify staff accounts.')
    }
    const body = await request.json()
    const actions = []
    let newlyVerified = false
    if (typeof body.is_active === 'boolean' && body.is_active !== u.is_active) {
      if (id === me && !body.is_active) return fail(422, 'You can’t disable your own account.')
      u.is_active = body.is_active
      actions.push(body.is_active ? 'reactivated' : 'deactivated')
    }
    if (typeof body.is_verified === 'boolean' && body.is_verified !== u.is_verified) {
      u.is_verified = body.is_verified
      actions.push(body.is_verified ? 'verified' : 'unverified')
      if (body.is_verified) newlyVerified = true
    }
    const now = new Date().toISOString()
    if (actions.length) u.updated_at = now
    actions.forEach((action) => t.staff_manages_user.push({ staff_id: me, user_id: id, action, changed_at: now }))
    if (newlyVerified && u.user_type !== 'staff') awardBadges(t, id, now)
    save()
    return HttpResponse.json(detail(t, id))
  }),

  // Admin functionality 2: only admins create/delete staff accounts (admin or support, D-116).
  http.post('*/staff/admins', async ({ request }) => {
    await delay()
    const { t, id: meId, error } = staffMe(request)
    if (error) return error
    const meStaff = t.staff.find((s) => s.user_id === meId)
    if (meStaff?.role !== 'admin') return fail(403, 'Only admins can manage staff accounts.')
    const b = await request.json()
    const fields = {}
    for (const [k, label] of [['first_name', 'a first name'], ['last_name', 'a last name'], ['email', 'an email'], ['phone_number', 'a phone number']]) {
      if (blank(b[k])) fields[k] = `Enter ${label}.`
    }
    if (!b.password || b.password.length < 8) fields.password = 'Use at least 8 characters.'
    const role = typeof b.is_admin === 'boolean'
      ? (b.is_admin ? 'admin' : 'support')
      : (b.role == null || b.role === '' ? 'admin' : String(b.role).trim())
    if (!['admin', 'support'].includes(role)) fields.role = 'Pick admin or support.'
    if (Object.keys(fields).length) return fail(422, 'Check the highlighted fields.', fields)
    const email = clean(b.email).toLowerCase()
    if (findBy(t.users, 'email', email)) return fail(409, 'An account already uses this email.', { email: 'An account already uses this email.' })
    if (findBy(t.users, 'phone_number', b.phone_number)) return fail(409, 'An account already uses this phone number.', { phone_number: 'An account already uses this phone number.' })
    const id = nextId(t.users, 'user_id')
    const now = new Date().toISOString()
    t.users.push({
      user_id: id, user_type: 'staff', email, phone_number: clean(b.phone_number), hashed_password: await hash(b.password),
      first_name: clean(b.first_name), last_name: clean(b.last_name), address_governorate: null, address_district: null, address_city: null,
      address_street: null, bio: null, is_verified: true, is_active: true, created_at: now, updated_at: now,
    })
    t.staff.push({ user_id: id, role, privilege: role === 'admin' ? 'full' : 'standard', department_shift: clean(b.department_shift) })
    save()
    return HttpResponse.json({ user: listRow(t, t.users.find((u) => u.user_id === id)) }, { status: 201 })
  }),

  http.delete('*/staff/admins/:id', async ({ request, params }) => {
    await delay()
    const { t, id: meId, error } = staffMe(request)
    if (error) return error
    const meStaff = t.staff.find((s) => s.user_id === meId)
    if (meStaff?.role !== 'admin') return fail(403, 'Only admins can manage staff accounts.')
    const targetId = Number(params.id)
    if (targetId === meId) return fail(422, 'You can’t delete your own account.')
    const uIdx = t.users.findIndex((u) => u.user_id === targetId && u.user_type === 'staff')
    if (uIdx < 0) return fail(404, 'There is no staff account with that number.')
    t.users.splice(uIdx, 1)
    t.staff = t.staff.filter((s) => s.user_id !== targetId)
    save()
    return new HttpResponse(null, { status: 204 })
  }),

  // Admin functionality 6: every payment, newest first, with who paid whom for what (DECISIONS D-066).
  http.get('*/staff/payments', async ({ request }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    const payments = [...t.payments].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.payment_id - a.payment_id).map((p) => paymentView(t, p))
    return HttpResponse.json({ payments })
  }),

  // Platform receiving accounts stored on the oldest active admin's staff row (D-122).
  http.get('*/payments/accounts', async ({ request }) => {
    await delay()
    const id = currentUserId(request)
    if (!id) return fail(401, 'Your session has ended. Sign in again.')
    const t = db()
    const meUser = t.users.find((u) => u.user_id === id)
    const admins = t.staff
      .filter((s) => s.role === 'admin')
      .map((s) => ({ s, u: t.users.find((u) => u.user_id === s.user_id) }))
      .filter((x) => x.u?.is_active)
      .sort((a, b) => a.u.created_at.localeCompare(b.u.created_at) || a.u.user_id - b.u.user_id)
    const owner = admins[0]?.s ?? null
    return HttpResponse.json({
      accounts: {
        bank_label: owner?.receiving_bank_label || 'TechSync Bank Account (CIB Egypt)',
        bank_account: owner?.receiving_bank_account || 'EG38 0010 0123 0000 0010 0045 8921 0',
        wallet_label: owner?.receiving_wallet_label || 'TechSync Vodafone Cash / Wallet',
        wallet_number: owner?.receiving_wallet_number || '0100 912 5083',
      },
      owner_admin_id: owner?.user_id ?? null,
      can_edit: Boolean(owner && meUser?.user_type === 'staff' && owner.user_id === id),
    })
  }),

  http.put('*/staff/payment-accounts', async ({ request }) => {
    await delay()
    const { t, id, error } = staffMe(request)
    if (error) return error
    const admins = t.staff
      .filter((s) => s.role === 'admin')
      .map((s) => ({ s, u: t.users.find((u) => u.user_id === s.user_id) }))
      .filter((x) => x.u?.is_active)
      .sort((a, b) => a.u.created_at.localeCompare(b.u.created_at) || a.u.user_id - b.u.user_id)
    const owner = admins[0]?.s ?? null
    if (!owner || owner.user_id !== id) {
      return fail(403, 'Only the oldest active admin can edit the platform payment accounts.')
    }
    const b = await request.json()
    const fields = {}
    for (const [k, label] of [
      ['bank_label', 'a bank account label'],
      ['bank_account', 'a bank account or IBAN'],
      ['wallet_label', 'a wallet label'],
      ['wallet_number', 'a wallet phone number'],
    ]) {
      if (blank(b[k])) fields[k] = `Enter ${label}.`
    }
    if (Object.keys(fields).length) return fail(422, 'Check the highlighted fields.', fields)
    owner.receiving_bank_label = clean(b.bank_label)
    owner.receiving_bank_account = clean(b.bank_account)
    owner.receiving_wallet_label = clean(b.wallet_label)
    owner.receiving_wallet_number = clean(b.wallet_number)
    save()
    return HttpResponse.json({
      accounts: {
        bank_label: owner.receiving_bank_label,
        bank_account: owner.receiving_bank_account,
        wallet_label: owner.receiving_wallet_label,
        wallet_number: owner.receiving_wallet_number,
      },
      owner_admin_id: owner.user_id,
      can_edit: true,
    })
  }),

  // Staff approves or rejects a pending bank/wallet transfer payment (D-116).
  http.patch('*/staff/payments/:id', async ({ request, params }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    const p = t.payments.find((x) => x.payment_id === Number(params.id))
    if (!p) return fail(404, 'There is no payment with that number.')
    if (p.status !== 'pending') return fail(409, 'Only pending payments can be approved or rejected.')
    const { action } = await request.json().catch(() => ({}))
    if (!['approve', 'reject'].includes(action)) return fail(422, 'Choose approve or reject.', { action: 'Choose approve or reject.' })
    p.status = action === 'approve' ? 'held' : 'refunded'
    if (action === 'reject') {
      for (const r of t.redemptions) {
        if (r.payment_id === p.payment_id) { r.status = 'pending'; r.payment_id = null }
      }
      if (p.order_id != null) {
        const order = t.orders.find((o) => o.order_id === p.order_id)
        if (order && order.status === 'placed') {
          order.status = 'cancelled'
          for (const line of t.order_items.filter((i) => i.order_id === order.order_id)) {
            const row = t.company_parts.find((cp) => cp.company_id === line.company_id && cp.part_id === line.part_id)
            if (row) row.stock_qty += line.qty
          }
        }
      }
    }
    notify(t, p.payer_user_id, action === 'approve' ? 'payment_approved' : 'payment_rejected', {
      payment_id: p.payment_id,
      ...(p.service_request_id ? { service_request_id: p.service_request_id } : {}),
      ...(p.order_id ? { order_id: p.order_id } : {}),
    })
    save()
    return HttpResponse.json({ payment: paymentView(t, p) })
  }),

  http.post('*/disputes', async ({ request }) => {
    await delay()
    const id = currentUserId(request)
    if (!id) return fail(401, 'Your session has ended. Sign in again.')
    const t = db()
    const user = t.users.find((u) => u.user_id === id)
    if (!user || !['customer', 'technician'].includes(user.user_type)) return fail(403, 'Only customers and technicians can open a dispute.')
    const body = await request.json()
    let paymentId = !blank(body.payment_id) ? Number(body.payment_id) : null
    let requestId = !blank(body.request_id) ? Number(body.request_id) : null
    if (!paymentId && !requestId) return fail(422, 'Choose a payment or service request to dispute.')
    if (paymentId) {
      const p = t.payments.find((x) => x.payment_id === paymentId)
      if (!p || (p.payer_user_id !== id && p.payee_technician_id !== id)) return fail(404, 'No payment of yours with that number.')
      if (!requestId && p.service_request_id) requestId = p.service_request_id
    }
    if (requestId) {
      const r = t.service_requests.find((x) => x.service_request_id === requestId)
      const acc = r && t.bids.find((b) => b.request_id === r.service_request_id && b.status === 'accepted')
      const slot = r?.slot_id ? t.technician_slots.find((s) => s.slot_id === r.slot_id) : null
      const techId = acc?.technician_id ?? slot?.technician_id ?? null
      if (!r || (r.customer_id !== id && techId !== id)) return fail(404, 'No request of yours with that number.')
      if (!paymentId) {
        const p = t.payments.filter((x) => x.service_request_id === r.service_request_id).sort((a, b) => b.payment_id - a.payment_id)[0]
        if (p) paymentId = p.payment_id
      }
    }
    if (t.disputes.some((d) => ['open', 'investigating'].includes(d.status) && ((paymentId && d.payment_id === paymentId) || (requestId && d.request_id === requestId)))) {
      return fail(409, 'There is already an open dispute for this item.')
    }
    const dispute = { dispute_id: nextId(t.disputes, 'dispute_id'), payment_id: paymentId, request_id: requestId, raised_by: id, status: 'open', resolution: null, resolved_at: null }
    t.disputes.push(dispute)
    for (const s of t.staff) {
      if (t.users.some((u) => u.user_id === s.user_id && u.is_active)) notify(t, s.user_id, 'dispute_opened', { dispute_id: dispute.dispute_id })
    }
    save()
    return HttpResponse.json({ dispute: disputeView(t, dispute) }, { status: 201 })
  }),

  http.get('*/staff/disputes', async ({ request }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    return HttpResponse.json({ disputes: t.disputes.map((d) => disputeView(t, d)) })
  }),

  http.patch('*/staff/disputes/:id', async ({ request, params }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    const d = t.disputes.find((x) => x.dispute_id === Number(params.id))
    if (!d) return fail(404, 'There is no dispute with that number.')
    const { status, resolution, payment_action: paymentAction = 'none' } = await request.json()
    if (!['none', 'refund', 'release'].includes(paymentAction)) return fail(422, 'Choose none, refund, or release for payment_action.')
    if (!(DISPUTE_NEXT[d.status] ?? []).includes(status)) return fail(422, `A dispute that is ${d.status.replace('_', ' ')} can’t become ${String(status).replace('_', ' ')}.`)
    if (['resolved', 'rejected'].includes(status)) {
      if (blank(resolution)) return fail(422, 'Write what was decided.', { resolution: 'Write what was decided.' })
      if (paymentAction !== 'none') {
        const p = d.payment_id
          ? t.payments.find((x) => x.payment_id === d.payment_id)
          : t.payments.filter((x) => x.service_request_id === d.request_id && ['pending', 'held'].includes(x.status)).sort((a, b) => b.payment_id - a.payment_id)[0]
        if (p && paymentAction === 'refund' && ['pending', 'held'].includes(p.status)) {
          p.status = 'refunded'
          returnRedemption(t, p)
          if (p.order_id != null) {
            const ord = t.orders.find((o) => o.order_id === p.order_id && ['placed', 'shipped'].includes(o.status))
            if (ord) {
              ord.status = 'cancelled'
              for (const line of t.order_items.filter((i) => i.order_id === ord.order_id)) {
                const cp = t.company_parts.find((x) => x.company_id === line.company_id && x.part_id === line.part_id)
                if (cp) cp.stock_qty += line.qty
              }
            }
          }
        } else if (p && paymentAction === 'release' && p.status === 'held') {
          p.status = 'released'
        }
      }
      d.resolution = clean(resolution)
      d.resolved_at = new Date().toISOString()
    }
    d.status = status
    notify(t, d.raised_by, 'dispute_updated', { dispute_id: d.dispute_id, status })
    save()
    return HttpResponse.json({ dispute: disputeView(t, d) })
  }),

  http.get('*/tickets/mine', async ({ request }) => {
    await delay()
    const id = currentUserId(request)
    if (!id) return fail(401, 'Your session has ended. Sign in again.')
    const t = db()
    const tickets = t.support_tickets
      .filter((x) => x.author_user_id === id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.ticket_id - a.ticket_id)
      .map((x) => ticketView(t, x))
    return HttpResponse.json({ tickets })
  }),

  http.post('*/tickets', async ({ request }) => {
    await delay()
    const id = currentUserId(request)
    if (!id) return fail(401, 'Your session has ended. Sign in again.')
    const t = db()
    const u = t.users.find((x) => x.user_id === id)
    const b = await request.json()
    const kind = blank(b.ticket_kind) ? 'support' : String(b.ticket_kind).trim()
    const fields = {}
    if (!['support', 'complaint'].includes(kind)) fields.ticket_kind = 'Choose question (support) or complaint.'
    if (blank(b.subject)) fields.subject = 'Enter a short subject.'
    else if (String(b.subject).trim().length > 160) fields.subject = 'Keep the subject under 160 characters.'
    if (blank(b.body)) fields.body = 'Describe the issue or question.'
    else if (String(b.body).trim().length > 2000) fields.body = 'Keep the description under 2,000 characters.'
    if (Object.keys(fields).length) return fail(422, 'Check the highlighted fields.', fields)
    const isEscalated = u?.user_type === 'staff'
    const ticket = {
      ticket_id: nextId(t.support_tickets, 'ticket_id'),
      author_user_id: id,
      assigned_staff_id: null,
      ticket_kind: kind,
      subject: clean(b.subject),
      body: clean(b.body),
      status: 'open',
      is_escalated: isEscalated,
      created_at: new Date().toISOString(),
      closed_at: null,
    }
    t.support_tickets.push(ticket)
    for (const s of t.staff) {
      if (s.user_id === id) continue
      if (isEscalated && s.role !== 'admin') continue
      if (t.users.some((x) => x.user_id === s.user_id && x.is_active)) {
        notify(t, s.user_id, 'ticket_submitted', { ticket_id: ticket.ticket_id, subject: ticket.subject })
      }
    }
    save()
    return HttpResponse.json({ ticket: ticketView(t, ticket) }, { status: 201 })
  }),

  // Support functionality 3: every service request, newest first, to monitor the job loop (DECISIONS D-064).
  http.get('*/support/requests', async ({ request }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    const requests = [...t.service_requests]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((r) => ({ ...requestSummary(t, r), dispute: disputeOf(t, r) }))
    return HttpResponse.json({ requests })
  }),

  http.get('*/support/tickets', async ({ request }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    return HttpResponse.json({ tickets: [...t.support_tickets].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((x) => ticketView(t, x)) })
  }),

  // Support functionalities 2 and 5: take a ticket, move it on, escalate it to an admin.
  http.patch('*/support/tickets/:id', async ({ request, params }) => {
    await delay()
    const { t, id: me, error } = staffMe(request)
    if (error) return error
    const x = t.support_tickets.find((row) => row.ticket_id === Number(params.id))
    if (!x) return fail(404, 'There is no ticket with that number.')
    const body = await request.json()
    const prevStatus = x.status
    const prevEscalated = x.is_escalated
    if (body.status !== undefined) {
      if (!(TICKET_NEXT[x.status] ?? []).includes(body.status)) return fail(422, `A ticket that is ${x.status.replace('_', ' ')} can’t become ${String(body.status).replace('_', ' ')}.`)
      x.status = body.status
      if (['resolved', 'closed'].includes(body.status)) x.closed_at ??= new Date().toISOString()
      if (body.status === 'in_progress') x.assigned_staff_id ??= me
    }
    if (body.assign_to_me) x.assigned_staff_id = me
    if (typeof body.is_escalated === 'boolean') {
      if (['resolved', 'closed'].includes(x.status)) return fail(422, 'This ticket is finished, so it can’t be escalated.')
      x.is_escalated = body.is_escalated
    }
    if (x.status !== prevStatus && x.author_user_id !== me) notify(t, x.author_user_id, 'ticket_updated', { ticket_id: x.ticket_id, status: x.status })
    if (x.is_escalated && !prevEscalated && x.author_user_id !== me) notify(t, x.author_user_id, 'ticket_escalated', { ticket_id: x.ticket_id, status: x.status })
    save()
    return HttpResponse.json({ ticket: ticketView(t, x) })
  }),
]
