import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp, SEED } from './utils.jsx'

// Company pages against the fake API's seed (src/mocks/seed.js): Delta Auto Care does both, Masr Spare
// Parts only sells parts, Cairo Cool only employs technicians.

const row = (name) => screen.getByRole('cell', { name: new RegExp(name) }).closest('tr')

describe('inventory', () => {
  it('lists the parts and filters to low stock', async () => {
    const user = renderApp('/company/inventory', { as: SEED.companyBoth })
    expect(await screen.findByRole('cell', { name: /Air filter/ })).toBeInTheDocument()
    await user.click(screen.getByLabelText(/Low stock/))
    expect(screen.queryByRole('cell', { name: /Air filter/ })).not.toBeInTheDocument()
    expect(within(row('Timing belt kit')).getByText('Out of stock')).toBeInTheDocument()
    expect(within(row('Car battery 70 Ah')).getByText('Low')).toBeInTheDocument()
  })

  it('saves new stock, and a part above its reorder level stops showing as low', async () => {
    const user = renderApp('/company/inventory', { as: SEED.companyBoth })
    await user.click(await screen.findByRole('button', { name: 'Edit Car battery 70 Ah' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit Car battery 70 Ah' })
    await user.clear(within(dialog).getByLabelText('In stock'))
    await user.type(within(dialog).getByLabelText('In stock'), '12')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Saved Car battery 70 Ah.')).toBeInTheDocument()
    expect(within(row('Car battery 70 Ah')).queryByText('Low')).not.toBeInTheDocument()
    expect(within(row('Car battery 70 Ah')).getByText('12')).toBeInTheDocument()
  })

  it('checks a new part before sending it, then adds it', async () => {
    const user = renderApp('/company/inventory', { as: SEED.companyBoth })
    await user.click(await screen.findByRole('button', { name: 'Add part' }))
    const dialog = screen.getByRole('dialog', { name: 'Add a part' })
    await user.click(within(dialog).getByRole('button', { name: 'Add part' }))
    expect(await within(dialog).findByText('Enter the part name.')).toBeInTheDocument()
    expect(within(dialog).getByText('Enter a price.')).toBeInTheDocument()

    await user.type(within(dialog).getByLabelText('Part name'), 'Cabin air filter')
    await user.type(within(dialog).getByLabelText('Unit price (EGP)'), '320.50')
    await user.type(within(dialog).getByLabelText('In stock'), '15')
    await user.type(within(dialog).getByLabelText('Reorder at'), '5')
    await user.click(within(dialog).getByRole('button', { name: 'Add part' }))
    expect(await screen.findByText('Added Cabin air filter to your inventory.')).toBeInTheDocument()
    expect(within(row('Cabin air filter')).getByText('EGP 320.50')).toBeInTheDocument()
  })

  it('refuses a brand and model number the company already lists', async () => {
    const user = renderApp('/company/inventory', { as: SEED.companyBoth })
    await user.click(await screen.findByRole('button', { name: 'Add part' }))
    const dialog = screen.getByRole('dialog', { name: 'Add a part' })
    await user.type(within(dialog).getByLabelText('Part name'), 'Battery')
    await user.type(within(dialog).getByLabelText('Brand (optional)'), 'varta')
    await user.type(within(dialog).getByLabelText(/Model number/), 'E39')
    await user.type(within(dialog).getByLabelText('Unit price (EGP)'), '4800')
    await user.type(within(dialog).getByLabelText('In stock'), '1')
    await user.type(within(dialog).getByLabelText('Reorder at'), '1')
    await user.click(within(dialog).getByRole('button', { name: 'Add part' }))
    expect(await within(dialog).findByText(/You already list this brand and model number/)).toBeInTheDocument()
  })
})

describe('orders', () => {
  it('shows the orders to fulfil and ships one', async () => {
    const user = renderApp('/company/orders', { as: SEED.companyBoth })
    await user.click(await screen.findByRole('button', { name: 'Mark order 19 as shipped' }))
    expect(await screen.findByText('Order 19 marked as shipped.')).toBeInTheDocument()
    expect(within(row('#19')).getByText('Shipped')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark order 19 as delivered' })).toBeInTheDocument()
  })

  it('asks before cancelling, and keeps the order if you change your mind', async () => {
    const user = renderApp('/company/orders', { as: SEED.companyBoth })
    await user.click(await screen.findByRole('button', { name: 'Cancel order 18' }))
    await user.click(screen.getByRole('button', { name: 'Keep order' }))
    expect(within(row('#18')).getByText('Placed')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancel order 18' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel order' }))
    expect(await screen.findByText('Order 18 cancelled.')).toBeInTheDocument()
    expect(screen.queryByRole('cell', { name: /#18/ })).not.toBeInTheDocument() // left "To fulfil"
    await user.click(screen.getByLabelText(/Cancelled/))
    expect(within(row('#18')).getByText('Cancelled')).toBeInTheDocument()
  })

  it("keeps a parts-less company out of orders and inventory", async () => {
    renderApp('/company/orders', { as: SEED.companyTechniciansOnly })
    expect(await screen.findByRole('heading', { name: 'Overview', level: 1 })).toBeInTheDocument()
  })
})

describe('technicians', () => {
  it('accepts a request, and the technician moves to the team', async () => {
    const user = renderApp('/company/technicians', { as: SEED.companyBoth })
    await user.click(await screen.findByRole('button', { name: 'Accept Salma Ragab' }))
    expect(await screen.findByText('Salma Ragab now works for your company.')).toBeInTheDocument()
    const team = screen.getByRole('table', { name: 'Technicians working for your company' })
    expect(within(team).getByText('Salma Ragab')).toBeInTheDocument()
  })

  it('declines a request without adding the technician', async () => {
    const user = renderApp('/company/technicians', { as: SEED.companyBoth })
    await user.click(await screen.findByRole('button', { name: 'Decline Mahmoud Abdelaziz' }))
    expect(await screen.findByText(/You declined Mahmoud Abdelaziz/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept Mahmoud Abdelaziz' })).not.toBeInTheDocument()
    const team = screen.getByRole('table', { name: 'Technicians working for your company' })
    expect(within(team).queryByText('Mahmoud Abdelaziz')).not.toBeInTheDocument()
  })

  it('removes an employed technician and returns them to freelance', async () => {
    const user = renderApp('/company/technicians', { as: SEED.companyBoth })
    const team = await screen.findByRole('table', { name: 'Technicians working for your company' })
    const memberRow = within(team).getByText('Youssef Ibrahim').closest('tr')
    await user.click(within(memberRow).getByRole('button', { name: 'Remove' }))
    await user.click(within(memberRow).getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText(/Youssef Ibrahim was removed from your company and is now a freelancer\./)).toBeInTheDocument()
    expect(within(team).queryByText('Youssef Ibrahim')).not.toBeInTheDocument()
  })
})

describe('reviews', () => {
  it('averages each subject and filters by it', async () => {
    const user = renderApp('/company/reviews', { as: SEED.companyBoth })
    expect(await screen.findByText('Your company, out of 5')).toBeInTheDocument()
    expect(screen.getByText('3.8')).toBeInTheDocument() // 5, 2, 5, 3
    await user.click(screen.getByLabelText(/Technicians/))
    expect(screen.getAllByRole('img', { name: /out of 5 stars/ })).toHaveLength(3)
  })

  it('shows a parts-only company no technician reviews', async () => {
    renderApp('/company/reviews', { as: SEED.companyPartsOnly })
    expect(await screen.findByText('Your parts, out of 5')).toBeInTheDocument()
    expect(screen.queryByText('Your technicians, out of 5')).not.toBeInTheDocument()
  })
})

describe('sales', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-11T12:00:00Z')) })
  afterEach(() => vi.useRealTimers())

  it('counts shipped and delivered orders over six months, with a table view', async () => {
    const user = renderApp('/company/sales', { as: SEED.companyBoth })
    // first visit loads the chart library, so allow longer than the default second
    expect(await screen.findByText('EGP 67,630', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Best month' })).getByText('Sept 2026')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'On the road' })).getByText(/shipped, not yet delivered/)).toBeInTheDocument()
    const chart = screen.getByRole('region', { name: 'Revenue by month, EGP' })
    await user.click(within(chart).getByRole('button', { name: 'Show table' }))
    const table = within(chart).getByRole('table')
    expect(within(table).getAllByRole('row')).toHaveLength(7) // header + Jul..Dec
    expect(within(table).getByText('EGP 22,530.00')).toBeInTheDocument()
  })
})

describe('overview', () => {
  it('sums up what needs attention', async () => {
    renderApp('/company', { as: SEED.companyBoth })
    expect(await screen.findByText('3 waiting to ship')).toBeInTheDocument()
    expect(screen.getByText('1 out of stock')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Answer 2 requests' })).toHaveAttribute('href', '/company/technicians')
  })
})

describe('profile', () => {
  it('saves the profile and updates the name in the top bar', async () => {
    const user = renderApp('/company/profile', { as: SEED.companyBoth })
    const name = await screen.findByLabelText('Company name')
    await user.clear(name)
    await user.type(name, 'Delta Auto Centre')
    await user.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(await screen.findByText('Your profile is saved.')).toBeInTheDocument()
    expect(within(screen.getByRole('banner')).getByText('Delta Auto Centre')).toBeInTheDocument()
  })

  it('shows a company name that is taken under the field', async () => {
    const user = renderApp('/company/profile', { as: SEED.companyBoth })
    const name = await screen.findByLabelText('Company name')
    await user.clear(name)
    await user.type(name, 'cairo cool services')
    await user.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(await screen.findByText('A company with this name is already on TechSync.')).toBeInTheDocument()
  })

  it('changing what the company does changes its pages', async () => {
    const user = renderApp('/company/profile', { as: SEED.companyTechniciansOnly })
    const select = await screen.findByLabelText('What your company does')
    await user.selectOptions(select, 'both')
    await user.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(await screen.findByRole('link', { name: 'Inventory' })).toBeInTheDocument()
    await user.selectOptions(select, 'technician_only')
    await user.click(screen.getByRole('button', { name: 'Save profile' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Inventory' })).not.toBeInTheDocument())
    expect(screen.getByRole('link', { name: 'Technicians' })).toBeInTheDocument()
  })

  it('refuses switching away from selling parts while orders are open', async () => {
    const user = renderApp('/company/profile', { as: SEED.companyBoth })
    await user.selectOptions(await screen.findByLabelText('What your company does'), 'technician_only')
    await user.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(await screen.findByText('Finish or cancel your open orders before switching away from selling parts.')).toBeInTheDocument()
  })
})
