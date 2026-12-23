import { delay, http, HttpResponse } from 'msw'
import { notify } from '../notifications.js'
import { db, nextId, save } from '../db.js'
import { awardBadges, progressOf } from '../badges.js'
import { openTo, refreshChallenges } from '../challenges.js'
import { canUse } from '../rewards.js'
import { currentUserId, fail } from './http.js'
import { person } from './staff.js'

// Fake Royal Points and badges endpoints (PLAN.md §4 "Common", §5; DECISIONS D-068): GET /me/points and
// GET /me/badges, GET /leaderboard, GET /challenges and POST /challenges/:id/join (D-069), GET /rewards and
// POST /rewards/:id/redeem (D-075), for customer, technician and company accounts. Shapes: docs/api/CONTRACT.md "Points and badges".

const EARNERS = ['customer', 'technician', 'company']

// Why an account can't use a reward of each kind (D-094; USABLE_BY in mocks/rewards.js).
const NOT_YOURS = {
  services: 'Only customers pay for services, so only they can use this reward.',
  orders: 'Only technicians and customers order parts, so only they can use this reward.',
  payouts: 'Only companies are paid out, so only they can use this reward.',
}

function earner(request) {
  const id = currentUserId(request)
  if (!id) return { error: fail(401, 'Your session has ended. Sign in again.') }
  const t = db()
  const user = t.users.find((u) => u.user_id === id)
  if (!EARNERS.includes(user.user_type)) return { error: fail(403, 'Points are for customer, technician and company accounts.') }
  // Challenge progress and badges keep themselves current (PLAN.md §5 items 4 and 6): a finished challenge is paid
  // and any badge the account now qualifies for is granted before answering. A reward can lift lifetime points over
  // a badge's threshold, so challenges go first.
  // Each award is told to the account, and so is the tier it lifts them into (sp_award_points, migration 021).
  const tierBefore = tierOf(t, lifetimeOf(t, id))
  const paidNow = refreshChallenges(t, id)
  const earnedNow = awardBadges(t, id)
  for (const c of paidNow) notify(t, id, 'challenge_completed', { challenge_id: c.challenge_id, title: c.title })
  for (const b of earnedNow) notify(t, id, 'badge_earned', { badge_id: b.badge_id, name: b.name })
  const tierAfter = tierOf(t, lifetimeOf(t, id))
  if (tierAfter !== tierBefore) notify(t, id, 'tier_changed', { tier_name: tierAfter })
  if (paidNow.length || earnedNow.length) save()
  return { t, user, earnedNow, paidNow }
}

const DAY = 86_400_000
const tierOf = (t, lifetime) => ladder(t).filter((x) => lifetime >= x.min_lifetime_points).at(-1)?.tier_name ?? null
const lifetimeOf = (t, id) => t.points_ledger.filter((l) => l.user_id === id && l.delta > 0).reduce((s, l) => s + l.delta, 0)

// A challenge as the page shows it: whether it is upcoming, running or ended (from its dates; not stored), and this
// account's entry in it.
function challengeView(t, c, userId, now) {
  const uc = t.user_challenges.find((x) => x.user_id === userId && x.challenge_id === c.challenge_id)
  return {
    ...c,
    state: now < c.starts_at ? 'upcoming' : now > c.ends_at ? 'ended' : 'running',
    joined: uc ? { progress: uc.progress, joined_at: uc.joined_at, completed_at: uc.completed_at } : null,
  }
}

const ladder = (t) => [...t.tiers].sort((a, b) => a.min_lifetime_points - b.min_lifetime_points)
const balanceOf = (t, id) => t.points_ledger.filter((l) => l.user_id === id).reduce((s, l) => s + l.delta, 0)

// A redemption as its owner sees it: the reward, and the payment it was used on.
function redemptionView(t, r) {
  const reward = t.rewards.find((x) => x.reward_id === r.reward_id)
  const p = r.payment_id ? t.payments.find((x) => x.payment_id === r.payment_id) : null
  return { ...r, reward, payment: p && { payment_id: p.payment_id, order_id: p.order_id, service_request_id: p.service_request_id, amount: p.amount } }
}

export const pointHandlers = [
  http.get('*/me/points', async ({ request }) => {
    await delay()
    const { t, user, earnedNow, paidNow, error } = earner(request)
    if (error) return error
    const mine = t.points_ledger.filter((l) => l.user_id === user.user_id)
    const lifetime = mine.filter((l) => l.delta > 0).reduce((s, l) => s + l.delta, 0)
    const tiers = ladder(t)
    const i = tiers.findLastIndex((x) => lifetime >= x.min_lifetime_points)
    return HttpResponse.json({
      earned_now: earnedNow.map((b) => b.badge_id),
      paid_now: paidNow.map((c) => ({ challenge_id: c.challenge_id, title: c.title, reward_points: c.reward_points })),
      balance: mine.reduce((s, l) => s + l.delta, 0),
      lifetime,
      tier: tiers[i] ?? null,
      next_tier: tiers[i + 1] ?? null,
      tiers,
      ledger: [...mine].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.ledger_id - a.ledger_id)
        .map(({ ledger_id, delta, reason, source_type, source_id, created_at }) => ({ ledger_id, delta, reason, source_type, source_id, created_at })),
    })
  }),

  http.get('*/me/badges', async ({ request }) => {
    await delay()
    const { t, user, earnedNow, error } = earner(request)
    if (error) return error
    const badges = t.badges.filter((b) => b.category === user.user_type).map((b) => {
      const held = t.user_badges.find((ub) => ub.user_id === user.user_id && ub.badge_id === b.badge_id)
      return { ...b, earned: held ? { earned_date: held.earned_date, points_awarded: held.points_awarded } : null, progress: progressOf(t, user, b) }
    })
    return HttpResponse.json({ badges, earned_now: earnedNow.map((b) => b.badge_id) })
  }),

  // PLAN.md §5 item 8: points earned in the period, ranked within one account type, optionally one governorate.
  // ?period=month (the last 30 days, the default) or all; ?role= a users.user_type (default: the caller's own);
  // ?governorate= a users.address_governorate. Accounts with no points in the period are left out.
  http.get('*/leaderboard', async ({ request }) => {
    await delay()
    const { t, user, error } = earner(request)
    if (error) return error
    const url = new URL(request.url)
    const period = url.searchParams.get('period') === 'all' ? 'all' : 'month'
    const role = url.searchParams.get('role') || user.user_type
    if (!EARNERS.includes(role)) return fail(422, 'Pick customers, technicians or companies.', { role: 'Pick customers, technicians or companies.' })
    const governorate = url.searchParams.get('governorate') || null
    const from = period === 'month' ? new Date(Date.now() - 30 * DAY).toISOString() : null
    const pool = t.users.filter((u) => u.user_type === role && u.is_active)
    const scored = pool
      .filter((u) => !governorate || u.address_governorate === governorate)
      .map((u) => ({ u, points: t.points_ledger.filter((l) => l.user_id === u.user_id && l.delta > 0 && (!from || l.created_at >= from)).reduce((s, l) => s + l.delta, 0) }))
      .filter((x) => x.points > 0)
      .sort((a, b) => b.points - a.points || a.u.user_id - b.u.user_id)
    // competition ranking: equal points share a rank, and the next rank skips (1, 2, 2, 4)
    const rows = scored.map((x) => ({
      rank: scored.findIndex((y) => y.points === x.points) + 1,
      user: { ...person(t, x.u.user_id), address_governorate: x.u.address_governorate },
      points: x.points,
      tier: tierOf(t, lifetimeOf(t, x.u.user_id)),
    }))
    return HttpResponse.json({
      period, role, governorate, from,
      governorates: [...new Set(pool.map((u) => u.address_governorate).filter(Boolean))].sort(),
      rows,
      me: rows.find((r) => r.user.user_id === user.user_id) ?? null,
    })
  }),

  // PLAN.md §5 item 6: the challenges this account can take part in, running first, then upcoming, then ended.
  http.get('*/challenges', async ({ request }) => {
    await delay()
    const { t, user, paidNow, error } = earner(request)
    if (error) return error
    const now = new Date().toISOString()
    const order = { running: 0, upcoming: 1, ended: 2 }
    const challenges = t.challenges.filter((c) => openTo(c, user.user_type)).map((c) => challengeView(t, c, user.user_id, now))
      .sort((a, b) => order[a.state] - order[b.state] || a.ends_at.localeCompare(b.ends_at))
    return HttpResponse.json({ challenges, paid_now: paidNow.map((c) => c.challenge_id) })
  }),

  // What points buy (D-075): the rewards this account can use, and the ones it has redeemed, newest first.
  http.get('*/rewards', async ({ request }) => {
    await delay()
    const { t, user, error } = earner(request)
    if (error) return error
    const balance = balanceOf(t, user.user_id)
    const rewards = t.rewards.filter((r) => canUse(r, user.user_type)).sort((a, b) => a.point_cost - b.point_cost)
    const redemptions = t.redemptions.filter((r) => r.user_id === user.user_id)
      .sort((a, b) => b.redeemed_at.localeCompare(a.redeemed_at) || b.redemption_id - a.redemption_id).map((r) => redemptionView(t, r))
    return HttpResponse.json({ balance, rewards, redemptions })
  }),

  // Spend points on a reward: a pending redemption to use at checkout, a negative ledger row, one off the stock.
  http.post('*/rewards/:id/redeem', async ({ request, params }) => {
    await delay()
    const { t, user, error } = earner(request)
    if (error) return error
    const reward = t.rewards.find((r) => r.reward_id === Number(params.id))
    if (!reward) return fail(404, 'There is no reward with that number.')
    if (!canUse(reward, user.user_type)) return fail(403, NOT_YOURS[reward.applies_to])
    if (reward.stock < 1) return fail(409, 'This reward has run out.')
    const balance = balanceOf(t, user.user_id)
    if (balance < reward.point_cost) return fail(422, `You need ${reward.point_cost - balance} more points for this reward.`)
    const now = new Date().toISOString()
    const redemption = { redemption_id: nextId(t.redemptions, 'redemption_id'), user_id: user.user_id, reward_id: reward.reward_id, redeemed_at: now, status: 'pending', payment_id: null }
    t.redemptions.push(redemption)
    t.points_ledger.push({
      ledger_id: nextId(t.points_ledger, 'ledger_id'), user_id: user.user_id, delta: -reward.point_cost, reason: `Reward: ${reward.name}`,
      rule_id: null, source_type: 'redemptions', source_id: redemption.redemption_id, created_at: now, expires_at: null,
    })
    reward.stock -= 1
    save()
    return HttpResponse.json({ redemption: redemptionView(t, redemption), balance: balance - reward.point_cost }, { status: 201 })
  }),

  // Enrol in a running or upcoming challenge (user_challenges, report §3.12 row 34). Progress counts from now.
  http.post('*/challenges/:id/join', async ({ request, params }) => {
    await delay()
    const { t, user, error } = earner(request)
    if (error) return error
    const c = t.challenges.find((x) => x.challenge_id === Number(params.id))
    if (!c || !openTo(c, user.user_type)) return fail(404, 'There is no challenge with that number for your account.')
    const now = new Date().toISOString()
    if (now > c.ends_at) return fail(422, 'This challenge has ended.')
    if (t.user_challenges.some((x) => x.user_id === user.user_id && x.challenge_id === c.challenge_id)) return fail(409, 'You have already joined this challenge.')
    t.user_challenges.push({ user_id: user.user_id, challenge_id: c.challenge_id, progress: 0, joined_at: now, completed_at: null })
    save()
    return HttpResponse.json({ challenge: challengeView(t, c, user.user_id, now) }, { status: 201 })
  }),
]
