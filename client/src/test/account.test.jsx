import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp, SEED } from './utils.jsx'
import { api, session } from '../lib/api.js'

// Step 2 pages against the fake API's seed (src/mocks/seed.js): availability, the parts catalog and orders,
// the technician profile, settings, and both overviews.

describe('technician: availability', () => {
  it('adds a free time, then removes it', async () => {
    const user = renderApp('/technician/availability', { as: SEED.technician })
    await screen.findByRole('heading', { name: 'Add a time' })
    await user.selectOptions(screen.getByLabelText('From'), '20:00')
    await user.selectOptions(screen.getByLabelText('To'), '21:30')
    await user.click(screen.getByRole('button', { name: 'Add free time' }))
    expect(await screen.findByText('Time added. Customers can book it now.')).toBeInTheDocument()
    const remove = screen.getByRole('button', { name: /^Remove .*20:00/ })
    await user.click(remove)
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Remove .*20:00/ })).not.toBeInTheDocument())
  })

  it('refuses a time that ends before it starts', async () => {
    const user = renderApp('/technician/availability', { as: SEED.technician })
    await screen.findByRole('heading', { name: 'Add a time' })
    await user.selectOptions(screen.getByLabelText('From'), '15:00')
    await user.selectOptions(screen.getByLabelText('To'), '14:00')
    await user.click(screen.getByRole('button', { name: 'Add free time' }))
    expect(screen.getByText('It has to end after it starts.')).toBeInTheDocument()
  })
})

describe('technician: parts', () => {
  it('splits the cart by company and places one order each', async () => {
    const user = renderApp('/technician/parts', { as: SEED.technician })
    await user.click(await screen.findByRole('button', { name: 'Add Oil filter from Delta Auto Care' }))
    await user.click(screen.getByRole('button', { name: 'One more Oil filter' }))
    await user.click(screen.getByRole('button', { name: 'Add AC run capacitor 45/5 µF from Masr Spare Parts' }))
    const cart = screen.getByRole('complementary', { name: /Your cart/ })
    expect(within(cart).getByText('2 companies, so 2 orders')).toBeInTheDocument()
    expect(within(cart).getByText(/^EGP\s600\.00$/)).toBeInTheDocument()
    await user.selectOptions(within(cart).getByLabelText('Governorate'), 'Giza')
    const street = within(cart).getByLabelText('Street and building')
    await user.clear(street)
    await user.type(street, '4 Tahrir St')
    await user.type(within(cart).getByLabelText('Transfer reference number'), 'TXN-1001')
    await user.click(within(cart).getByRole('button', { name: 'Place 2 orders' }))
    expect(await screen.findByText('Orders 25 and 26 placed.')).toBeInTheDocument()
  })

  it('lists the orders the technician placed', async () => {
    const user = renderApp('/technician/orders', { as: SEED.technician })
    await user.click(await screen.findByRole('button', { name: /Order 23 from Masr Spare Parts/ }))
    expect(screen.getByRole('table', { name: 'Parts in order 23' })).toBeInTheDocument()
    expect(screen.getByText('The company is paid when the parts arrive.')).toBeInTheDocument()
  })
})

describe('customer: parts (D-078)', () => {
  it('orders parts from the catalog, with a parts reward, and tracks the order', async () => {
    session.set(`mock.${SEED.customer}`)
    await api('/rewards/4/redeem', { method: 'POST' }) // EGP 50 off a parts order, for Mariam's 50 points
    const user = renderApp('/customer/parts', { as: SEED.customer })
    await user.click(await screen.findByRole('button', { name: 'Add Oil filter from Delta Auto Care' }))
    const cart = screen.getByRole('complementary', { name: /Your cart/ })
    await user.selectOptions(await within(cart).findByLabelText('Use a reward'), 'EGP 50 off a parts order')
    await user.selectOptions(within(cart).getByLabelText('Governorate'), 'Giza')
    const street = within(cart).getByLabelText('Street and building')
    await user.clear(street)
    await user.type(street, '4 Tahrir St')
    await user.type(within(cart).getByLabelText('Transfer reference number'), 'TXN-1002')
    await user.click(within(cart).getByRole('button', { name: 'Place order' }))
    const placed = await screen.findByText(/^Order \d+ placed\.$/)
    const id = placed.textContent.match(/\d+/)[0]
    await user.click(screen.getByRole('link', { name: 'Track your orders' }))
    await user.click(await screen.findByRole('button', { name: new RegExp(`^Order ${id} from Delta Auto Care`) }))
    expect(await screen.findByText(/EGP\s50\.00 off with a reward/)).toBeInTheDocument()
  }, 15_000) // a whole order, then the orders page
})

describe('technician: profile and overview', () => {
  it('adds a skill and saves the profile', async () => {
    const user = renderApp('/technician/profile', { as: SEED.technician })
    await user.type(await screen.findByLabelText('Add to skills'), 'Washing machines{Enter}')
    await user.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(await screen.findByText('Your profile is saved.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove Washing machines' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /What customers say/ })).toBeInTheDocument()
  })

  it('saves the taking-new-work switch immediately without locking out the profile', async () => {
    const user = renderApp('/technician/profile', { as: SEED.technician })
    const toggle = await screen.findByRole('switch')
    expect(toggle).toBeChecked()
    await user.click(toggle)
    expect(await screen.findByText('You are paused from new work.')).toBeInTheDocument()
    expect(screen.getByText('Not taking work')).toBeInTheDocument()
    await user.click(toggle)
    expect(await screen.findByText('You are now taking new work.')).toBeInTheDocument()
    expect(screen.getByText('Taking new work')).toBeInTheDocument()
  })

  it('loads the technician payments page', async () => {
    renderApp('/technician/payments', { as: SEED.technician })
    expect(await screen.findByRole('heading', { name: 'Payments', level: 1 })).toBeInTheDocument()
  })

  it('shows earnings with a table view and what needs the technician', async () => {
    const user = renderApp('/technician', { as: SEED.technician })
    expect(await screen.findByRole('heading', { name: 'Earnings by month' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show table' }))
    expect(screen.getByRole('table', { name: 'Earnings by month' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: /Needs you/ })).getAllByRole('link').length).toBeGreaterThan(1)
  })
})

describe('customer: overview, payments and settings', () => {
  it('puts the next step in the spotlight', async () => {
    renderApp('/customer', { as: SEED.customer })
    expect(await screen.findByRole('heading', { name: /Your requests/ })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /See the bids|Pay now|Write a review/ }).length).toBe(1)
  })

  it('lists payments and opens an invoice', async () => {
    const user = renderApp('/customer/payments', { as: SEED.customer })
    await user.click((await screen.findAllByRole('button', { name: /^Invoice for / }))[0])
    expect(screen.getByRole('heading', { name: /^Invoice \d+$/ })).toBeInTheDocument()
  })

  it('checks the new password, then changes it', async () => {
    const user = renderApp('/customer/settings', { as: SEED.customer })
    await user.type(await screen.findByLabelText('Current password'), 'anything')
    await user.type(screen.getByLabelText('New password'), 'new-secret-1')
    await user.type(screen.getByLabelText('Type it again'), 'new-secret-2')
    await user.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText('The two passwords don’t match.')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Type it again'))
    await user.type(screen.getByLabelText('Type it again'), 'new-secret-1')
    await user.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText('Password changed. Use it next time you sign in.')).toBeInTheDocument()
  })

  it('saves the customer’s details', async () => {
    const user = renderApp('/customer/settings', { as: SEED.customer })
    const city = await screen.findByLabelText('City')
    await user.clear(city)
    await user.type(city, 'Sheikh Zayed')
    await user.click(screen.getByRole('button', { name: 'Save details' }))
    expect(await screen.findByText('Your details are saved.')).toBeInTheDocument()
  })
})

describe('company and staff settings (D-073)', () => {
  it('shows a company its account and sends it to the profile to edit details', async () => {
    const user = renderApp('/company/settings', { as: SEED.companyBoth })
    const account = await screen.findByRole('region', { name: 'Your account' })
    expect(within(account).getByText('hany@deltaautocare.test')).toBeInTheDocument()
    expect(within(account).getByText('Delta Auto Care')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save details' })).not.toBeInTheDocument()
    await user.click(within(account).getByRole('link', { name: 'Edit company profile' }))
    expect(await screen.findByRole('heading', { name: 'Company profile', level: 1 })).toBeInTheDocument()
  })

  it('lets a company change its password', async () => {
    const user = renderApp('/company/settings', { as: SEED.companyPartsOnly })
    await user.type(await screen.findByLabelText('Current password'), 'anything')
    await user.type(screen.getByLabelText('New password'), 'masr-parts-9')
    await user.type(screen.getByLabelText('Type it again'), 'masr-parts-9')
    await user.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText('Password changed. Use it next time you sign in.')).toBeInTheDocument()
  })

  it('lets staff change their own details but not their role', async () => {
    const user = renderApp('/staff/settings', { as: SEED.staff })
    expect(await screen.findByText('Operations, day shift')).toBeInTheDocument()
    expect(screen.getByText('Admin')).toBeInTheDocument()
    expect(screen.queryByLabelText('Language')).not.toBeInTheDocument()
    const phone = screen.getByLabelText('Phone number')
    await user.clear(phone)
    await user.type(phone, '010 0000 0099')
    await user.click(screen.getByRole('button', { name: 'Save details' }))
    expect(await screen.findByText('Your details are saved.')).toBeInTheDocument()
  })

  it('keeps PUT /me closed to companies', async () => {
    session.set(`mock.${SEED.companyBoth}`)
    await expect(api('/me', { method: 'PUT', body: { first_name: 'Hany' } })).rejects.toMatchObject({ status: 403 })
  })
})
