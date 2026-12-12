import { cleanup, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { api, session } from '../lib/api.js'
import { db } from '../mocks/db.js'
import { renderApp, SEED } from './utils.jsx'

// The staff points rule builder (PLAN.md §5 item 8, DECISIONS D-070, D-075): rewards, badges and challenges.

describe('points rule builder', () => {
  it('adds a reward that accounts can buy straight away', async () => {
    const user = renderApp('/staff/rules?item=new', { as: SEED.staff })
    const form = await screen.findByRole('form', { name: 'New reward' })
    await user.type(within(form).getByLabelText('Name'), 'EGP 100 off a service')
    await user.selectOptions(within(form).getByLabelText('Used on'), 'services')
    await user.type(within(form).getByLabelText('Points it costs'), '90')
    await user.type(within(form).getByLabelText('Worth (EGP)'), '100')
    await user.type(within(form).getByLabelText('How many are left'), '30')
    await user.click(within(form).getByRole('button', { name: 'Add reward' }))
    expect(await screen.findByText('EGP 100 off a service added. Accounts can get it now.')).toBeInTheDocument()

    session.set(`mock.${SEED.customer}`)
    expect((await api('/rewards')).rewards.map((r) => r.name)).toContain('EGP 100 off a service')
  })

  it('keeps a bought reward’s value and refuses to delete it', async () => {
    db().redemptions.push({ redemption_id: 1, user_id: SEED.customer, reward_id: 2, status: 'pending', redeemed_at: new Date().toISOString(), payment_id: null })
    renderApp('/staff/rules?item=2', { as: SEED.staff })
    const form = await screen.findByRole('form', { name: 'EGP 150 off a service' })
    expect(within(form).queryByLabelText('Worth (EGP)')).not.toBeInTheDocument()
    expect(within(form).queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument()
    session.set(`mock.${SEED.staff}`)
    await expect(api('/staff/rewards/2', { method: 'DELETE' })).rejects.toMatchObject({ status: 409 })
  })

  it('adds a badge that accounts who already qualify receive', async () => {
    const user = renderApp('/staff/rules?tab=badges&item=new', { as: SEED.staff })
    const form = await screen.findByRole('form', { name: 'New badge' })
    await user.type(within(form).getByLabelText('Name'), 'Point Collector')
    await user.type(within(form).getByLabelText('What earns it'), 'Reach 100 lifetime points.')
    await user.selectOptions(within(form).getByLabelText('Who can earn it'), 'technician')
    await user.selectOptions(within(form).getByLabelText('What is counted'), 'lifetime_points')
    await user.type(within(form).getByLabelText('Target'), '100')
    await user.type(within(form).getByLabelText('Points'), '75')
    await user.click(within(form).getByRole('button', { name: 'Add badge' }))
    expect(await screen.findByText('Point Collector added. Accounts that already qualify get it the next time they open their points.')).toBeInTheDocument()
    expect(await screen.findByRole('form', { name: 'Point Collector' })).toBeInTheDocument()

    cleanup()
    renderApp('/technician/points', { as: SEED.technician })
    expect(await screen.findByText(/New badge: Point Collector \(\+75 points\)/)).toBeInTheDocument()
  })

  it('keeps a held badge’s criteria and refuses to delete it', async () => {
    renderApp('/staff/rules?tab=badges&item=7', { as: SEED.staff })
    const form = await screen.findByRole('form', { name: 'Verified Pro' })
    expect(within(form).queryByLabelText('What is counted')).not.toBeInTheDocument()
    expect(within(form).getByText(/this badge, so what earns it stays the same\.$/)).toBeInTheDocument()
    expect(within(form).getByText(/this badge, so it can’t be deleted\.$/)).toBeInTheDocument()
    expect(within(form).queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument()
  })

  it('checks a new challenge’s dates and deletes a badge nobody holds', async () => {
    const user = renderApp('/staff/rules?tab=challenges&item=new', { as: SEED.staff })
    const form = await screen.findByRole('form', { name: 'New challenge' })
    await user.type(within(form).getByLabelText('Title'), 'Spring clean')
    await user.selectOptions(within(form).getByLabelText('What is counted'), 'reviews_written')
    await user.type(within(form).getByLabelText('Target'), '2')
    await user.type(within(form).getByLabelText('Reward points'), '50')
    await user.clear(within(form).getByLabelText('Last day'))
    await user.type(within(form).getByLabelText('Last day'), '2020-01-01')
    await user.click(within(form).getByRole('button', { name: 'Add challenge' }))
    expect(await within(form).findByText('The last day can’t come before the first.')).toBeInTheDocument()
    expect(within(form).getByText('Open to customers, technicians and companies')).toBeInTheDocument()

    cleanup()
    const again = renderApp('/staff/rules?tab=badges&item=4', { as: SEED.staff })
    const badge = await screen.findByRole('form', { name: 'Asset Guardian' })
    await again.click(within(badge).getByRole('button', { name: 'Delete Asset Guardian' }))
    await again.click(within(badge).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Asset Guardian deleted.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Asset Guardian/ })).not.toBeInTheDocument()
  })
})
