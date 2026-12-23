import { delay, http, HttpResponse } from 'msw'
import { awardBadges } from '../badges.js'
import { db, nextId, save } from '../db.js'
import { blank, clean, currentUserId, fail } from './http.js'

// Fake API for Customer assets (vehicles + household_assets) and family_links (D-124).

function customerMe(request) {
  const id = currentUserId(request)
  if (!id) return { error: fail(401, 'Your session has ended. Sign in again.') }
  const t = db()
  const user = t.users.find((u) => u.user_id === id)
  if (user.user_type !== 'customer') return { error: fail(403, 'Only customer accounts can do this.') }
  t.assets ??= []
  t.vehicles ??= []
  t.household_assets ??= []
  t.family_links ??= []
  return { t, id, user }
}

function shapeAsset(t, a) {
  const v = t.vehicles.find((x) => x.asset_id === a.asset_id)
  const h = t.household_assets.find((x) => x.asset_id === a.asset_id)
  if (v) {
    return {
      asset_id: a.asset_id, owner_customer_id: a.owner_customer_id, asset_type: 'vehicle',
      brand: a.brand, model: a.model ?? v.model ?? null, description: a.description,
      plate_number: v.plate_number, make: v.make, year: v.year, fuel_type: v.fuel_type, mileage: v.mileage,
    }
  }
  return {
    asset_id: a.asset_id, owner_customer_id: a.owner_customer_id, asset_type: 'household',
    brand: a.brand, model: a.model, description: a.description,
    appliance_type: h?.appliance_type ?? '', serial_number: h?.serial_number ?? null,
  }
}

function validateAsset(b, type) {
  const fields = {}
  if (!['vehicle', 'household'].includes(type)) {
    fields.asset_type = 'Choose vehicle or household.'
    return fields
  }
  if (type === 'vehicle') {
    if (blank(b.plate_number)) fields.plate_number = 'Enter the license plate number.'
    if (!blank(b.year) && !(Number.isInteger(Number(b.year)) && Number(b.year) >= 1950 && Number(b.year) <= 2100)) {
      fields.year = 'Enter a valid year (1950–2100).'
    }
    if (!blank(b.mileage) && !(Number.isInteger(Number(b.mileage)) && Number(b.mileage) >= 0)) {
      fields.mileage = 'Enter whole km, 0 or more.'
    }
  } else if (blank(b.appliance_type)) {
    fields.appliance_type = 'Enter the appliance type (e.g. Split AC, Washing machine).'
  }
  return fields
}

export const customerAssetHandlers = [
  http.get('*/me/assets', async ({ request }) => {
    await delay()
    const { error, t, id } = customerMe(request)
    if (error) return error
    const assets = t.assets
      .filter((a) => a.owner_customer_id === id)
      .sort((a, b) => b.asset_id - a.asset_id)
      .map((a) => shapeAsset(t, a))
    return HttpResponse.json({ assets })
  }),

  http.post('*/me/assets', async ({ request }) => {
    await delay()
    const { error, t, id } = customerMe(request)
    if (error) return error
    const b = await request.json()
    const type = typeof b.asset_type === 'string' ? b.asset_type.trim() : b.asset_type
    const fields = validateAsset(b, type)
    if (Object.keys(fields).length) return fail(422, 'Some details need fixing.', fields)
    if (type === 'vehicle' && t.vehicles.some((v) => v.plate_number.toLowerCase() === clean(b.plate_number).toLowerCase())) {
      return fail(409, 'A vehicle with this plate number is already registered.', { plate_number: 'Already registered.' })
    }
    if (type === 'household' && !blank(b.serial_number) && t.household_assets.some((h) => h.serial_number?.toLowerCase() === clean(b.serial_number).toLowerCase())) {
      return fail(409, 'An appliance with this serial number is already registered.', { serial_number: 'Already registered.' })
    }
    const asset_id = nextId(t.assets, 'asset_id')
    const brand = clean(b.brand) ?? (type === 'vehicle' ? clean(b.make) : null)
    const model = clean(b.model)
    const asset = { asset_id, owner_customer_id: id, brand, model, description: clean(b.description) }
    t.assets.push(asset)
    if (type === 'vehicle') {
      t.vehicles.push({
        asset_id, plate_number: clean(b.plate_number), make: clean(b.make) ?? brand, model,
        year: blank(b.year) ? null : Number(b.year), fuel_type: clean(b.fuel_type),
        mileage: blank(b.mileage) ? null : Number(b.mileage),
      })
    } else {
      t.household_assets.push({ asset_id, appliance_type: clean(b.appliance_type), serial_number: clean(b.serial_number) })
    }
    awardBadges(t, id)
    save()
    return HttpResponse.json({ asset: shapeAsset(t, asset) }, { status: 201 })
  }),

  http.patch('*/me/assets/:id', async ({ request, params }) => {
    await delay()
    const { error, t, id } = customerMe(request)
    if (error) return error
    const assetId = Number(params.id)
    const asset = t.assets.find((a) => a.asset_id === assetId && a.owner_customer_id === id)
    if (!asset) return fail(404, 'Asset not found.')
    const current = shapeAsset(t, asset)
    const patch = await request.json()
    const b = { ...current, ...patch }
    const type = current.asset_type
    const fields = validateAsset(b, type)
    if (Object.keys(fields).length) return fail(422, 'Some details need fixing.', fields)
    if (type === 'vehicle' && t.vehicles.some((v) => v.asset_id !== assetId && v.plate_number.toLowerCase() === clean(b.plate_number).toLowerCase())) {
      return fail(409, 'A vehicle with this plate number is already registered.', { plate_number: 'Already registered.' })
    }
    if (type === 'household' && !blank(b.serial_number) && t.household_assets.some((h) => h.asset_id !== assetId && h.serial_number?.toLowerCase() === clean(b.serial_number).toLowerCase())) {
      return fail(409, 'An appliance with this serial number is already registered.', { serial_number: 'Already registered.' })
    }
    asset.brand = type === 'vehicle'
      ? ('make' in patch ? clean(b.make) : clean(b.brand))
      : clean(b.brand)
    asset.model = clean(b.model)
    asset.description = clean(b.description)
    if (type === 'vehicle') {
      const v = t.vehicles.find((x) => x.asset_id === assetId)
      v.plate_number = clean(b.plate_number)
      v.make = asset.brand
      v.model = asset.model
      v.year = blank(b.year) ? null : Number(b.year)
      v.fuel_type = clean(b.fuel_type)
      v.mileage = blank(b.mileage) ? null : Number(b.mileage)
    } else {
      const h = t.household_assets.find((x) => x.asset_id === assetId)
      h.appliance_type = clean(b.appliance_type)
      h.serial_number = clean(b.serial_number)
    }
    save()
    return HttpResponse.json({ asset: shapeAsset(t, asset) })
  }),

  http.delete('*/me/assets/:id', async ({ request, params }) => {
    await delay()
    const { error, t, id } = customerMe(request)
    if (error) return error
    const assetId = Number(params.id)
    const idx = t.assets.findIndex((a) => a.asset_id === assetId && a.owner_customer_id === id)
    if (idx < 0) return fail(404, 'Asset not found.')
    if (t.service_requests.some((r) => r.asset_id === assetId)) {
      return fail(409, 'This asset is linked to an existing service request and cannot be deleted.')
    }
    t.assets.splice(idx, 1)
    t.vehicles = t.vehicles.filter((v) => v.asset_id !== assetId)
    t.household_assets = t.household_assets.filter((h) => h.asset_id !== assetId)
    save()
    return new HttpResponse(null, { status: 204 })
  }),

  http.get('*/me/family', async ({ request }) => {
    await delay()
    const { error, t, id } = customerMe(request)
    if (error) return error
    const family = t.family_links
      .filter((fl) => fl.customer_a_id === id || fl.customer_b_id === id)
      .map((fl) => {
        const otherId = fl.customer_a_id === id ? fl.customer_b_id : fl.customer_a_id
        const u = t.users.find((x) => x.user_id === otherId && x.is_active)
        return u && { user_id: u.user_id, first_name: u.first_name, last_name: u.last_name, email: u.email, phone_number: u.phone_number, address_governorate: u.address_governorate }
      })
      .filter(Boolean)
    return HttpResponse.json({ family })
  }),

  http.post('*/me/family', async ({ request }) => {
    await delay()
    const { error, t, id } = customerMe(request)
    if (error) return error
    const b = await request.json()
    const raw = clean(b.identifier)
    if (!raw) return fail(422, 'Enter the family member’s email or phone number.', { identifier: 'Required.' })
    const target = t.users.find(
      (u) => u.user_type === 'customer' && u.is_active && (u.email.toLowerCase() === raw.toLowerCase() || u.phone_number.toLowerCase() === raw.toLowerCase()),
    )
    if (!target) return fail(404, 'No active customer account matches that email or phone number.')
    if (target.user_id === id) return fail(422, 'You cannot add yourself as a family member.', { identifier: 'Enter another customer’s email or phone.' })
    const a = Math.min(id, target.user_id)
    const bId = Math.max(id, target.user_id)
    if (t.family_links.some((fl) => fl.customer_a_id === a && fl.customer_b_id === bId)) {
      return fail(409, 'This customer is already linked in your family list.')
    }
    t.family_links.push({ customer_a_id: a, customer_b_id: bId })
    save()
    return HttpResponse.json({
      member: { user_id: target.user_id, first_name: target.first_name, last_name: target.last_name, email: target.email, phone_number: target.phone_number, address_governorate: target.address_governorate },
    }, { status: 201 })
  }),

  http.delete('*/me/family/:id', async ({ request, params }) => {
    await delay()
    const { error, t, id } = customerMe(request)
    if (error) return error
    const otherId = Number(params.id)
    const a = Math.min(id, otherId)
    const bId = Math.max(id, otherId)
    const idx = t.family_links.findIndex((fl) => fl.customer_a_id === a && fl.customer_b_id === bId)
    if (idx < 0) return fail(404, 'That customer is not in your family list.')
    t.family_links.splice(idx, 1)
    save()
    return new HttpResponse(null, { status: 204 })
  }),
]
