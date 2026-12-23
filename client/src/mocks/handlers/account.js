import { delay, http, HttpResponse } from 'msw'
import { db, findBy, publicUser, save } from '../db.js'
import { blank, clean, currentUserId, fail, hash } from './http.js'
import { serviceOf } from './jobs.js'
import { discountOf } from '../rewards.js'

// Fake account endpoints (PLAN.md §4 Auth, Customer and Common; DECISIONS D-047, D-073): the profile of customers,
// technicians and staff (PUT /me), everyone's password (PUT /me/password), and for customers and technicians their
// payments and orders history (GET /payments/mine, GET /orders/mine). Shapes: docs/api/CONTRACT.md "Account".

const PROFILE_FIELDS = ['first_name', 'last_name', 'phone_number', 'address_governorate', 'address_district', 'address_city', 'address_street', 'bio']
const LANGUAGES = ['en', 'ar']

function me(request) {
  const id = currentUserId(request)
  if (!id) return { error: fail(401, 'Your session has ended. Sign in again.') }
  const t = db()
  return { t, id, user: t.users.find((u) => u.user_id === id) }
}

const person = (t, id) => {
  const u = t.users.find((x) => x.user_id === id)
  return u ? { user_id: u.user_id, user_type: u.user_type, first_name: u.first_name, last_name: u.last_name } : null
}

// An order as its buyer sees it: the seller's name, the lines, and the payment that settles it.
export function buyerOrder(t, o) {
  const payment = t.payments.find((p) => p.order_id === o.order_id)
  return {
    ...o,
    company: { user_id: o.company_id, company_name: t.companies.find((c) => c.user_id === o.company_id).company_name },
    items: t.order_items.filter((i) => i.order_id === o.order_id).map((i) => ({
      part_id: i.part_id, name: t.parts.find((p) => p.part_id === i.part_id).name, qty: i.qty, unit_price_at_order: i.unit_price_at_order,
    })),
    payment: payment ? { payment_id: payment.payment_id, method: payment.method, status: payment.status, reference_number: payment.reference_number ?? null, discount: discountOf(t, payment) } : null,
  }
}

export const accountHandlers = [
  // Customer functionality 10, Technician 11, Admin 1, Support 8 (D-073): the person's own details (users row).
  // Email stays as signed up. Companies edit the same columns with PUT /companies/me.
  http.put('*/me', async ({ request }) => {
    await delay()
    const { error, t, id, user } = me(request)
    if (error) return error
    if (user.user_type === 'company') return fail(403, 'Company accounts change their details on the company profile.')
    const body = await request.json()
    const fields = {}
    for (const key of ['first_name', 'last_name', 'phone_number']) if (key in body && blank(body[key])) fields[key] = 'Required.'
    if (!blank(body.phone_number) && findBy(t.users.filter((u) => u.user_id !== id), 'phone_number', body.phone_number)) {
      fields.phone_number ??= 'An account already uses this phone number.'
    }
    if ('preferred_language' in body && (user.user_type !== 'customer' || !LANGUAGES.includes(body.preferred_language))) {
      fields.preferred_language = 'Choose English or Arabic.'
    }
    if (Object.keys(fields).length) return fail(422, 'Some details need fixing.', fields)
    for (const key of PROFILE_FIELDS) if (key in body) user[key] = clean(body[key])
    if ('preferred_language' in body) t.customers.find((c) => c.user_id === id).preferred_language = body.preferred_language
    user.updated_at = new Date().toISOString()
    save()
    return HttpResponse.json({ user: publicUser(id) })
  }),

  // sp_change_password: the current password is checked, then only the new hash is stored (report §5 item 23).
  http.put('*/me/password', async ({ request }) => {
    await delay()
    const { error, user } = me(request)
    if (error) return error
    const { current_password: current, new_password: next } = await request.json()
    const fields = {}
    // Seed accounts have no hash (any password signs them in, D-033), so any current password is accepted for them.
    if (blank(current) || (user.hashed_password !== null && user.hashed_password !== (await hash(current)))) fields.current_password = "That isn't your current password."
    if (blank(next) || String(next).length < 8) fields.new_password = 'Use at least 8 characters.'
    else if (next === current) fields.new_password = 'Choose a password you are not using now.'
    if (Object.keys(fields).length) return fail(422, 'The password was not changed.', fields)
    user.hashed_password = await hash(next)
    user.updated_at = new Date().toISOString()
    save()
    return new HttpResponse(null, { status: 204 })
  }),

  // Customer functionality 9 (history and invoices); for a technician also the money paid to them.
  http.get('*/payments/mine', async ({ request }) => {
    await delay()
    const { error, t, id, user } = me(request)
    if (error) return error
    if (!['customer', 'technician'].includes(user.user_type)) return fail(403, 'Only customers and technicians have payments here.')
    const payments = t.payments
      .filter((p) => p.payer_user_id === id || p.payee_technician_id === id)
      .map((p) => {
        const r = p.service_request_id && t.service_requests.find((x) => x.service_request_id === p.service_request_id)
        const o = p.order_id && t.orders.find((x) => x.order_id === p.order_id)
        const invoice = r ? t.invoices.find((i) => i.request_id === r.service_request_id) ?? null : null
        return {
          ...p,
          discount: discountOf(t, p),
          direction: p.payer_user_id === id ? 'out' : 'in',
          subject: r
            ? { type: 'request', id: r.service_request_id, name: serviceOf(t, r.service_id).name, counterpart: person(t, p.payer_user_id === id ? p.payee_technician_id : p.payer_user_id) }
            : { type: 'order', id: o.order_id, name: t.companies.find((c) => c.user_id === o.company_id).company_name, counterpart: null },
          invoice: invoice && { invoice_id: invoice.invoice_id, amount: invoice.amount, status: invoice.status, submitted_at: invoice.submitted_at },
        }
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
    return HttpResponse.json({ payments })
  }),

  // Customer functionality 9, Technician 8: orders the signed-in person placed, newest first.
  http.get('*/orders/mine', async ({ request }) => {
    await delay()
    const { error, t, id, user } = me(request)
    if (error) return error
    if (!['customer', 'technician'].includes(user.user_type)) return fail(403, 'Only customers and technicians place orders.')
    const orders = t.orders
      .filter((o) => o.placed_by_user_id === id)
      .sort((a, b) => b.order_date.localeCompare(a.order_date))
      .map((o) => buyerOrder(t, o))
    return HttpResponse.json({ orders })
  }),
]
