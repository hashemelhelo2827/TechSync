import { delay, http, HttpResponse } from 'msw'
import { nextId, save } from '../db.js'
import { blank, clean, fail } from './http.js'
import { staffMe } from './staff.js'

// Fake staff endpoints for catalog reference tables (categories, services, parts)
// and gamification configuration tables (tiers, point_rules) — mirrors
// server/src/services/staffCatalog.service.js (D-113).

const ACCOUNT_ROLES = ['customer', 'technician', 'company', 'staff']
const int = (v) => (typeof v === 'number' ? v : blank(v) ? NaN : Number(v))
const whole = (v, min, max) => Number.isInteger(v) && v >= min && v <= max
const validPrice = (raw, n) =>
  !blank(raw) &&
  /^\d+(?:\.\d{1,2})?$/.test(String(raw).trim()) &&
  Number.isFinite(n) &&
  n >= 0 &&
  n <= 1_000_000
const plainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

const catView = (t, c) => ({
  ...c,
  service_count: t.services.filter((s) => s.category_id === c.category_id).length,
})

const svcView = (t, s) => {
  const cat = t.categories.find((c) => c.category_id === s.category_id)
  return {
    ...s,
    category_name: cat?.name ?? '',
    default_duration_minutes: cat?.default_duration_minutes ?? 0,
  }
}

const partView = (t, p) => ({
  ...p,
  listing_count: t.company_parts.filter((cp) => cp.part_id === p.part_id).length,
})

export const staffCatalogHandlers = [
  // --- categories ---
  http.get('*/staff/categories', async ({ request }) => {
    await delay(100)
    const { t, error } = staffMe(request)
    if (error) return error
    const categories = [...t.categories]
      .sort((a, b) => a.name.localeCompare(b.name) || a.category_id - b.category_id)
      .map((c) => catView(t, c))
    return HttpResponse.json({ categories })
  }),

  http.post('*/staff/categories', async ({ request }) => {
    await delay(120)
    const { t, error } = staffMe(request)
    if (error) return error
    const body = await request.json().catch(() => ({}))
    const fields = {}
    const name = clean(body.name)
    const default_duration_minutes = int(body.default_duration_minutes)
    if (!name) fields.name = 'Give the category a name.'
    else if (name.length > 80) fields.name = 'Keep the name to 80 characters.'
    else if (t.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) fields.name = 'Another category already has this name.'
    if (!whole(default_duration_minutes, 1, 10_000)) fields.default_duration_minutes = 'Enter whole minutes from 1 to 10,000.'
    if (Object.keys(fields).length) return fail(422, 'Check the highlighted fields.', fields)
    const category = { category_id: nextId(t.categories, 'category_id'), name, default_duration_minutes }
    t.categories.push(category)
    save()
    return HttpResponse.json({ category: catView(t, category) }, { status: 201 })
  }),

  http.patch('*/staff/categories/:id', async ({ request, params }) => {
    await delay(120)
    const { t, error } = staffMe(request)
    if (error) return error
    const current = t.categories.find((c) => c.category_id === Number(params.id))
    if (!current) return fail(404, 'There is no category with that number.')
    const body = { ...current, ...(await request.json().catch(() => ({}))) }
    const fields = {}
    const name = clean(body.name)
    const default_duration_minutes = int(body.default_duration_minutes)
    if (!name) fields.name = 'Give the category a name.'
    else if (name.length > 80) fields.name = 'Keep the name to 80 characters.'
    else if (t.categories.some((c) => c.name.toLowerCase() === name.toLowerCase() && c.category_id !== current.category_id)) fields.name = 'Another category already has this name.'
    if (!whole(default_duration_minutes, 1, 10_000)) fields.default_duration_minutes = 'Enter whole minutes from 1 to 10,000.'
    if (Object.keys(fields).length) return fail(422, 'Check the highlighted fields.', fields)
    Object.assign(current, { name, default_duration_minutes })
    save()
    return HttpResponse.json({ category: catView(t, current) })
  }),

  http.delete('*/staff/categories/:id', async ({ request, params }) => {
    await delay(120)
    const { t, error } = staffMe(request)
    if (error) return error
    const idx = t.categories.findIndex((c) => c.category_id === Number(params.id))
    if (idx < 0) return fail(404, 'There is no category with that number.')
    if (t.services.some((s) => s.category_id === t.categories[idx].category_id)) {
      return fail(409, 'Move or remove the services in this category before deleting it.')
    }
    t.categories.splice(idx, 1)
    save()
    return new HttpResponse(null, { status: 204 })
  }),

  // --- services ---
  http.get('*/staff/services', async ({ request }) => {
    await delay(100)
    const { t, error } = staffMe(request)
    if (error) return error
    const services = [...t.services]
      .map((s) => svcView(t, s))
      .sort((a, b) => a.category_name.localeCompare(b.category_name) || a.name.localeCompare(b.name))
    return HttpResponse.json({ services })
  }),

  http.post('*/staff/services', async ({ request }) => {
    await delay(120)
    const { t, error } = staffMe(request)
    if (error) return error
    const body = await request.json().catch(() => ({}))
    const fields = {}
    const category_id = int(body.category_id)
    const name = clean(body.name)
    const base_price = Number(body.base_price)
    const estimated_duration_minutes = blank(body.estimated_duration_minutes) ? null : int(body.estimated_duration_minutes)
    if (!whole(category_id, 1, 32_767) || !t.categories.some((c) => c.category_id === category_id)) fields.category_id = 'Pick a category.'
    if (!name) fields.name = 'Give the service a name.'
    else if (name.length > 100) fields.name = 'Keep the name to 100 characters.'
    if (!validPrice(body.base_price, base_price)) {
      fields.base_price = 'Enter a price from 0 with at most two decimals.'
    }
    if (estimated_duration_minutes !== null && !whole(estimated_duration_minutes, 1, 10_000)) {
      fields.estimated_duration_minutes = 'Leave blank or enter whole minutes from 1 to 10,000.'
    }
    if (Object.keys(fields).length) return fail(422, 'Check the highlighted fields.', fields)
    const service = { service_id: nextId(t.services, 'service_id'), category_id, name, base_price, estimated_duration_minutes }
    t.services.push(service)
    save()
    return HttpResponse.json({ service: svcView(t, service) }, { status: 201 })
  }),

  http.patch('*/staff/services/:id', async ({ request, params }) => {
    await delay(120)
    const { t, error } = staffMe(request)
    if (error) return error
    const current = t.services.find((s) => s.service_id === Number(params.id))
    if (!current) return fail(404, 'There is no service with that number.')
    const body = { ...current, ...(await request.json().catch(() => ({}))) }
    const fields = {}
    const category_id = int(body.category_id)
    const name = clean(body.name)
    const base_price = Number(body.base_price)
    const estimated_duration_minutes = blank(body.estimated_duration_minutes) ? null : int(body.estimated_duration_minutes)
    if (!whole(category_id, 1, 32_767) || !t.categories.some((c) => c.category_id === category_id)) fields.category_id = 'Pick a category.'
    if (!name) fields.name = 'Give the service a name.'
    else if (name.length > 100) fields.name = 'Keep the name to 100 characters.'
    if (!validPrice(body.base_price, base_price)) {
      fields.base_price = 'Enter a price from 0 with at most two decimals.'
    }
    if (estimated_duration_minutes !== null && !whole(estimated_duration_minutes, 1, 10_000)) {
      fields.estimated_duration_minutes = 'Leave blank or enter whole minutes from 1 to 10,000.'
    }
    if (Object.keys(fields).length) return fail(422, 'Check the highlighted fields.', fields)
    Object.assign(current, { category_id, name, base_price, estimated_duration_minutes })
    save()
    return HttpResponse.json({ service: svcView(t, current) })
  }),

  http.delete('*/staff/services/:id', async ({ request, params }) => {
    await delay(120)
    const { t, error } = staffMe(request)
    if (error) return error
    const idx = t.services.findIndex((s) => s.service_id === Number(params.id))
    if (idx < 0) return fail(404, 'There is no service with that number.')
    const id = t.services[idx].service_id
    if (t.service_requests.some((r) => r.service_id === id)) return fail(409, 'This service has service requests and cannot be deleted.')
    if (t.reviews.some((r) => r.service_id === id)) return fail(409, 'This service has reviews and cannot be deleted.')
    t.services.splice(idx, 1)
    save()
    return new HttpResponse(null, { status: 204 })
  }),

  // --- parts ---
  http.get('*/staff/parts', async ({ request }) => {
    await delay(100)
    const { t, error } = staffMe(request)
    if (error) return error
    const parts = [...t.parts]
      .sort((a, b) => a.name.localeCompare(b.name) || a.part_id - b.part_id)
      .map((p) => partView(t, p))
    return HttpResponse.json({ parts })
  }),

  http.post('*/staff/parts', async ({ request }) => {
    await delay(120)
    const { t, error } = staffMe(request)
    if (error) return error
    const body = await request.json().catch(() => ({}))
    const fields = {}
    const name = clean(body.name)
    const colour = clean(body.colour)
    const weight_grams = blank(body.weight_grams) ? null : int(body.weight_grams)
    const brand = clean(body.brand)
    const model_number = clean(body.model_number)
    if (!name) fields.name = 'Give the part a name.'
    else if (name.length > 120) fields.name = 'Keep the name to 120 characters.'
    if (weight_grams !== null && !whole(weight_grams, 1, 1_000_000)) fields.weight_grams = 'Leave blank or enter whole grams above 0.'
    if (Object.keys(fields).length) return fail(422, 'Check the highlighted fields.', fields)
    const part = { part_id: nextId(t.parts, 'part_id'), name, colour, weight_grams, brand, model_number }
    t.parts.push(part)
    save()
    return HttpResponse.json({ part: partView(t, part) }, { status: 201 })
  }),

  http.patch('*/staff/parts/:id', async ({ request, params }) => {
    await delay(120)
    const { t, error } = staffMe(request)
    if (error) return error
    const current = t.parts.find((p) => p.part_id === Number(params.id))
    if (!current) return fail(404, 'There is no part with that number.')
    const body = { ...current, ...(await request.json().catch(() => ({}))) }
    const fields = {}
    const name = clean(body.name)
    const colour = clean(body.colour)
    const weight_grams = blank(body.weight_grams) ? null : int(body.weight_grams)
    const brand = clean(body.brand)
    const model_number = clean(body.model_number)
    if (!name) fields.name = 'Give the part a name.'
    else if (name.length > 120) fields.name = 'Keep the name to 120 characters.'
    if (weight_grams !== null && !whole(weight_grams, 1, 1_000_000)) fields.weight_grams = 'Leave blank or enter whole grams above 0.'
    if (Object.keys(fields).length) return fail(422, 'Check the highlighted fields.', fields)
    Object.assign(current, { name, colour, weight_grams, brand, model_number })
    save()
    return HttpResponse.json({ part: partView(t, current) })
  }),

  http.delete('*/staff/parts/:id', async ({ request, params }) => {
    await delay(120)
    const { t, error } = staffMe(request)
    if (error) return error
    const idx = t.parts.findIndex((p) => p.part_id === Number(params.id))
    if (idx < 0) return fail(404, 'There is no part with that number.')
    const id = t.parts[idx].part_id
    if (t.order_items.some((oi) => oi.part_id === id)) return fail(409, 'This part appears in past orders and cannot be deleted.')
    if (t.reviews.some((r) => r.part_id === id)) return fail(409, 'This part has reviews and cannot be deleted.')
    t.parts.splice(idx, 1)
    t.company_parts = t.company_parts.filter((cp) => cp.part_id !== id)
    save()
    return new HttpResponse(null, { status: 204 })
  }),

  // --- tiers ---
  http.get('*/staff/tiers', async ({ request }) => {
    await delay(100)
    const { t, error } = staffMe(request)
    if (error) return error
    const tiers = [...t.tiers].sort((a, b) => a.min_lifetime_points - b.min_lifetime_points || a.tier_name.localeCompare(b.tier_name))
    return HttpResponse.json({ tiers })
  }),

  http.post('*/staff/tiers', async ({ request }) => {
    await delay(120)
    const { t, error } = staffMe(request)
    if (error) return error
    const body = await request.json().catch(() => ({}))
    const fields = {}
    const tier_name = clean(body.tier_name)
    const min_lifetime_points = int(body.min_lifetime_points)
    if (!tier_name) fields.tier_name = 'Give the tier a name.'
    else if (tier_name.length > 40) fields.tier_name = 'Keep the name to 40 characters.'
    else if (t.tiers.some((x) => x.tier_name.toLowerCase() === tier_name.toLowerCase())) fields.tier_name = 'Another tier already has this name.'
    if (!whole(min_lifetime_points, 0, 1_000_000)) fields.min_lifetime_points = 'Enter whole points from 0 to 1,000,000.'
    else if (t.tiers.some((x) => x.min_lifetime_points === min_lifetime_points)) fields.min_lifetime_points = 'Another tier already uses this threshold.'
    if (body.privileges !== undefined && body.privileges !== null && !plainObject(body.privileges)) fields.privileges = 'Privileges must be a JSON object.'
    if (Object.keys(fields).length) return fail(422, 'Check the highlighted fields.', fields)
    const tier = { tier_name, min_lifetime_points, privileges: plainObject(body.privileges) ? body.privileges : {} }
    t.tiers.push(tier)
    save()
    return HttpResponse.json({ tier }, { status: 201 })
  }),

  http.patch('*/staff/tiers/:name', async ({ request, params }) => {
    await delay(120)
    const { t, error } = staffMe(request)
    if (error) return error
    const key = params.name
    const current = t.tiers.find((x) => x.tier_name === key)
    if (!current) return fail(404, 'There is no tier with that name.')
    const body = { ...current, ...(await request.json().catch(() => ({}))) }
    const fields = {}
    const tier_name = clean(body.tier_name)
    const min_lifetime_points = int(body.min_lifetime_points)
    if (!tier_name) fields.tier_name = 'Give the tier a name.'
    else if (tier_name.length > 40) fields.tier_name = 'Keep the name to 40 characters.'
    else if (t.tiers.some((x) => x.tier_name.toLowerCase() === tier_name.toLowerCase() && x.tier_name !== current.tier_name)) fields.tier_name = 'Another tier already has this name.'
    if (!whole(min_lifetime_points, 0, 1_000_000)) fields.min_lifetime_points = 'Enter whole points from 0 to 1,000,000.'
    else if (t.tiers.some((x) => x.min_lifetime_points === min_lifetime_points && x.tier_name !== current.tier_name)) fields.min_lifetime_points = 'Another tier already uses this threshold.'
    else if (current.min_lifetime_points === 0 && min_lifetime_points > 0 && !t.tiers.some((x) => x.tier_name !== current.tier_name && x.min_lifetime_points === 0)) {
      fields.min_lifetime_points = 'Keep one tier starting at 0 points.'
    }
    if (body.privileges !== undefined && body.privileges !== null && !plainObject(body.privileges)) fields.privileges = 'Privileges must be a JSON object.'
    if (Object.keys(fields).length) return fail(422, 'Check the highlighted fields.', fields)
    Object.assign(current, { tier_name, min_lifetime_points, privileges: plainObject(body.privileges) ? body.privileges : {} })
    save()
    return HttpResponse.json({ tier: current })
  }),

  http.delete('*/staff/tiers/:name', async ({ request, params }) => {
    await delay(120)
    const { t, error } = staffMe(request)
    if (error) return error
    const key = params.name
    const idx = t.tiers.findIndex((x) => x.tier_name === key)
    if (idx < 0) return fail(404, 'There is no tier with that name.')
    if (t.tiers[idx].min_lifetime_points === 0 && !t.tiers.some((x, i) => i !== idx && x.min_lifetime_points === 0)) {
      return fail(409, 'Keep at least one base tier starting at 0 points.')
    }
    t.tiers.splice(idx, 1)
    save()
    return new HttpResponse(null, { status: 204 })
  }),

  // --- point_rules ---
  http.get('*/staff/point-rules', async ({ request }) => {
    await delay(100)
    const { t, error } = staffMe(request)
    if (error) return error
    const rules = [...(t.point_rules ?? [])].sort((a, b) => a.action.localeCompare(b.action) || a.rule_id - b.rule_id)
    return HttpResponse.json({ rules })
  }),

  http.post('*/staff/point-rules', async ({ request }) => {
    await delay(120)
    const { t, error } = staffMe(request)
    if (error) return error
    if (!t.point_rules) t.point_rules = []
    const body = await request.json().catch(() => ({}))
    const fields = {}
    const action = clean(body.action)
    const base_points = int(body.base_points)
    const daily_cap = blank(body.daily_cap) ? null : int(body.daily_cap)
    const applies_to_role = blank(body.applies_to_role) ? null : String(body.applies_to_role).trim()
    const is_penalty = Boolean(body.is_penalty)
    if (!action) fields.action = 'Give the rule an action name.'
    else if (action.length > 80) fields.action = 'Keep the action name to 80 characters.'
    else if (t.point_rules.some((r) => r.action.toLowerCase() === action.toLowerCase())) fields.action = 'Another rule already uses this action.'
    if (!whole(base_points, -10_000, 10_000)) fields.base_points = 'Enter whole points from -10,000 to 10,000.'
    if (daily_cap !== null && !whole(daily_cap, 0, 100_000)) fields.daily_cap = 'Leave blank or enter a whole number from 0.'
    if (applies_to_role !== null && !ACCOUNT_ROLES.includes(applies_to_role)) fields.applies_to_role = 'Pick an account role or leave blank for all.'
    if (Object.keys(fields).length) return fail(422, 'Check the highlighted fields.', fields)
    const rule = { rule_id: nextId(t.point_rules, 'rule_id'), action, base_points, daily_cap, applies_to_role, is_penalty }
    t.point_rules.push(rule)
    save()
    return HttpResponse.json({ rule }, { status: 201 })
  }),

  http.patch('*/staff/point-rules/:id', async ({ request, params }) => {
    await delay(120)
    const { t, error } = staffMe(request)
    if (error) return error
    if (!t.point_rules) t.point_rules = []
    const current = t.point_rules.find((r) => r.rule_id === Number(params.id))
    if (!current) return fail(404, 'There is no point rule with that number.')
    const body = { ...current, ...(await request.json().catch(() => ({}))) }
    const fields = {}
    const action = clean(body.action)
    const base_points = int(body.base_points)
    const daily_cap = blank(body.daily_cap) ? null : int(body.daily_cap)
    const applies_to_role = blank(body.applies_to_role) ? null : String(body.applies_to_role).trim()
    const is_penalty = Boolean(body.is_penalty)
    if (!action) fields.action = 'Give the rule an action name.'
    else if (action.length > 80) fields.action = 'Keep the action name to 80 characters.'
    else if (t.point_rules.some((r) => r.action.toLowerCase() === action.toLowerCase() && r.rule_id !== current.rule_id)) fields.action = 'Another rule already uses this action.'
    if (!whole(base_points, -10_000, 10_000)) fields.base_points = 'Enter whole points from -10,000 to 10,000.'
    if (daily_cap !== null && !whole(daily_cap, 0, 100_000)) fields.daily_cap = 'Leave blank or enter a whole number from 0.'
    if (applies_to_role !== null && !ACCOUNT_ROLES.includes(applies_to_role)) fields.applies_to_role = 'Pick an account role or leave blank for all.'
    if (Object.keys(fields).length) return fail(422, 'Check the highlighted fields.', fields)
    Object.assign(current, { action, base_points, daily_cap, applies_to_role, is_penalty })
    save()
    return HttpResponse.json({ rule: current })
  }),

  http.delete('*/staff/point-rules/:id', async ({ request, params }) => {
    await delay(120)
    const { t, error } = staffMe(request)
    if (error) return error
    if (!t.point_rules) t.point_rules = []
    const idx = t.point_rules.findIndex((r) => r.rule_id === Number(params.id))
    if (idx < 0) return fail(404, 'There is no point rule with that number.')
    const id = t.point_rules[idx].rule_id
    if (t.points_ledger.some((l) => l.rule_id === id)) return fail(409, 'Ledger entries reference this rule, so it cannot be deleted.')
    t.point_rules.splice(idx, 1)
    save()
    return new HttpResponse(null, { status: 204 })
  }),
]
