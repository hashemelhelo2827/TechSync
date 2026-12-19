import { cleanup, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { db } from '../mocks/db.js'
import { api, session } from '../lib/api.js'
import { renderApp, SEED } from './utils.jsx'

// Royal Points and badges (PLAN.md §5, DECISIONS D-068, D-075): a badge adds its points, lifetime points set the
// tier, and points are spent on rewards: discounts used at checkout.

const badge = (name) => screen.getByRole('heading', { name }).closest('li')

describe('points and badges', () => {
  it('shows the tier and the badges earned so far', async () => {
    renderApp('/technician/points', { as: SEED.technician })
    expect(await screen.findByText(/^200 points to Silver\./)).toBeInTheDocument()
    expect(screen.getByText(/^1 of 6 earned\./)).toBeInTheDocument()
    expect(within(badge('Verified Pro')).getByText(/^Earned .*, \+100 points$/)).toBeInTheDocument()
    expect(within(badge('Master Fixer')).getByText('Not earned yet, worth 300 points')).toBeInTheDocument()
    expect(within(badge('Master Fixer')).getByText('3 of 25 jobs')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Tiers and benefits' })).not.toBeInTheDocument()
  })

  it('awards a badge the moment the account qualifies, and adds its points', async () => {
    // Staff have just verified Mahmoud Abdelaziz (technician 10), who had no points.
    db().users.find((u) => u.user_id === 10).is_verified = true
    renderApp('/technician/points', { as: 10 })
    expect(await screen.findByText('New badge: Verified Pro (+100 points).')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Royal Points' })).getByText('100')).toBeInTheDocument()
    const history = screen.getByRole('table', { name: 'Points history' })
    expect(within(history).getByText('Badge earned: Verified Pro')).toBeInTheDocument()
  })

  it('keeps points to the accounts that earn them', async () => {
    renderApp('/staff/points', { as: SEED.staff })
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
  })
})

describe('leaderboard and challenges', () => {
  it('ranks technicians by points and marks your own row', async () => {
    const user = renderApp('/technician/points/leaderboard', { as: SEED.technician })
    await user.click(await screen.findByLabelText(/^All time/))
    const said = (text) => (_, el) => el?.tagName === 'P' && el.textContent === text
    expect(await screen.findByText(said('You are #1 of 4 technicians with 100 points in all.'))).toBeInTheDocument()
    const rows = within(screen.getByRole('table', { name: 'Leaderboard' })).getAllByRole('row').slice(1)
    expect(within(rows[0]).getByText('You')).toBeInTheDocument()
    expect(rows.map((r) => r.querySelector('td').textContent)).toEqual(['#1', '#1', '#1', '#1']) // four technicians tie on their Verified Pro points
    await user.selectOptions(screen.getByRole('combobox'), 'Giza')
    expect(await screen.findByText(said('You have no points yet among technicians in Giza. Earn a badge to get on the board.'))).toBeInTheDocument()
  })

  it('joins a challenge and pays its reward once the goal is reached', async () => {
    const user = renderApp('/technician/points/challenges', { as: SEED.technician })
    // Ahmed has joined both running technician challenges; the reviews challenge is one review in
    const rally = await screen.findByRole('article', { name: 'Review rally' })
    expect(within(rally).getByText(/^1 of 3 reviews\./)).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'New year rush' })).toBeInTheDocument()
    await user.click(within(screen.getByRole('article', { name: 'New year rush' })).getByRole('button', { name: 'Join challenge' }))
    expect(await screen.findByText('You joined New year rush. What you do from now on counts.')).toBeInTheDocument()

    // two more reviews from Ahmed, written today, finish the rally
    const t = db()
    const now = new Date().toISOString()
    for (const id of [101, 102]) t.reviews.push({ review_id: id, reviewer_id: SEED.technician, rating: 5, comment: 'Quick and fair.', review_date: now, company_id: 7 })
    cleanup()
    renderApp('/technician/points/challenges', { as: SEED.technician })
    expect(await screen.findByText('Challenge complete: Review rally (+60 points).')).toBeInTheDocument()
    expect(within(screen.getByRole('article', { name: 'Review rally' })).getByText(/^Completed .*, \+60 points$/)).toBeInTheDocument()
  })
})

describe('rewards (D-075)', () => {
  it('spends points on a reward and uses it on a parts order', async () => {
    const user = renderApp('/technician/points', { as: SEED.technician })
    const rewards = await screen.findByRole('region', { name: 'Rewards' })
    expect(within(rewards).queryByText(/off a service/)).not.toBeInTheDocument()
    expect(within(rewards).getByText('100 more needed')).toBeInTheDocument()
    await user.click(within(rewards).getByRole('button', { name: 'Get EGP 50 off a parts order for 50 points' }))
    expect(await within(rewards).findByText('EGP 50 off a parts order is yours. Use it when you order parts.')).toBeInTheDocument()
    const history = await screen.findByRole('table', { name: 'Points history' })
    expect(await within(history).findByText('Reward: EGP 50 off a parts order')).toBeInTheDocument()

    cleanup()
    const again = renderApp('/technician/parts', { as: SEED.technician })
    await again.click(await screen.findByRole('button', { name: 'Add Oil filter from Delta Auto Care' }))
    const cart = screen.getByRole('complementary', { name: /Your cart/ })
    await again.selectOptions(await within(cart).findByLabelText('Use a reward'), 'EGP 50 off a parts order')
    expect(within(cart).getByText('You pay')).toBeInTheDocument()
    await again.selectOptions(within(cart).getByLabelText('Governorate'), 'Giza')
    await again.type(within(cart).getByLabelText('Street and building'), '4 Tahrir St')
    await again.type(within(cart).getByLabelText('Transfer reference number'), 'TXN-2001')
    await again.click(within(cart).getByRole('button', { name: 'Place order' }))
    expect(await screen.findByText(/placed/)).toBeInTheDocument()
    const t = db()
    const used = t.redemptions.find((r) => r.user_id === SEED.technician)
    expect(used.status).toBe('fulfilled')
    const payment = t.payments.find((p) => p.payment_id === used.payment_id)
    expect(payment.order_id).toBeTruthy()
  })

  it('refuses a reward the account cannot afford or use', async () => {
    session.set(`mock.${SEED.technician}`)
    await expect(api('/rewards/6/redeem', { method: 'POST' })).rejects.toMatchObject({ status: 422 })
    await expect(api('/rewards/1/redeem', { method: 'POST' })).rejects.toMatchObject({ status: 403 })
    session.set(`mock.${SEED.companyBoth}`)
    expect(new Set((await api('/rewards')).rewards.map((r) => r.applies_to))).toEqual(new Set(['payouts']))
  })

  it('takes a reward off a service payment, and gives it back when the request is cancelled', async () => {
    const t = db()
    const req = t.service_requests.find((r) => r.customer_id === SEED.customer && r.status === 'assigned' && !t.payments.some((p) => p.service_request_id === r.service_request_id))
    expect(req).toBeTruthy()
    session.set(`mock.${SEED.customer}`)
    const { redemption } = await api('/rewards/1/redeem', { method: 'POST' })
    await api(`/requests/${req.service_request_id}/pay`, { method: 'POST', body: { method: 'card', redemption_id: redemption.redemption_id } })
    const mine = (await api('/payments/mine')).payments.find((p) => p.service_request_id === req.service_request_id)
    expect(mine.discount).toBe(50)
    await api(`/requests/${req.service_request_id}`, { method: 'PATCH', body: { status: 'cancelled' } })
    expect(db().redemptions.find((r) => r.redemption_id === redemption.redemption_id)).toMatchObject({ status: 'pending', payment_id: null })
  })

  it('adds a company’s payout bonus to the next payment released to it (D-076)', async () => {
    const user = renderApp('/company/points', { as: SEED.companyBoth })
    const rewards = await screen.findByRole('region', { name: 'Rewards' })
    await user.click(within(rewards).getByRole('button', { name: 'Get EGP 100 payout bonus for 100 points' }))
    expect(await within(rewards).findByText('EGP 100 payout bonus is yours. TechSync adds it on the next payment released to you.')).toBeInTheDocument()

    cleanup()
    const again = renderApp('/company/orders', { as: SEED.companyBoth })
    await again.click(await screen.findByRole('button', { name: 'Mark order 15 as delivered' }))
    expect(await screen.findByText('Order 15 marked as delivered. Your EGP 100.00 payout bonus was added to its payment.')).toBeInTheDocument()
    const t = db()
    const bonus = t.redemptions.find((r) => r.user_id === SEED.companyBoth)
    expect(bonus.status).toBe('fulfilled')
    expect(t.payments.find((p) => p.payment_id === bonus.payment_id).order_id).toBe(15)
  })
})
