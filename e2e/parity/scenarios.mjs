// The parity scenario, one group per PLAN.md §4 area. Each group gets the side (`s.call`) and a context
// shared by the groups that follow it. Both sides run the same steps in the same order.

let phoneSeq = 0
const phone = () => `01${String(Date.now()).slice(-6)}${String(++phoneSeq).padStart(3, '0')}`
const days = (n, h = 10) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); d.setUTCHours(h, 0, 0, 0); return d.toISOString() }
const loc = { location_governorate: 'Cairo', location_district: 'Maadi', location_city: 'Cairo', location_street: '9 St' }
const PW = 'password123'

async function register(s, ctx, key, body) {
  const r = await s.call(`register ${key}`, 'POST', '/auth/register', null, { email: `${key}.${s.tag}@x.test`, phone_number: phone(), password: PW, first_name: key, last_name: 'Test', ...body })
  ctx[key] = { token: r.data?.token, id: r.data?.user?.user_id, email: `${key}.${s.tag}@x.test` }
  return ctx[key]
}

const company = (s, extra = {}) => ({ user_type: 'company', company_type: 'both', company_name: `Co ${extra.n ?? ''}${s.tag}`, registration_number: `R${extra.n ?? ''}${s.tag}`, tax_number: `T${extra.n ?? ''}${s.tag}`, owner_first_name: 'Kim', owner_last_name: 'Co', website: null, business_category: null, ...extra.body })

export const groups = [
  ['accounts', async (s, ctx) => {
    await register(s, ctx, 'cust', { user_type: 'customer' })
    await register(s, ctx, 'tech', { user_type: 'technician', years_of_experience: 4, skills: ['Plumbing', 'Wiring'], qualifications: ['Cert A'], pending_company_name: null })
    await register(s, ctx, 'co', company(s))
    await register(s, ctx, 'tech2', { user_type: 'technician', years_of_experience: 1, skills: ['Painting'], qualifications: [], pending_company_name: `co ${s.tag}`.replace('co ', 'Co ') })
    await register(s, ctx, 'supp', company(s, { n: 2, body: { company_type: 'supplier_only' } }))
    await register(s, ctx, 'fixco', company(s, { n: 3, body: { company_type: 'technician_only' } }))
    const { cust, co } = ctx
    await s.call('login ok', 'POST', '/auth/login', null, { email: cust.email, password: PW })
    await s.call('login bad', 'POST', '/auth/login', null, { email: cust.email, password: 'wrongpass1' })
    await s.call('me', 'GET', '/auth/me', cust.token)
    await s.call('me no token', 'GET', '/auth/me', null)
    await s.call('put me', 'PUT', '/me', cust.token, { bio: 'Hello', ...Object.fromEntries(Object.entries(loc).map(([k, v]) => [k.replace('location', 'address'), v])) })
    await s.call('put me company 403', 'PUT', '/me', co.token, { bio: 'x' })
    await s.call('put me blank name', 'PUT', '/me', cust.token, { first_name: ' ' })
    await s.call('password bad current', 'PUT', '/me/password', cust.token, { current_password: 'nope12345', new_password: 'password456' })
    await s.call('password ok', 'PUT', '/me/password', cust.token, { current_password: PW, new_password: 'password456' })
  }],

  ['job loop', async (s, ctx) => {
    const C = ctx.cust.token, T = ctx.tech.token, T_id = ctx.tech.id
    const svc = await s.call('services', 'GET', '/services', C)
    const service_id = svc.data?.services?.[0]?.service_id
    ctx.service_id = service_id
    await s.call('tech get profile', 'GET', '/me/technician', T)
    await s.call('tech put profile', 'PUT', '/me/technician', T, { bio: 'Fixes things', skills: ['Plumbing', 'plumbing', 'Wiring'] })
    const slot1 = await s.call('slot create', 'POST', '/technicians/me/slots', T, { start_time: days(2, 9), end_time: days(2, 11), is_blocked: false })
    const slot2 = await s.call('slot create 2', 'POST', '/technicians/me/slots', T, { start_time: days(2, 12), end_time: days(2, 13), is_blocked: false })
    await s.call('slot overlap', 'POST', '/technicians/me/slots', T, { start_time: days(2, 10), end_time: days(2, 12), is_blocked: false })
    await s.call('slot past', 'POST', '/technicians/me/slots', T, { start_time: '2020-01-01T10:00:00Z', end_time: '2020-01-01T11:00:00Z', is_blocked: false })
    await s.call('slots', 'GET', '/technicians/me/slots', T)
    await s.call('tech search', 'GET', '/technicians?skill=plumb', C)
    await s.call('tech profile', 'GET', `/technicians/${T_id}`, C)
    await s.call('tech profile 404', 'GET', '/technicians/999999', C)

    const posted = await s.call('request post', 'POST', '/requests', C, { service_id, priority_level: 'normal', budget: 500, ...loc })
    await s.call('request post bad', 'POST', '/requests', C, { service_id, priority_level: 'whenever', budget: -3 })
    const R = posted.data?.request?.service_request_id
    ctx.request_id = R
    await s.call('open requests', 'GET', '/requests/open', T)
    const bid = await s.call('bid', 'POST', `/requests/${R}/bids`, T, { bid_type: 'fixed', proposed_price: 450, estimated_minutes: 90 })
    await s.call('bid again', 'POST', `/requests/${R}/bids`, T, { bid_type: 'fixed', proposed_price: 440, estimated_minutes: 90 })
    await s.call('request detail cust', 'GET', `/requests/${R}`, C)
    await s.call('accept bid', 'POST', `/bids/${bid.data?.bid?.bid_id}/accept`, C)
    await s.call('pay cash', 'POST', `/requests/${R}/pay`, C, { method: 'cash' })
    await s.call('pay card', 'POST', `/requests/${R}/pay`, C, { method: 'card' })
    await s.call('start', 'PATCH', `/jobs/${R}/status`, T, { status: 'in_progress' })
    await s.call('complete no invoice', 'PATCH', `/jobs/${R}/status`, T, { status: 'completed' })
    await s.call('invoice', 'POST', `/jobs/${R}/invoice`, T)
    await s.call('complete', 'PATCH', `/jobs/${R}/status`, T, { status: 'completed' })
    await s.call('review', 'POST', '/reviews', C, { technician_id: T_id, service_request_id: R, rating: 5, comment: 'Great' })
    await s.call('review again', 'POST', '/reviews', C, { technician_id: T_id, service_request_id: R, rating: 4 })

    const direct = await s.call('book slot', 'POST', '/requests', C, { service_id, priority_level: 'urgent', slot_id: slot1.data?.slot?.slot_id, ...loc })
    await s.call('book taken slot', 'POST', '/requests', C, { service_id, priority_level: 'urgent', slot_id: slot1.data?.slot?.slot_id, ...loc })
    const D = direct.data?.request?.service_request_id
    await s.call('accept booking', 'POST', `/requests/${D}/accept`, T, { proposed_price: 300, estimated_minutes: 60 })
    const direct2 = await s.call('book slot 2', 'POST', '/requests', C, { service_id, priority_level: 'low', slot_id: slot2.data?.slot?.slot_id, ...loc })
    await s.call('decline booking', 'POST', `/requests/${direct2.data?.request?.service_request_id}/decline`, T)
    await s.call('cancel', 'PATCH', `/requests/${D}`, C, { status: 'cancelled' })
    await s.call('requests mine cust', 'GET', '/requests/mine', C)
    await s.call('requests mine tech', 'GET', '/requests/mine', T)
    await s.call('payments mine cust', 'GET', '/payments/mine', C)
    await s.call('stats', 'GET', '/me/stats', T)
  }],

  ['company', async (s, ctx) => {
    const K = ctx.co.token, C = ctx.cust.token, T = ctx.tech.token
    await s.call('company me', 'GET', '/companies/me', K)
    await s.call('company me as cust 403', 'GET', '/companies/me', C)
    await s.call('company put', 'PUT', '/companies/me', K, { bio: 'We sell parts', website: `https://${s.tag}.test`, address_governorate: 'Giza' })
    await s.call('company put taken', 'PUT', '/companies/me', K, { company_name: `Co 2${s.tag}`, first_name: '' })
    await s.call('company put bad type', 'PUT', '/companies/me', K, { company_type: 'nope' })
    const part = await s.call('add part', 'POST', '/companies/me/parts', K, { name: 'Valve', brand: `B${s.tag}`, model_number: `M${s.tag}`, colour: 'red', weight_grams: 300, unit_price: 120, stock_qty: 10, reorder_level: 2, is_listed: true })
    await s.call('add part again', 'POST', '/companies/me/parts', K, { name: 'Valve', brand: `b${s.tag}`, model_number: `m${s.tag}`, unit_price: 99, stock_qty: 1, reorder_level: 0 })
    await s.call('add part bad', 'POST', '/companies/me/parts', K, { name: '', unit_price: 0, stock_qty: -1, reorder_level: 1.5, weight_grams: 'x' })
    await s.call('supplier adds shared part', 'POST', '/companies/me/parts', ctx.supp.token, { name: 'Valve', brand: `B${s.tag}`, model_number: `M${s.tag}`, unit_price: 110, stock_qty: 4, reorder_level: 1 })
    await s.call('fixco inventory 403', 'GET', '/companies/me/inventory', ctx.fixco.token)
    const partId = part.data?.item?.part_id
    await s.call('inventory', 'GET', '/companies/me/inventory', K)
    await s.call('inventory put', 'PUT', '/companies/me/inventory', K, { part_id: partId, unit_price: 125.555, stock_qty: 12 })
    await s.call('inventory put bad', 'PUT', '/companies/me/inventory', K, { part_id: partId, stock_qty: -2 })
    await s.call('inventory put 404', 'PUT', '/companies/me/inventory', K, { part_id: 999999, stock_qty: 2 })

    const line = { company_id: ctx.co.id, items: [{ part_id: partId, qty: 2 }], ...loc, method: 'card' }
    await s.call('parts catalog', 'GET', `/parts?q=${encodeURIComponent(`B${s.tag}`)}`, C)
    const o1 = await s.call('order', 'POST', '/orders', C, line)
    const o2 = await s.call('order tech', 'POST', '/orders', T, { ...line, method: 'cash' })
    await s.call('order over stock', 'POST', '/orders', C, { ...line, items: [{ part_id: partId, qty: 9999 }] })
    await s.call('orders mine', 'GET', '/orders/mine', C)
    await s.call('company orders', 'GET', '/companies/me/orders', K)
    const O1 = o1.data?.order?.order_id, O2 = o2.data?.order?.order_id
    await s.call('deliver placed', 'PATCH', `/companies/me/orders/${O1}`, K, { status: 'delivered' })
    await s.call('ship', 'PATCH', `/companies/me/orders/${O1}`, K, { status: 'shipped' })
    await s.call('deliver', 'PATCH', `/companies/me/orders/${O1}`, K, { status: 'delivered' })
    await s.call('cancel', 'PATCH', `/companies/me/orders/${O2}`, K, { status: 'cancelled' })
    await s.call('order 404', 'PATCH', `/companies/me/orders/999999`, K, { status: 'shipped' })
    await s.call('inventory after', 'GET', '/companies/me/inventory', K)
    await s.call('orders mine after', 'GET', '/orders/mine', T)

    await s.call('technicians', 'GET', '/companies/me/technicians', K)
    await s.call('technicians supplier 403', 'GET', '/companies/me/technicians', ctx.supp.token)
    await s.call('answer bad decision', 'POST', '/companies/me/technicians', K, { technician_id: ctx.tech2.id, decision: 'maybe' })
    await s.call('answer accept', 'POST', '/companies/me/technicians', K, { technician_id: ctx.tech2.id, decision: 'accept' })
    await s.call('answer again 404', 'POST', '/companies/me/technicians', K, { technician_id: ctx.tech2.id, decision: 'accept' })
    await s.call('technicians after', 'GET', '/companies/me/technicians', K)
    await s.call('reviews', 'GET', '/companies/me/reviews', K)
    await s.call('sales', 'GET', '/companies/me/sales', K)
    await s.call('sales supplier', 'GET', '/companies/me/sales', ctx.supp.token)
  }],

  ['staff login', async (s, ctx) => {
    const { email, password } = await s.staff()
    const r = await s.call('staff login', 'POST', '/auth/login', null, { email, password })
    ctx.staff = { token: r.data?.token, id: r.data?.user?.user_id }
  }],

  ['reports', async (s, ctx) => {
    const S = ctx.staff.token
    await s.call('reports cust 403', 'GET', '/reports', ctx.cust.token)
    await s.call('reports', 'GET', '/reports', S)
    await s.call('reports ranged', 'GET', '/reports?from=2020-01-01&to=2099-12-31', S)
    for (const key of ['revenue', 'jobs', 'ratings', 'bids', 'users', 'escrow', 'points', 'tiers']) {
      await s.call(`managerial ${key}`, 'GET', `/reports/managerial/${key}`, S)
    }
    await s.call('managerial empty range', 'GET', '/reports/managerial/revenue?from=1990-01-01&to=1990-01-02', S)
    await s.call('managerial 404', 'GET', '/reports/managerial/nope', S)
    for (const [key, by] of [['order_lines', 'company'], ['service_jobs', 'technician'], ['points_ledger', 'source']]) {
      await s.call(`detailed ${key}`, 'GET', `/reports/detailed/${key}`, S)
      await s.call(`detailed ${key} by ${by}`, 'GET', `/reports/detailed/${key}?group_by=${by}`, S)
    }
    await s.call('detailed bad group', 'GET', '/reports/detailed/order_lines?group_by=qty', S)
    await s.call('detailed 404', 'GET', '/reports/detailed/nope', S)
  }],

  ['points', async (s, ctx) => {
    const C = ctx.cust.token, T = ctx.tech.token, K = ctx.co.token
    await s.call('points cust', 'GET', '/me/points', C)
    await s.call('badges cust', 'GET', '/me/badges', C)
    await s.call('badges tech', 'GET', '/me/badges', T)
    await s.call('badges company', 'GET', '/me/badges', K)
    await s.call('points company', 'GET', '/me/points', K)
    await s.call('leaderboard', 'GET', '/leaderboard', C)
    await s.call('leaderboard all techs cairo', 'GET', '/leaderboard?period=all&role=technician&governorate=Cairo', C)
    await s.call('leaderboard bad role', 'GET', '/leaderboard?role=staff', C)
    const list = await s.call('challenges cust', 'GET', '/challenges', C)
    await s.call('challenges tech', 'GET', '/challenges', T)
    await s.call('challenges company', 'GET', '/challenges', K)
    const pick = (title) => list.data?.challenges?.find((c) => c.title === title)?.challenge_id
    await s.call('join rally', 'POST', `/challenges/${pick('Review rally')}/join`, C)
    await s.call('join rally again', 'POST', `/challenges/${pick('Review rally')}/join`, C)
    await s.call('join ended', 'POST', `/challenges/${pick('Autumn starter')}/join`, C)
    await s.call('join tech-only', 'POST', '/challenges/1/join', C)
    const rewards = await s.call('rewards cust', 'GET', '/rewards', C)
    const companyRewards = await s.call('rewards company', 'GET', '/rewards', K)
    const payout = companyRewards.data?.rewards?.[0]?.reward_id
    const cheapest = rewards.data?.rewards?.[0]?.reward_id
    await s.call('redeem', 'POST', `/rewards/${cheapest}/redeem`, C)
    await s.call('redeem short', 'POST', `/rewards/${cheapest}/redeem`, C)
    await s.call('redeem payouts as cust', 'POST', `/rewards/${payout}/redeem`, C)
    await s.call('redeem 404', 'POST', '/rewards/999999/redeem', C)
    await s.call('rewards after', 'GET', '/rewards', C)
    await s.call('points after', 'GET', '/me/points', C)
  }],

  ['chats', async (s, ctx) => {
    const C = ctx.cust.token, T = ctx.tech.token, K = ctx.co.token
    await s.call('chats empty-ish', 'GET', '/chats', T)
    await s.call('chat blank', 'POST', '/chats', C, { receiver_id: ctx.tech.id, content: '  ' })
    await s.call('chat self', 'POST', '/chats', C, { receiver_id: ctx.cust.id, content: 'hi' })
    await s.call('chat nobody', 'POST', '/chats', C, { receiver_id: 999999, content: 'hi' })
    const first = await s.call('chat start', 'POST', '/chats', C, { receiver_id: ctx.tech.id, content: 'Hello tech' })
    await s.call('chat reuse from other side', 'POST', '/chats', T, { receiver_id: ctx.cust.id, content: 'Hello back' })
    const id = first.data?.chat?.session_id
    await s.call('chats cust', 'GET', '/chats', C)
    await s.call('read', 'GET', `/chats/${id}/messages`, C)
    await s.call('read as outsider', 'GET', `/chats/${id}/messages`, K)
    await s.call('send', 'POST', `/chats/${id}/messages`, T, { content: 'On my way' })
    await s.call('send blank', 'POST', `/chats/${id}/messages`, T, { content: '' })
    await s.call('close bad status', 'PATCH', `/chats/${id}`, C, { status: 'deleted' })
    await s.call('close', 'PATCH', `/chats/${id}`, C, { status: 'closed' })
    await s.call('reopen', 'PATCH', `/chats/${id}`, C, { status: 'open' })
    await s.call('send closed', 'POST', `/chats/${id}/messages`, T, { content: 'still there?' })
    await s.call('archive', 'PATCH', `/chats/${id}`, T, { status: 'archived' })
    await s.call('chat new after close', 'POST', '/chats', C, { receiver_id: ctx.tech.id, content: 'New topic' })
    await s.call('support', 'POST', '/chats', K, { to_support: true, content: 'Need help with an order' })
    await s.call('staff chats', 'GET', '/chats', ctx.staff.token)
  }],
  ['staff', async (s, ctx) => {
    const S = ctx.staff.token, C = ctx.cust.token
    await s.call('staff users as cust', 'GET', '/staff/users', C)
    await s.call('support as cust', 'GET', '/support/tickets', C)
    await s.call('staff users techs', 'GET', `/staff/users?type=technician&q=${s.tag}`, S)
    await s.call('staff users q', 'GET', `/staff/users?q=cust.${s.tag}`, S)
    await s.call('account tech', 'GET', `/support/users/${ctx.tech.id}`, S)
    await s.call('account company', 'GET', `/support/users/${ctx.co.id}`, S)
    await s.call('account cust', 'GET', `/support/users/${ctx.cust.id}`, S)
    await s.call('account 404', 'GET', '/support/users/999999', S)
    await s.call('verify tech', 'PATCH', `/staff/users/${ctx.tech.id}`, S, { is_verified: true, is_active: false })
    await s.call('reactivate tech', 'PATCH', `/staff/users/${ctx.tech.id}`, S, { is_active: true })
    await s.call('disable self', 'PATCH', `/staff/users/${ctx.staff.id}`, S, { is_active: false })
    await s.call('manage 404', 'PATCH', '/staff/users/999999', S, { is_active: false })
    await s.call('admin bad', 'POST', '/staff/admins', S, { first_name: ' ', password: 'short' })
    await s.call('admin taken', 'POST', '/staff/admins', S, { first_name: 'A', last_name: 'B', email: `cust.${s.tag}@x.test`, phone_number: '0100', password: 'longenough' })
    await s.call('admin create', 'POST', '/staff/admins', S, { first_name: 'Ada', last_name: 'Min', email: `admin.${s.tag}@x.test`, phone_number: phone(), password: 'longenough', department_shift: 'Night' })
    await s.call('payments', 'GET', '/staff/payments', S)
    await s.call('disputes', 'GET', '/staff/disputes', S)
    await s.call('dispute 404', 'PATCH', '/staff/disputes/999999', S, { status: 'resolved' })
    await s.call('support requests', 'GET', '/support/requests', S)
    await s.call('tickets', 'GET', '/support/tickets', S)
    await s.call('ticket 404', 'PATCH', '/support/tickets/999999', S, { status: 'closed' })

    const R = await s.call('reward bad', 'POST', '/staff/rewards', S, { name: '', point_cost: 0, discount_egp: 1.234, applies_to: 'x', stock: -1 })
    const r = await s.call('reward create', 'POST', '/staff/rewards', S, { name: `Voucher ${s.tag}`, point_cost: '50', discount_egp: '25.5', applies_to: 'services', stock: 3 })
    const rid = r.data?.reward?.reward_id
    await s.call('reward dup name', 'POST', '/staff/rewards', S, { name: `voucher ${s.tag}`, point_cost: 50, discount_egp: 25, applies_to: 'services', stock: 3 })
    await s.call('reward patch', 'PATCH', `/staff/rewards/${rid}`, S, { stock: 0 })
    await s.call('reward patch bad', 'PATCH', `/staff/rewards/${rid}`, S, { point_cost: 20000 })
    await s.call('reward 404', 'PATCH', '/staff/rewards/999999', S, { stock: 1 })
    await s.call('rewards list', 'GET', '/staff/rewards', S)
    await s.call('reward delete', 'DELETE', `/staff/rewards/${rid}`, S)
    await s.call('reward delete 404', 'DELETE', `/staff/rewards/${rid}`, S)

    await s.call('badges list', 'GET', '/staff/badges', S)
    await s.call('badge bad', 'POST', '/staff/badges', S, { name: '', category: 'staff', tier_label: 'Iron', metric: 'verified', threshold: 3, points_value: -1, icon_url: 'x.png' })
    await s.call('badge wrong metric', 'POST', '/staff/badges', S, { name: `B ${s.tag}`, criteria: 'c', category: 'customer', tier_label: 'Gold', metric: 'active_listings', threshold: 3, points_value: 10, icon_url: `/badges/b-${s.tag}.svg` })
    const b = await s.call('badge create', 'POST', '/staff/badges', S, { name: `B ${s.tag}`, criteria: 'Do things', category: 'company', tier_label: 'Gold', metric: 'active_listings', threshold: 3, points_value: 10, icon_url: `/badges/b-${s.tag}.svg` })
    const bid = b.data?.badge?.badge_id
    await s.call('badge patch', 'PATCH', `/staff/badges/${bid}`, S, { name: `B2 ${s.tag}`, criteria: 'Do more', category: 'company', tier_label: 'Royal', metric: 'active_listings', threshold: 4, points_value: 20, icon_url: `/badges/b-${s.tag}.svg` })
    await s.call('badge delete', 'DELETE', `/staff/badges/${bid}`, S)
    await s.call('badge delete 404', 'DELETE', '/staff/badges/999999', S)

    await s.call('challenges list', 'GET', '/staff/challenges', S)
    await s.call('challenge bad', 'POST', '/staff/challenges', S, { title: '', metric: 'x', target_value: 0, reward_points: 0, starts_at: '2027-01-10', ends_at: '2027-01-01' })
    const c = await s.call('challenge create', 'POST', '/staff/challenges', S, { title: `Ch ${s.tag}`, metric: 'reviews_written', target_value: 2, reward_points: 30, starts_at: '2020-01-01', ends_at: '2099-01-01' })
    const cid = c.data?.challenge?.challenge_id
    await s.call('challenge join', 'POST', `/challenges/${cid}/join`, C)
    await s.call('challenge locked', 'PATCH', `/staff/challenges/${cid}`, S, { title: 'Renamed', metric: 'jobs_completed', target_value: 9, reward_points: 30, starts_at: '2020-01-02', ends_at: '2099-01-01' })
    await s.call('challenge rename', 'PATCH', `/staff/challenges/${cid}`, S, { title: `Ch2 ${s.tag}`, metric: 'reviews_written', target_value: 2, reward_points: 40, starts_at: '2020-01-01', ends_at: '2099-06-01' })
    await s.call('challenge delete joined', 'DELETE', `/staff/challenges/${cid}`, S)
  }],
  // D-106. The kinds each account was sent by the job loop and the orders must match exactly. Award kinds are left
  // out: the server grants at the domain event and the fake API on the next points read (D-094).
  ['notifications', async (s, ctx) => {
    const AWARDS = ['badge_earned', 'challenge_completed', 'tier_changed']
    for (const key of ['cust', 'tech', 'co', 'staff']) {
      const r = await s.call(`notifications ${key}`, 'GET', '/me/notifications', ctx[key].token)
      s.note(`notification kinds ${key}`, (r.data?.notifications ?? []).map((n) => n.kind).filter((k) => !AWARDS.includes(k)).sort().join(','))
    }
    await s.call('notifications no token', 'GET', '/me/notifications', null)
    const first = (await s.call('notifications cust again', 'GET', '/me/notifications', ctx.cust.token)).data?.notifications?.[0]
    await s.call('notification mark bad', 'PATCH', `/me/notifications/${first?.notification_id}`, ctx.cust.token, { is_read: 'yes' })
    await s.call('notification not mine', 'PATCH', `/me/notifications/${first?.notification_id}`, ctx.tech.token, { is_read: true })
    await s.call('notification 404', 'PATCH', '/me/notifications/999999', ctx.cust.token, { is_read: true })
    await s.call('notification mark', 'PATCH', `/me/notifications/${first?.notification_id}`, ctx.cust.token, { is_read: true })
    await s.call('notifications read all', 'POST', '/me/notifications/read-all', ctx.cust.token)
    const after = await s.call('notifications after', 'GET', '/me/notifications', ctx.cust.token)
    s.note('notifications unread after', String(after.data?.unread))
  }],
]
