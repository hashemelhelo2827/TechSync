import { delay, http, HttpResponse } from 'msw'
import { db, findBy, nextId, publicUser, save } from '../db.js'
import { notify } from '../notifications.js'
import { blank, clean, currentUserId, fail, hash } from './http.js'

// Fake POST /auth/register, /auth/login, /auth/logout and GET /auth/me (PLAN.md §4).
// Shapes and rules: docs/api/CONTRACT.md, "Auth".

// Not a real token: the fake API only needs to know who is asking (http.js currentUserId reads it back).
const tokenFor = (id) => `mock.${id}`



export const authHandlers = [
  http.post('*/auth/login', async ({ request }) => {
    await delay()
    const { email, password } = await request.json()
    const user = findBy(db().users, 'email', email)
    const ok = user && !blank(password) && (user.hashed_password === null || user.hashed_password === (await hash(password)))
    if (!ok) return fail(401, "That email and password don't match an account.")
    if (!user.is_active) return fail(403, 'This account is disabled. Contact TechSync support to reopen it.')
    return HttpResponse.json({ token: tokenFor(user.user_id), user: publicUser(user.user_id) })
  }),

  http.get('*/auth/me', async ({ request }) => {
    await delay()
    const id = currentUserId(request)
    if (!id) return fail(401, 'Your session has ended. Sign in again.')
    return HttpResponse.json({ user: publicUser(id) })
  }),

  http.post('*/auth/logout', async () => {
    await delay()
    return new HttpResponse(null, { status: 204 })
  }),

  http.post('*/auth/register', async ({ request }) => {
    await delay()
    const body = await request.json()
    const t = db()
    const role = body.user_type

    if (!['customer', 'technician', 'company'].includes(role)) {
      return fail(422, 'Choose a customer, technician or company account. Staff accounts are created by an admin.')
    }
    const missing = ['first_name', 'last_name', 'email', 'phone_number', 'password'].filter((k) => blank(body[k]))
    if (role === 'company') {
      missing.push(...['company_name', 'company_type', 'owner_first_name', 'owner_last_name', 'registration_number', 'tax_number'].filter((k) => blank(body[k])))
    }
    if (missing.length) return fail(422, 'Some required details are missing.', Object.fromEntries(missing.map((k) => [k, 'Required.'])))

    // UNIQUE columns: users.email, users.phone_number (report §3.12 row 1) and the company's keys (row 5).
    const taken = {}
    if (findBy(t.users, 'email', body.email)) taken.email = 'An account already uses this email. Sign in instead.'
    if (findBy(t.users, 'phone_number', body.phone_number)) taken.phone_number = 'An account already uses this phone number.'
    if (role === 'company') {
      if (findBy(t.companies, 'company_name', body.company_name)) taken.company_name = 'A company with this name is already on TechSync.'
      if (findBy(t.companies, 'registration_number', body.registration_number)) taken.registration_number = 'This registration number is already registered.'
      if (findBy(t.companies, 'tax_number', body.tax_number)) taken.tax_number = 'This tax number is already registered.'
      if (!blank(body.website) && findBy(t.companies, 'website', body.website)) taken.website = 'Another company already uses this website.'
    }
    if (Object.keys(taken).length) return fail(409, 'Some details already belong to another account.', taken)

    // D-031: the named company must exist and employ technicians; it becomes a request, not a link.
    let pendingCompanyId = null
    if (role === 'technician' && !blank(body.pending_company_name)) {
      const company = findBy(t.companies, 'company_name', body.pending_company_name)
      const companyActive = company && t.users.some((u) => u.user_id === company.user_id && u.is_active)
      if (!company || !companyActive || company.company_type === 'supplier_only') {
        return fail(422, "We couldn't find that company.", {
          pending_company_name: `No company called "${body.pending_company_name.trim()}" employs technicians on TechSync. Check the name, or leave it empty.`,
        })
      }
      pendingCompanyId = company.user_id
    }

    const now = new Date().toISOString()
    const id = nextId(t.users, 'user_id')
    t.users.push({
      user_id: id, user_type: role, email: body.email.trim(), phone_number: body.phone_number.trim(),
      hashed_password: await hash(body.password), first_name: body.first_name.trim(), last_name: body.last_name.trim(),
      address_governorate: null, address_district: null, address_city: null, address_street: null, bio: null,
      is_verified: false, is_active: true, created_at: now, updated_at: now,
    })
    if (role === 'customer') t.customers.push({ user_id: id, preferred_language: 'en' })
    if (role === 'technician') {
      t.technicians.push({
        user_id: id, years_of_experience: Number(body.years_of_experience) || 0, is_active: true,
        company_id: null, pending_company_id: pendingCompanyId, rating_cache: null,
      })
      for (const skill of body.skills ?? []) t.technician_skills.push({ technician_id: id, skill })
      for (const qualification of body.qualifications ?? []) t.technician_qualifications.push({ technician_id: id, qualification })
      if (pendingCompanyId != null) {
        const techName = `${body.first_name.trim()} ${body.last_name.trim()}`.trim() || 'A technician'
        notify(t, pendingCompanyId, 'technician_join_requested', { technician_id: id, technician_name: techName })
      }
    }
    if (role === 'company') {
      t.companies.push({
        user_id: id, company_name: body.company_name.trim(), registration_number: body.registration_number.trim(),
        tax_number: body.tax_number.trim(), website: clean(body.website), business_category: clean(body.business_category),
        company_type: body.company_type, owner_first_name: body.owner_first_name.trim(), owner_last_name: body.owner_last_name.trim(),
      })
    }
    save()
    return HttpResponse.json({ token: tokenFor(id), user: publicUser(id) }, { status: 201 })
  }),
]
