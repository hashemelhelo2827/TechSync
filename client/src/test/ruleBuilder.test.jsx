import { cleanup, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp, SEED } from './utils.jsx'

// The staff points rule builder (PLAN.md §5 item 8, DECISIONS D-070) against the fake API's seed.

const editor = (name) => screen.getByRole('form', { name })

describe('points rule builder', () => {
  it('previews a rule change on the last 30 days, then saves it', async () => {
    const user = renderApp('/staff/rules', { as: SEED.staff })
    await user.click(await screen.findByRole('button', { name: 'Review written' }))
    const form = editor('Review written')
    // two reviews in the last 30 days at 10 points each
    expect(within(form).getByText('It happened 2 times for 2 accounts, giving 20 points in all.')).toBeInTheDocument()
    const points = within(form).getByLabelText('Points given')
    await user.clear(points)
    await user.type(points, '25')
    expect(within(form).getByText('+50')).toBeInTheDocument()
    expect(within(form).getByText('+30 more')).toBeInTheDocument()
    await user.click(within(form).getByRole('button', { name: 'Save rule' }))
    expect(await screen.findByText('Review written now gives 25 points.')).toBeInTheDocument()
    const row = within(screen.getByRole('table', { name: 'Point rules' })).getByRole('button', { name: 'Review written' }).closest('tr')
    expect(within(row).getByText('+25')).toBeInTheDocument()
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
