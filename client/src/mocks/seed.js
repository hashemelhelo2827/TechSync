import { awardBadges, badgeRows, grant } from './badges.js'
import { challengeRows, refreshChallenges } from './challenges.js'

// Fake data for the fake API (DECISIONS D-033). Tables and columns follow report §3.11 / §3.12 and
// values follow §3.12.2, so swapping in the real server changes where data comes from, not its shape.
// Seed accounts have no password: the fake API lets them sign in with any password (see DemoAccounts).

// Bump when the seed's shape changes, so browsers drop fake data saved by an older version.
export const SEED_VERSION = 9

const at = '2026-11-02T09:00:00.000Z'
const user = (user_id, user_type, first_name, last_name, email, phone_number, address_governorate, extra = {}) => ({
  user_id, user_type, email, phone_number, hashed_password: null, first_name, last_name,
  address_governorate, address_district: null, address_city: null, address_street: null,
  bio: null, is_verified: true, is_active: true, created_at: at, updated_at: at, ...extra,
})

export function seed() {
  const shop = catalogAndOrders()
  const flow = serviceFlow()
  const tables = {
    version: SEED_VERSION,
    users: [
      user(1, 'staff', 'Nour', 'Hassan', 'nour.hassan@techsync.test', '010 0000 0001', 'Cairo'),
      user(3, 'customer', 'Mariam', 'El-Sayed', 'mariam.elsayed@techsync.test', '011 2345 6789', 'Giza'),
      user(4, 'customer', 'Omar', 'Farouk', 'omar.farouk@techsync.test', '012 3456 7890', 'Alexandria'),
      user(5, 'technician', 'Ahmed', 'Mostafa', 'ahmed.mostafa@techsync.test', '010 9876 5432', 'Cairo'),
      user(6, 'technician', 'Youssef', 'Ibrahim', 'youssef.ibrahim@techsync.test', '015 1122 3344', 'Giza'),
      user(7, 'company', 'Hany', 'Salem', 'hany@deltaautocare.test', '02 2735 1100', 'Cairo'),
      user(8, 'company', 'Rania', 'Fathy', 'rania@cairocool.test', '02 3345 2200', 'Giza'),
      user(9, 'company', 'Tarek', 'Naguib', 'tarek@masrparts.test', '03 4870 3300', 'Alexandria'),
      user(10, 'technician', 'Mahmoud', 'Abdelaziz', 'mahmoud.abdelaziz@techsync.test', '010 4455 6677', 'Cairo', { is_verified: false, created_at: '2026-12-08T11:20:00.000Z' }),
      user(11, 'technician', 'Salma', 'Ragab', 'salma.ragab@techsync.test', '012 7788 9900', 'Giza', { created_at: '2026-12-10T16:05:00.000Z' }),
      user(12, 'technician', 'Mostafa', 'Kamal', 'mostafa.kamal@techsync.test', '011 3344 5566', 'Cairo'),
      user(13, 'technician', 'Hassan', 'Zaki', 'hassan.zaki@techsync.test', '015 6677 8899', 'Giza', { is_verified: false, created_at: '2026-12-09T09:40:00.000Z' }),
      user(14, 'customer', 'Laila', 'Mansour', 'laila.mansour@techsync.test', '010 2233 4455', 'Cairo'),
      user(15, 'customer', 'Khaled', 'Shawky', 'khaled.shawky@techsync.test', '012 5566 7788', 'Qalyubia'),
    ],
    staff: [
      { user_id: 1, role: 'admin', privilege: 'standard', department_shift: 'Operations, day shift' },
    ],
    customers: [
      { user_id: 3, preferred_language: 'en' },
      { user_id: 4, preferred_language: 'ar' },
      { user_id: 14, preferred_language: 'en' },
      { user_id: 15, preferred_language: 'ar' },
    ],
    technicians: [
      { user_id: 5, years_of_experience: 9, is_active: true, company_id: null, pending_company_id: null, rating_cache: 4.5 },
      { user_id: 6, years_of_experience: 4, is_active: true, company_id: 7, pending_company_id: null, rating_cache: 4 },
      // Mahmoud and Salma asked to join Delta Auto Care at sign-up; Hassan asked Cairo Cool (D-031).
      { user_id: 10, years_of_experience: 6, is_active: true, company_id: null, pending_company_id: 7, rating_cache: null },
      { user_id: 11, years_of_experience: 2, is_active: true, company_id: null, pending_company_id: 7, rating_cache: null },
      { user_id: 12, years_of_experience: 11, is_active: true, company_id: 7, pending_company_id: null, rating_cache: 5 },
      { user_id: 13, years_of_experience: 3, is_active: true, company_id: null, pending_company_id: 8, rating_cache: null },
    ],
    companies: [
      { user_id: 7, company_name: 'Delta Auto Care', registration_number: 'CR-118204', tax_number: '412-118-204', website: 'https://deltaautocare.test', business_category: 'Car repair and parts', company_type: 'both', owner_first_name: 'Hany', owner_last_name: 'Salem' },
      { user_id: 8, company_name: 'Cairo Cool Services', registration_number: 'CR-220517', tax_number: '412-220-517', website: 'https://cairocool.test', business_category: 'Air conditioning', company_type: 'technician_only', owner_first_name: 'Rania', owner_last_name: 'Fathy' },
      { user_id: 9, company_name: 'Masr Spare Parts', registration_number: 'CR-305961', tax_number: '412-305-961', website: null, business_category: 'Appliance parts', company_type: 'supplier_only', owner_first_name: 'Adel', owner_last_name: 'Naguib' },
    ],
    technician_skills: [
      { technician_id: 5, skill: 'Split AC' },
      { technician_id: 5, skill: 'Refrigerators' },
      { technician_id: 6, skill: 'Car electrics' },
      { technician_id: 10, skill: 'Brakes and suspension' },
      { technician_id: 10, skill: 'Engine diagnostics' },
      { technician_id: 11, skill: 'Car AC' },
      { technician_id: 12, skill: 'Engine overhaul' },
      { technician_id: 12, skill: 'Gearboxes' },
      { technician_id: 13, skill: 'Central AC' },
    ],
    technician_qualifications: [
      { technician_id: 5, qualification: 'HVAC technician certificate' },
      { technician_id: 6, qualification: 'Automotive diploma' },
      { technician_id: 10, qualification: 'Technical secondary diploma (automotive)' },
      { technician_id: 12, qualification: 'Toyota certified technician' },
    ],
    ...shop,
    ...flow,
    payments: [...flow.payments, ...orderPayments(shop.orders, flow.payments.length)],
  }
  const all = { ...tables, ...pointsAndDisputes(tables), ...support() }
  return withChallenges(withBadges(all))
}

// Challenges (report §3.12 rows 33–34, DECISIONS D-069), dated around today. A few accounts have joined; their
// progress counts what they did after joining.
function withChallenges(t) {
  t.challenges = challengeRows()
  const c = (id) => t.challenges.find((x) => x.challenge_id === id)
  const plusDays = (iso, n) => new Date(new Date(iso).getTime() + n * 86_400_000).toISOString()
  // [user, challenge, days after its start that they joined]
  t.user_challenges = [[5, 1, 1], [5, 2, 0], [7, 4, 2], [4, 6, 0], [3, 3, 3], [14, 2, 1]]
    .map(([user_id, challenge_id, after]) => ({ user_id, challenge_id, progress: 0, joined_at: plusDays(c(challenge_id).starts_at, after), completed_at: null }))
  for (const id of new Set(t.user_challenges.map((x) => x.user_id))) refreshChallenges(t, id)
  return t
}

// Badges (report §3.12 rows 28–29, DECISIONS D-068): every account gets the badges its own record qualifies it for,
// dated at its latest points entry. Rapid Dispatch can't be measured (no shipping time is stored), so Delta Auto
// Care's is granted as staff would.
function withBadges(t) {
  t.badges = badgeRows()
  t.user_badges = []
  grant(t, 7, t.badges.find((b) => b.name === 'Rapid Dispatch'), '2026-11-20T10:00:00Z')
  for (const u of t.users.filter((x) => x.user_type !== 'staff')) {
    const last = t.points_ledger.filter((l) => l.user_id === u.user_id).map((l) => l.created_at).sort().at(-1)
    awardBadges(t, u.user_id, last ?? u.created_at)
  }
  return t
}

// Each order is settled by one payment from its buyer to its company (report §5 item 27, §7.1 C18–C19):
// held while the order is on its way, released on delivery, refunded when cancelled (DECISIONS D-047).
function orderPayments(orders, after) {
  const STATUS = { placed: 'held', shipped: 'held', delivered: 'released', cancelled: 'refunded' }
  return orders.map((o, i) => ({
    payment_id: after + i + 1, order_id: o.order_id, service_request_id: null, payer_user_id: o.placed_by_user_id,
    payee_technician_id: null, payee_company_id: o.company_id, amount: o.total_price,
    method: i % 3 === 2 ? 'wallet' : 'card', status: STATUS[o.status], created_at: o.order_date,
  }))
}

// parts, company_parts, orders, order_items and reviews (report §3.12 rows 15, 16, 21, 22, 25).
function catalogAndOrders() {
  const parts = [
    [1, 'Front brake pad set', null, 1800, 'Bosch', '0 986 494 104'],
    [2, 'Oil filter', null, 300, 'Mann-Filter', 'W 712/75'],
    [3, 'Iridium spark plug', null, 60, 'NGK', 'ILKAR7B11'],
    [4, 'Car battery 70 Ah', 'Black', 17500, 'Varta', 'E39'],
    [5, 'Air filter', null, 400, 'Mahle', 'LX 1780'],
    [6, 'Timing belt kit', null, 1600, 'Gates', 'K015603XS'],
    [7, 'H7 headlight bulb', null, 30, 'Philips', '12972'],
    [8, 'Wiper blade 24 in', 'Black', 250, 'Bosch', 'AP24U'],
    [9, 'AC run capacitor 45/5 µF', 'Silver', 210, 'Titan', 'TPCFU455'],
    [10, 'Compressor contactor 30 A', null, 320, 'Schneider', 'LC1D32'],
    [11, 'Washing machine drain pump', null, 650, 'Askoll', 'M231XP'],
    [12, 'Refrigerator thermostat', null, 150, 'Ranco', 'K59-L1102'],
    [13, 'Washer door seal', 'Grey', 1200, 'Zanussi', '4071425'],
    [14, 'R410A refrigerant 11.3 kg', null, 13000, 'Chemours', 'Freon 410A'],
    [15, 'Fridge door gasket', 'White', 900, 'Toshiba', 'GR-EF33'],
  ].map(([part_id, name, colour, weight_grams, brand, model_number]) => ({ part_id, name, colour, weight_grams, brand, model_number }))

  // [company, part, unit_price, stock_qty, reorder_level, is_listed]
  const company_parts = [
    [7, 1, 1450, 24, 8, true], [7, 2, 180, 60, 20, true], [7, 3, 210, 80, 30, true], [7, 4, 4850, 2, 4, true],
    [7, 5, 260, 35, 10, true], [7, 6, 3900, 0, 2, true], [7, 7, 95, 12, 10, false], [7, 8, 340, 18, 6, true],
    [9, 9, 240, 40, 10, true], [9, 10, 560, 15, 5, true], [9, 11, 1150, 9, 4, true], [9, 12, 380, 22, 8, true],
    [9, 13, 890, 4, 4, true], [9, 14, 5200, 3, 5, true], [9, 15, 620, 14, 6, true],
  ].map(([company_id, part_id, unit_price, stock_qty, reorder_level, is_listed]) => ({ company_id, part_id, unit_price, stock_qty, reorder_level, is_listed }))

  const price = (company, part) => company_parts.find((cp) => cp.company_id === company && cp.part_id === part).unit_price
  const where = {
    3: ['Giza', 'Dokki', 'Giza', '12 Mossadak St'], 4: ['Alexandria', 'Smouha', 'Alexandria', '8 Victor Emmanuel Sq'],
    5: ['Cairo', 'Nasr City', 'Cairo', '45 Abbas El Akkad St'], 6: ['Giza', 'Mohandessin', 'Giza', '20 Gameat El Dowal St'],
    12: ['Cairo', 'Heliopolis', 'Cairo', '3 Baghdad St'], 13: ['Giza', 'Haram', 'Giza', '5 Faisal St'], 14: ['Cairo', 'Maadi', 'Cairo', '9 Road 233'],
    15: ['Qalyubia', 'Banha', 'Banha', '17 Farid Nada St'],
  }

  // [order_id, company, placed_by, status, order_date, [[part, qty], ...]]
  const raw = [
    [1, 7, 5, 'delivered', '2026-07-03T10:15:00Z', [[1, 2], [2, 4]]],
    [2, 7, 3, 'delivered', '2026-07-19T13:40:00Z', [[4, 1]]],
    [3, 7, 12, 'delivered', '2026-08-02T09:05:00Z', [[6, 1], [5, 2]]],
    [4, 7, 6, 'delivered', '2026-08-21T15:30:00Z', [[3, 8], [2, 2]]],
    [5, 7, 14, 'cancelled', '2026-08-28T18:10:00Z', [[8, 2]]],
    [6, 7, 5, 'delivered', '2026-09-06T11:00:00Z', [[1, 3]]],
    [7, 7, 15, 'delivered', '2026-09-14T12:20:00Z', [[4, 2], [8, 2]]],
    [8, 7, 12, 'delivered', '2026-09-30T16:45:00Z', [[6, 2]]],
    [9, 7, 4, 'delivered', '2026-10-05T10:30:00Z', [[5, 1], [2, 1]]],
    [10, 7, 6, 'delivered', '2026-10-17T14:00:00Z', [[1, 4], [3, 12]]],
    [11, 7, 3, 'delivered', '2026-10-29T19:15:00Z', [[8, 2], [7, 2]]],
    [12, 7, 12, 'delivered', '2026-11-04T08:50:00Z', [[6, 1], [1, 2], [2, 2]]],
    [13, 7, 5, 'delivered', '2026-11-16T13:25:00Z', [[4, 1], [5, 2]]],
    [14, 7, 14, 'cancelled', '2026-11-22T17:40:00Z', [[3, 4]]],
    [15, 7, 6, 'shipped', '2026-12-03T10:10:00Z', [[1, 2], [5, 1]]],
    [16, 7, 15, 'shipped', '2026-12-07T15:55:00Z', [[4, 1]]],
    [17, 7, 12, 'placed', '2026-12-09T09:30:00Z', [[6, 1], [2, 3]]],
    [18, 7, 5, 'placed', '2026-12-10T12:45:00Z', [[3, 8], [8, 1]]],
    [19, 7, 3, 'placed', '2026-12-11T08:20:00Z', [[2, 1], [5, 1]]],
    [20, 9, 5, 'delivered', '2026-09-11T10:00:00Z', [[9, 3], [10, 1]]],
    [21, 9, 13, 'delivered', '2026-10-08T13:30:00Z', [[14, 1]]],
    [22, 9, 4, 'delivered', '2026-11-12T11:10:00Z', [[11, 1], [13, 1]]],
    [23, 9, 5, 'shipped', '2026-12-05T09:45:00Z', [[12, 2], [15, 1]]],
    [24, 9, 14, 'placed', '2026-12-10T17:00:00Z', [[9, 2]]],
  ]
  const order_items = raw.flatMap(([order_id, company_id, , , , lines]) =>
    lines.map(([part_id, qty]) => ({ order_id, part_id, company_id, qty, unit_price_at_order: price(company_id, part_id) })))
  const orders = raw.map(([order_id, company_id, placed_by_user_id, status, order_date]) => {
    const [location_governorate, location_district, location_city, location_street] = where[placed_by_user_id] ?? where[5]
    const total_price = order_items.filter((i) => i.order_id === order_id).reduce((sum, i) => sum + i.qty * i.unit_price_at_order, 0)
    return { order_id, company_id, placed_by_user_id, total_price, status, location_governorate, location_district, location_city, location_street, order_date }
  })

  // Exactly one subject per review (report §5, D-004): company_id, technician_id or part_id here.
  const review = (review_id, reviewer_id, rating, comment, review_date, subject, context = {}) => ({
    review_id, reviewer_id, rating, comment, review_date,
    customer_id: null, technician_id: null, company_id: null, part_id: null, service_id: null,
    service_request_id: null, order_id: null, ...subject, ...context,
  })
  const reviews = [
    review(1, 5, 5, 'Brake pads arrived the next morning, well packed and exactly the part number I ordered.', '2026-07-05T09:00:00Z', { company_id: 7 }, { order_id: 1 }),
    review(2, 3, 4, 'Good battery and a fair price. Delivery took two days longer than promised.', '2026-07-24T18:30:00Z', { part_id: 4 }, { order_id: 2 }),
    review(3, 4, 5, 'Mostafa found the gearbox fault in twenty minutes and explained every step.', '2026-08-15T12:00:00Z', { technician_id: 12 }, { service_request_id: 8 }),
    review(4, 14, 2, 'My order was cancelled without a call. I had to ask support what happened.', '2026-08-30T10:10:00Z', { company_id: 7 }, { order_id: 5 }),
    review(5, 15, 5, 'Two batteries and wipers, all genuine. Will order again.', '2026-09-18T20:05:00Z', { company_id: 7 }, { order_id: 7 }),
    review(6, 3, 4, 'Youssef fixed the car electrics properly, but came an hour late.', '2026-10-02T16:40:00Z', { technician_id: 6 }),
    review(7, 6, 5, 'These pads last; I fit them on most of my customers’ cars.', '2026-10-20T09:15:00Z', { part_id: 1 }, { order_id: 10 }),
    review(8, 14, 5, 'Very professional engine work, clean and on time.', '2026-11-08T13:50:00Z', { technician_id: 12 }),
    review(9, 5, 3, 'Prices went up since last month. Quality is still good.', '2026-11-18T11:30:00Z', { company_id: 7 }, { order_id: 13 }),
    review(10, 4, 4, 'Drain pump fitted perfectly, washer works again.', '2026-11-15T19:00:00Z', { company_id: 9 }, { order_id: 22 }),
    review(11, 14, 5, 'Ahmed found the leak in the AC pipes and refilled the gas. Cooling like new.', '2026-10-24T17:30:00Z', { technician_id: 5 }, { service_request_id: 10 }),
    review(12, 4, 4, 'Fridge works again. He had to come back once for a part, but kept me informed.', '2026-09-27T12:10:00Z', { technician_id: 5 }, { service_request_id: 11 }),
  ]

  return { parts, company_parts, orders, order_items, reviews }
}

// The job loop (report §3.4–§3.5, §3.12 rows 13, 14, 17–20, 23, 24): the service catalog, technician
// slots, requests with their status events, bids, escrow payments and invoices. Slots are laid out from
// today, so there is always something to book; past jobs keep fixed dates.
function serviceFlow() {
  const categories = [
    [1, 'Air conditioning', 120], [2, 'Home appliances', 90], [3, 'Car repair', 120], [4, 'Electrical', 60], [5, 'Plumbing', 60],
  ].map(([category_id, name, default_duration_minutes]) => ({ category_id, name, default_duration_minutes }))

  const services = [
    [1, 1, 'AC repair', 600, 120], [2, 1, 'AC installation', 1500, 240], [3, 1, 'AC cleaning', 350, 60],
    [4, 2, 'Refrigerator repair', 500, 90], [5, 2, 'Washing machine repair', 450, 90],
    [6, 3, 'Brake service', 800, 120], [7, 3, 'Car electrics', 600, null], [8, 3, 'Engine diagnostics', 400, 60],
    [9, 4, 'Wiring and sockets', 300, 60], [10, 5, 'Leak repair', 250, null],
  ].map(([service_id, category_id, name, base_price, estimated_duration_minutes]) => ({ service_id, category_id, name, base_price, estimated_duration_minutes }))

  // Two-hour slots on each of the next seven days at 10:00 and 14:00 Cairo time (08:00 and 12:00 UTC).
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  const hour = (day, h) => new Date(today.getTime() + (day * 24 + h) * 3600_000).toISOString()
  const technician_slots = []
  for (const [technician_id, days, blocked] of [[5, 7, [3]], [6, 5, []], [12, 7, [1, 2]]]) {
    for (let day = 1; day <= days; day++) {
      for (const h of [8, 12]) {
        technician_slots.push({
          slot_id: technician_slots.length + 1, technician_id, start_time: hour(day, h), end_time: hour(day, h + 2),
          is_blocked: blocked.includes(day) && h === 12,
        })
      }
    }
  }
  const ahmedSlot = technician_slots.find((s) => s.technician_id === 5 && s.start_time === hour(2, 8)).slot_id

  const place = {
    3: ['Giza', 'Dokki', 'Giza', '12 Mossadak St'], 4: ['Alexandria', 'Smouha', 'Alexandria', '8 Victor Emmanuel Sq'],
    14: ['Cairo', 'Maadi', 'Cairo', '9 Road 233'], 15: ['Qalyubia', 'Banha', 'Banha', '17 Farid Nada St'],
  }
  // [id, customer, service, request_type, status, priority_level, budget, created_at, slot_id]
  const raw = [
    [1, 3, 1, 'posted', 'open', 'urgent', 1200, '2026-12-10T08:30:00Z', null],
    [2, 4, 4, 'posted', 'open', 'normal', 600, '2026-12-09T15:00:00Z', null],
    [3, 14, 5, 'posted', 'open', 'low', 800, '2026-12-10T19:20:00Z', null],
    [4, 3, 7, 'posted', 'assigned', 'normal', 900, '2026-12-06T10:00:00Z', null],
    [5, 15, 3, 'direct', 'open', 'normal', null, '2026-12-10T21:00:00Z', ahmedSlot],
    [6, 14, 2, 'posted', 'in_progress', 'normal', 2000, '2026-12-02T09:15:00Z', null],
    [7, 3, 4, 'posted', 'completed', 'urgent', 700, '2026-11-17T07:45:00Z', null],
    [8, 4, 8, 'posted', 'completed', 'normal', 500, '2026-08-10T11:00:00Z', null],
    [9, 3, 3, 'posted', 'cancelled', 'low', 300, '2026-10-12T16:00:00Z', null],
    [10, 14, 1, 'posted', 'completed', 'urgent', 1000, '2026-10-20T08:00:00Z', null],
    [11, 4, 4, 'posted', 'completed', 'normal', 600, '2026-09-20T10:30:00Z', null],
  ]
  const service_requests = raw.map(([service_request_id, customer_id, service_id, request_type, status, priority_level, budget, created_at, slot_id]) => {
    const [location_governorate, location_district, location_city, location_street] = place[customer_id]
    return {
      service_request_id, customer_id, asset_id: null, service_id, slot_id, status, request_type, priority_level,
      location_governorate, location_district, location_city, location_street, budget, created_at,
    }
  })

  // [bid_id, request, technician, estimated_minutes, status, bid_type, proposed_price]
  const bids = [
    [1, 1, 5, 120, 'pending', 'fixed', 950], [2, 1, 13, 150, 'pending', 'hourly', 1100],
    [3, 3, 5, 90, 'pending', 'fixed', 700],
    [4, 4, 6, 120, 'accepted', 'fixed', 750], [5, 4, 12, 90, 'rejected', 'fixed', 980],
    [6, 6, 5, 240, 'accepted', 'fixed', 1800],
    [7, 7, 5, 90, 'accepted', 'fixed', 650],
    [8, 8, 12, 60, 'accepted', 'fixed', 450],
    [9, 10, 5, 120, 'accepted', 'fixed', 900], [10, 10, 6, 120, 'rejected', 'hourly', 950],
    [11, 11, 5, 90, 'accepted', 'fixed', 550],
  ].map(([bid_id, request_id, technician_id, estimated_minutes, status, bid_type, proposed_price]) => ({ bid_id, request_id, technician_id, estimated_minutes, status, bid_type, proposed_price }))

  // [request, status, happened_at, actor] — every status a request passed through, in order.
  const request_events = [
    [1, 'open', '2026-12-10T08:30:00Z', 3], [2, 'open', '2026-12-09T15:00:00Z', 4], [3, 'open', '2026-12-10T19:20:00Z', 14],
    [4, 'open', '2026-12-06T10:00:00Z', 3], [4, 'assigned', '2026-12-07T12:40:00Z', 3],
    [5, 'open', '2026-12-10T21:00:00Z', 15],
    [6, 'open', '2026-12-02T09:15:00Z', 14], [6, 'assigned', '2026-12-03T10:05:00Z', 14], [6, 'in_progress', '2026-12-08T08:00:00Z', 5],
    [7, 'open', '2026-11-17T07:45:00Z', 3], [7, 'assigned', '2026-11-17T13:20:00Z', 3], [7, 'in_progress', '2026-11-19T08:10:00Z', 5], [7, 'completed', '2026-11-20T11:30:00Z', 5],
    [8, 'open', '2026-08-10T11:00:00Z', 4], [8, 'assigned', '2026-08-11T09:00:00Z', 4], [8, 'in_progress', '2026-08-14T08:30:00Z', 12], [8, 'completed', '2026-08-14T10:00:00Z', 12],
    [9, 'open', '2026-10-12T16:00:00Z', 3], [9, 'cancelled', '2026-10-13T09:00:00Z', 3],
    [10, 'open', '2026-10-20T08:00:00Z', 14], [10, 'assigned', '2026-10-20T15:00:00Z', 14], [10, 'in_progress', '2026-10-22T08:00:00Z', 5], [10, 'completed', '2026-10-22T12:00:00Z', 5],
    [11, 'open', '2026-09-20T10:30:00Z', 4], [11, 'assigned', '2026-09-21T09:00:00Z', 4], [11, 'in_progress', '2026-09-24T08:00:00Z', 5], [11, 'completed', '2026-09-26T13:00:00Z', 5],
  ].map(([request_id, status, happened_at, actor_user_id], i) => ({ event_id: i + 1, request_id, status, happened_at, actor_user_id }))

  // Escrow (report §5 items 2 and 17): the amount equals the accepted bid; released when the job completes.
  // [payment, request, payer, payee technician, amount, method, status, created_at]
  const payments = [
    [1, 6, 14, 5, 1800, 'card', 'held', '2026-12-03T10:30:00Z'],
    [2, 7, 3, 5, 650, 'wallet', 'released', '2026-11-17T13:45:00Z'],
    [3, 8, 4, 12, 450, 'card', 'released', '2026-08-11T09:20:00Z'],
    [4, 10, 14, 5, 900, 'card', 'released', '2026-10-20T15:30:00Z'],
    [5, 11, 4, 5, 550, 'wallet', 'released', '2026-09-21T09:30:00Z'],
  ].map(([payment_id, service_request_id, payer_user_id, payee_technician_id, amount, method, status, created_at]) => ({
    payment_id, order_id: null, service_request_id, payer_user_id, payee_technician_id, payee_company_id: null, amount, method, status, created_at,
  }))

  // [invoice, request, technician, amount, status, submitted_at]
  const invoices = [
    [1, 7, 5, 650, 'paid', '2026-11-20T11:20:00Z'],
    [2, 8, 12, 450, 'paid', '2026-08-14T09:55:00Z'],
    [3, 10, 5, 900, 'paid', '2026-10-22T11:50:00Z'],
    [4, 11, 5, 550, 'paid', '2026-09-26T12:50:00Z'],
  ].map(([invoice_id, request_id, technician_id, amount, status, submitted_at]) => ({ invoice_id, request_id, technician_id, amount, status, submitted_at }))

  return { categories, services, technician_slots, service_requests, request_events, bids, payments, invoices }
}

// Royal Points and disputes (report §3.12 rows 30–32 and 38; PLAN.md §5). The rules are PLAN.md §5's list;
// tier thresholds and privileges are sample values (DECISIONS D-060). Ledger rows are derived from the seed's
// own events, so every point traces back to a job, an order, a review or a dispute (report §5 item 19).
function pointsAndDisputes(t) {
  // [rule_id, action, base_points, daily_cap, applies_to_role, is_penalty]
  const point_rules = [
    [1, 'job_completed', 100, null, 'technician', false], [2, 'order_delivered', 40, null, null, false],
    [3, 'line_fulfilled', 60, null, 'company', false], [4, 'review_5star_received', 25, null, null, false],
    [5, 'review_written', 10, 3, null, false], [6, 'request_on_time', 30, null, 'technician', false],
    [7, 'referral_first_job', 150, null, null, false], [8, 'dispute_lost', 200, null, null, true],
    [9, 'late_completion', 30, null, 'technician', true], [10, 'cancellation_after_accept', 50, null, null, true],
  ].map(([rule_id, action, base_points, daily_cap, applies_to_role, is_penalty]) => ({ rule_id, action, base_points, daily_cap, applies_to_role, is_penalty }))

  const tiers = [
    ['Bronze', 0, {}], ['Silver', 500, { parts_discount_percent: 2 }],
    ['Gold', 1000, { parts_discount_percent: 5, priority_support: true }],
    ['Royal', 2000, { parts_discount_percent: 10, priority_support: true, featured_profile: true }],
  ].map(([tier_name, min_lifetime_points, privileges]) => ({ tier_name, min_lifetime_points, privileges }))

  const paymentFor = (key, id) => t.payments.find((p) => p[key] === id).payment_id
  // [dispute, payment, request, raised_by, status, resolution, resolved_at]
  const disputes = [
    [1, paymentFor('service_request_id', 6), 6, 14, 'investigating', null, null],
    [2, paymentFor('service_request_id', 7), 7, 3, 'resolved', 'The technician came back and replaced the thermostat at no charge.', '2026-11-26T10:00:00Z'],
    [3, paymentFor('order_id', 5), null, 14, 'resolved', 'Refund confirmed. The order was cancelled without telling the buyer.', '2026-09-02T12:00:00Z'],
    [4, paymentFor('service_request_id', 11), 11, 4, 'rejected', 'The second visit was agreed before the job started and is part of it.', '2026-10-03T09:30:00Z'],
  ].map(([dispute_id, payment_id, request_id, raised_by, status, resolution, resolved_at]) => ({ dispute_id, payment_id, request_id, raised_by, status, resolution, resolved_at }))

  const rule = Object.fromEntries(point_rules.map((r) => [r.action, r]))
  const rows = []
  const award = (user_id, action, reason, source_type, source_id, created_at) => {
    const r = rule[action]
    rows.push({ user_id, delta: r.is_penalty ? -r.base_points : r.base_points, reason, rule_id: r.rule_id, source_type, source_id, created_at, expires_at: null })
  }

  for (const req of t.service_requests.filter((r) => r.status === 'completed')) {
    const tech = t.bids.find((b) => b.request_id === req.service_request_id && b.status === 'accepted').technician_id
    const done = t.request_events.find((e) => e.request_id === req.service_request_id && e.status === 'completed').happened_at
    award(tech, 'job_completed', `Job #${req.service_request_id} completed`, 'service_requests', req.service_request_id, done)
    if (req.service_request_id === 11) award(tech, 'late_completion', `Job #11 needed a second visit`, 'service_requests', 11, done)
    else award(tech, 'request_on_time', `Job #${req.service_request_id} finished on the booked day`, 'service_requests', req.service_request_id, done)
  }
  for (const o of t.orders.filter((x) => x.status === 'delivered')) {
    award(o.placed_by_user_id, 'order_delivered', `Order #${o.order_id} delivered`, 'orders', o.order_id, o.order_date)
    award(o.company_id, 'line_fulfilled', `Order #${o.order_id} fulfilled`, 'orders', o.order_id, o.order_date)
  }
  for (const rv of t.reviews) {
    award(rv.reviewer_id, 'review_written', `Review #${rv.review_id} written`, 'reviews', rv.review_id, rv.review_date)
    const subject = rv.technician_id ?? rv.company_id
    if (rv.rating === 5 && subject) award(subject, 'review_5star_received', `Five-star review #${rv.review_id}`, 'reviews', rv.review_id, rv.review_date)
  }
  award(14, 'referral_first_job', 'Referred Khaled Shawky, who placed his first order', 'users', 15, '2026-09-14T12:20:00Z')
  award(7, 'dispute_lost', 'Dispute #3 resolved against the company', 'disputes', 3, '2026-09-02T12:00:00Z')

  const points_ledger = rows
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((r, i) => ({ ledger_id: i + 1, ...r }))
  return { point_rules, tiers, points_ledger, disputes }
}

// Support tickets and the staff action log (report §3.12 rows 9 and 37; ticket_kind and status from §3.12.2).
// Nour Hassan (user 1) is the one staff account (D-059).
function support() {
  // [ticket, author, assigned staff, kind, subject, body, status, is_escalated, created_at, closed_at]
  const support_tickets = [
    [1, 14, 1, 'complaint', 'Order cancelled without a call', 'My order #5 was cancelled and nobody told me. I only found out when I checked the app.', 'resolved', false, '2026-08-29T09:40:00Z', '2026-09-02T12:05:00Z'],
    [2, 4, 1, 'support', 'How do I change my booking time?', 'I booked Ahmed for Saturday but I need Sunday instead. I can’t see a button for it.', 'closed', false, '2026-09-22T18:10:00Z', '2026-09-22T19:00:00Z'],
    [3, 3, 1, 'complaint', 'Technician came an hour late', 'Youssef arrived an hour after the booked time and didn’t call ahead.', 'closed', false, '2026-10-02T17:00:00Z', '2026-10-04T10:30:00Z'],
    [4, 14, 1, 'complaint', 'AC installation is taking too long', 'The installation started on 8 December and still isn’t finished. The money is already paid.', 'in_progress', true, '2026-12-08T16:20:00Z', null],
    [5, 6, null, 'support', 'Payout for my last job is not showing', 'The customer accepted my bid on request #4 but I can’t see the payment anywhere.', 'open', false, '2026-12-09T11:15:00Z', null],
    [6, 10, null, 'support', 'When will my account be verified?', 'I signed up on 8 December and my account still says not verified. I uploaded my diploma.', 'open', false, '2026-12-10T08:45:00Z', null],
    [7, 9, null, 'support', 'Add a category for washing machine parts', 'We sell many washer parts and buyers can’t filter for them.', 'open', false, '2026-12-11T13:30:00Z', null],
  ].map(([ticket_id, author_user_id, assigned_staff_id, ticket_kind, subject, body, status, is_escalated, created_at, closed_at]) => ({ ticket_id, author_user_id, assigned_staff_id, ticket_kind, subject, body, status, is_escalated, created_at, closed_at }))

  // What a staff member did to an account (D-063 lists the action values the fake API writes).
  const staff_manages_user = [
    { staff_id: 1, user_id: 12, action: 'verified', changed_at: '2026-07-01T10:00:00Z' },
    { staff_id: 1, user_id: 6, action: 'verified', changed_at: '2026-07-04T09:30:00Z' },
  ]
  return { support_tickets, staff_manages_user }
}

// One sign-in per area for the demo panel on the sign-in page.
export const DEMO_ACCOUNTS = [
  { area: 'Customer', email: 'mariam.elsayed@techsync.test', name: 'Mariam El-Sayed' },
  { area: 'Technician', email: 'ahmed.mostafa@techsync.test', name: 'Ahmed Mostafa' },
  { area: 'Company', email: 'hany@deltaautocare.test', name: 'Delta Auto Care' },
  { area: 'Staff', email: 'nour.hassan@techsync.test', name: 'Nour Hassan' },
]
