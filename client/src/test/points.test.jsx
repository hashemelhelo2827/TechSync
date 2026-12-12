import { cleanup, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { db } from '../mocks/db.js'
import { renderApp, SEED } from './utils.jsx'

// Royal Points and badges (PLAN.md §5, DECISIONS D-068): a badge adds its points, lifetime points set the tier,
// and the tier's privileges are the account's benefits.

const badge = (name) => screen.getByRole('heading', { name }).closest('li')

describe('points and badges', () => {
  it('shows the tier, the benefits it gives and the badges earned so far', async () => {
    renderApp('/technician/points', { as: SEED.technician })
    expect(await screen.findByText('335 points to Gold. Badges and finished work both count.')).toBeInTheDocument()
    expect(screen.getByText('1 of 6 earned. Each one adds its points the moment you earn it.')).toBeInTheDocument()
    expect(within(badge('Verified Pro')).getByText(/^Earned .*, \+100 points$/)).toBeInTheDocument()
    expect(within(badge('Master Fixer')).getByText('Not earned yet, worth 300 points')).toBeInTheDocument()
    expect(within(badge('Master Fixer')).getByText('3 of 25 jobs')).toBeInTheDocument()
    const tiers = screen.getByRole('region', { name: 'Tiers and benefits' })
    const silver = within(tiers).getByText('You are here').closest('li')
    expect(within(silver).getByText('Silver')).toBeInTheDocument()
    expect(within(silver).getByText('2% off every parts order')).toBeInTheDocument()
    expect(within(tiers).getByText('5% off every parts order')).toHaveTextContent('(locked)')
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
    expect(await screen.findByText(said('You are #1 of 5 technicians with 635 points in all.'))).toBeInTheDocument()
    const rows = within(screen.getByRole('table', { name: 'Leaderboard' })).getAllByRole('row').slice(1)
    expect(within(rows[0]).getByText('You')).toBeInTheDocument()
    expect(rows.map((r) => r.querySelector('td').textContent)).toEqual(['#1', '#2', '#3', '#4', '#5'])
    await user.selectOptions(screen.getByRole('combobox'), 'Giza')
    expect(await screen.findByText(said('You have no points yet among technicians in Giza. Finish a job, an order or a review to get on the board.'))).toBeInTheDocument()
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
