// Rewards for the fake API (report §3.12 rows 35–36, DECISIONS D-075): what Royal Points buy. Points come only from
// badges and challenge rewards; a reward is a discount the account spends them on and uses at checkout.
// `applies_to` says where it can be used: 'services' (a customer's escrow payment for a job), 'orders' (a parts
// order) or 'payouts' (a company's next released payment, D-076). For the first two `discount_egp` is taken off what
// the buyer pays; the payee still receives the full price (TechSync covers the difference), so a payment's `amount`
// keeps equalling the accepted bid or the order total (report §5 item 17). For 'payouts' it is a bonus TechSync adds
// to what the company is paid.
// No other module is imported, so the seed and the handlers can both use this file.

// [reward_id, name, point_cost, discount_egp, applies_to, stock]
const ROWS = [
  [1, 'EGP 50 off a service', 50, 50, 'services', 100],
  [2, 'EGP 150 off a service', 150, 150, 'services', 50],
  [3, 'EGP 400 off a service', 400, 400, 'services', 20],
  [4, 'EGP 50 off a parts order', 50, 50, 'orders', 100],
  [5, 'EGP 200 off a parts order', 200, 200, 'orders', 50],
  [6, 'EGP 500 off a parts order', 500, 500, 'orders', 20],
  [7, 'EGP 100 payout bonus', 100, 100, 'payouts', 50],
  [8, 'EGP 300 payout bonus', 300, 300, 'payouts', 20],
]

export const rewardRows = () => ROWS.map(([reward_id, name, point_cost, discount_egp, applies_to, stock]) => ({ reward_id, name, point_cost, discount_egp, applies_to, stock }))

// Which accounts can use a reward of each kind: services are paid by customers, parts orders are placed by
// technicians (customers may too, but have no parts page). Companies buy nothing, so theirs is a payout bonus.
export const USABLE_BY = { services: ['customer'], orders: ['technician'], payouts: ['company'] }
const kindOf = (t, r) => t.rewards.find((x) => x.reward_id === r.reward_id)?.applies_to
// the buyer's reward on a payment (a payment can also carry the payee company's bonus: one reward per account)
const buyersOn = (t, payment) => t.redemptions.find((x) => x.payment_id === payment.payment_id && x.status === 'fulfilled' && kindOf(t, x) !== 'payouts')
export const canUse = (reward, userType) => (USABLE_BY[reward.applies_to] ?? []).includes(userType)

// The discount a payment got, or 0: the reward behind the redemption used on it, capped at the payment's amount.
export function discountOf(t, payment) {
  const r = buyersOn(t, payment)
  if (!r) return 0
  const reward = t.rewards.find((x) => x.reward_id === r.reward_id)
  return Math.min(Number(reward.discount_egp), Number(payment.amount))
}

// Checks a redemption the buyer wants to use on a checkout of this kind. Returns { redemption } or { message }.
export function usableRedemption(t, userId, redemptionId, kind) {
  if (redemptionId === undefined || redemptionId === null || redemptionId === '') return {}
  const r = t.redemptions.find((x) => x.redemption_id === Number(redemptionId) && x.user_id === userId)
  if (!r) return { message: 'That reward isn’t yours.' }
  if (r.status !== 'pending') return { message: 'That reward has already been used.' }
  const reward = t.rewards.find((x) => x.reward_id === r.reward_id)
  if (reward.applies_to !== kind) return { message: kind === 'services' ? 'That reward is for parts orders, not services.' : 'That reward is for services, not parts orders.' }
  return { redemption: r }
}

// Marks a redemption used on a payment (status pending → fulfilled, report §3.12.2).
export function spendRedemption(redemption, payment) {
  if (!redemption) return
  redemption.status = 'fulfilled'
  redemption.payment_id = payment.payment_id
}

// A refund gives the reward back: the redemption used on the payment is pending again, ready for another checkout.
export function returnRedemption(t, payment) {
  const r = buyersOn(t, payment)
  if (!r) return
  r.status = 'pending'
  r.payment_id = null
}

// The company a released payment pays (D-076): the seller of an order, or the employer of the technician on a job.
function companyPaid(t, payment) {
  if (payment.payee_company_id) return payment.payee_company_id
  return t.technicians.find((x) => x.user_id === payment.payee_technician_id)?.company_id ?? null
}

// When a payment is released, the company it pays gets its oldest waiting payout bonus on it (pending → fulfilled).
export function payBonus(t, payment) {
  const company = companyPaid(t, payment)
  if (!company) return null
  const r = t.redemptions
    .filter((x) => x.user_id === company && x.status === 'pending' && kindOf(t, x) === 'payouts')
    .sort((a, b) => a.redeemed_at.localeCompare(b.redeemed_at) || a.redemption_id - b.redemption_id)[0]
  if (!r) return null
  r.status = 'fulfilled'
  r.payment_id = payment.payment_id
  return r
}

// The payout bonus a payment carried, or 0.
export function bonusOf(t, payment) {
  const r = t.redemptions.find((x) => x.payment_id === payment.payment_id && x.status === 'fulfilled' && kindOf(t, x) === 'payouts')
  return r ? Number(t.rewards.find((x) => x.reward_id === r.reward_id).discount_egp) : 0
}
