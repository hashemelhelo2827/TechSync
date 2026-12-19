import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp, SEED } from './utils.jsx'

// The job loop against the fake API's seed (src/mocks/seed.js, serviceFlow): Mariam (customer) has request
// #1 open with two bids, #4 assigned and unpaid, #7 completed and not reviewed. Ahmed (technician) has a
// direct booking #5 to answer and job #6 in progress, paid but not invoiced.

const step = (name) => within(screen.getByRole('list', { name: 'Progress' })).getByText(name).closest('li')

describe('customer: find and book a technician', () => {
  it('searches by skill and opens a profile with reviews and free times', async () => {
    const user = renderApp('/customer/technicians', { as: SEED.customer })
    expect(await screen.findByText('Youssef Ibrahim')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Skill or qualification'), 'split')
    await waitFor(() => expect(screen.queryByText('Youssef Ibrahim')).not.toBeInTheDocument())
    expect(screen.getByRole('status')).toHaveTextContent('1 technician')
    await user.click(screen.getByRole('link', { name: "View Ahmed Mostafa's profile" }))
    expect(await screen.findByRole('heading', { name: /Ahmed Mostafa/, level: 2 })).toBeInTheDocument()
    expect(screen.getByText(/found the leak in the AC pipes/)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /^Book / }).length).toBeGreaterThan(0)
  })

  it('books a free time directly', async () => {
    const user = renderApp('/customer/technicians/5', { as: SEED.customer })
    await user.click((await screen.findAllByRole('link', { name: /^Book / }))[0])
    expect(await screen.findByRole('heading', { name: 'Book Ahmed Mostafa' })).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Service'), screen.getByRole('option', { name: /^AC cleaning/ }))
    await user.type(screen.getByLabelText('Street and building'), '12 Mossadak St')
    await user.click(screen.getByRole('button', { name: 'Book this time' }))
    expect(await screen.findByText(/Booked\. Ahmed will accept with a price/)).toBeInTheDocument()
    expect(screen.getByText('Booked directly')).toBeInTheDocument()
  })
})

describe('customer: post a request and choose a bid', () => {
  it('checks the form, then posts the request', async () => {
    const user = renderApp('/customer/requests/new', { as: SEED.customer })
    await user.click(await screen.findByRole('button', { name: 'Post request' }))
    expect(await screen.findByText('Choose the service you need.')).toBeInTheDocument()
    expect(screen.getByText('Enter the street and building.')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Service'), screen.getByRole('option', { name: /^Leak repair/ }))
    await user.type(screen.getByLabelText('Budget in EGP (optional)'), '400')
    await user.selectOptions(screen.getByLabelText('Governorate'), 'Giza')
    await user.type(screen.getByLabelText('Street and building'), '12 Mossadak St')
    await user.click(screen.getByRole('button', { name: 'Post request' }))
    expect(await screen.findByText('Posted. Technicians can bid on it now.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Leak repair', level: 2 })).toBeInTheDocument()
    expect(screen.getByText('No bids yet. Technicians see your request in their open requests.')).toBeInTheDocument()
  })

  it('accepts a bid, declining the other, then pays into escrow', async () => {
    const user = renderApp('/customer/requests/1', { as: SEED.customer })
    await user.click(await screen.findByRole('button', { name: "Accept Ahmed Mostafa's bid" }))
    const dialog = screen.getByRole('dialog', { name: "Accept Ahmed Mostafa's bid?" })
    expect(within(dialog).getByText('The other 1 bid is declined.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Accept bid' }))
    expect(await screen.findByText(/You accepted Ahmed Mostafa's bid/)).toBeInTheDocument()
    expect(screen.getByText('Declined')).toBeInTheDocument()
    expect(step('Bid accepted')).toHaveTextContent('Ahmed Mostafa for EGP 950.00')

    await user.click(screen.getByRole('link', { name: 'Pay into escrow' }))
    await user.click(await screen.findByLabelText(/Mobile wallet/))
    await user.type(screen.getByLabelText('Transfer reference number'), 'TXN-9501')
    await user.click(screen.getByRole('button', { name: /^Submit payment \(EGP\s950\.00\)$/ }))
    expect(await screen.findByText(/Transfer reference TXN-9501 submitted/)).toBeInTheDocument()
    expect(step('Payment pending approval')).toHaveTextContent('EGP 950.00 by wallet, waiting for staff approval')
  })

  it('lists what needs doing, and cancels a request that has not started', async () => {
    const user = renderApp('/customer/requests', { as: SEED.customer })
    expect(await screen.findByRole('link', { name: 'Pay into escrow on request 4' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Choose from 2 bids on request 1' })).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Car electrics' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel request' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel request' }))
    expect(await screen.findByText('Request cancelled.')).toBeInTheDocument()
    expect(step('Cancelled')).toHaveTextContent('by Mariam El-Sayed')
  })
})

describe('customer: review after the job', () => {
  it('needs a rating, then posts the review to the profile', async () => {
    const user = renderApp('/customer/requests/7/review', { as: SEED.customer })
    await user.click(await screen.findByRole('button', { name: 'Post review' }))
    expect(await screen.findByText('Choose a rating from 1 to 5.')).toBeInTheDocument()
    await user.click(screen.getByLabelText('4 out of 5, Good'))
    await user.type(screen.getByLabelText(/What should other customers know/), 'Quick and tidy.')
    await user.click(screen.getByRole('button', { name: 'Post review' }))
    expect(await screen.findByText(/Your review of Ahmed is on their profile/)).toBeInTheDocument()
    expect(step('Reviewed')).toHaveTextContent('4 out of 5')
  })
})

describe('technician: bid, answer bookings, run a job', () => {
  it('bids on an open request', async () => {
    const user = renderApp('/technician/open-requests', { as: SEED.technician })
    await user.click(await screen.findByRole('button', { name: 'Place a bid on request 2, Refrigerator repair' }))
    const dialog = screen.getByRole('dialog', { name: 'Bid on Refrigerator repair' })
    await user.click(within(dialog).getByRole('button', { name: 'Send bid' }))
    expect(await within(dialog).findByText('Enter your price.')).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText('Price in EGP'), '550')
    await user.type(within(dialog).getByLabelText('Time needed (minutes)'), '90')
    await user.click(within(dialog).getByRole('button', { name: 'Send bid' }))
    expect(await screen.findByText('Bid sent: EGP 550.00 for Refrigerator repair. The customer decides.')).toBeInTheDocument()
    await user.click(screen.getByLabelText(/Your bids/))
    expect(screen.getByText('EGP 550.00')).toBeInTheDocument()
  })

  it('accepts a direct booking with a price', async () => {
    const user = renderApp('/technician/jobs', { as: SEED.technician })
    await user.click(await screen.findByRole('button', { name: 'Accept booking 5' }))
    const dialog = screen.getByRole('dialog')
    await user.clear(within(dialog).getByLabelText('Your price in EGP'))
    await user.type(within(dialog).getByLabelText('Your price in EGP'), '400')
    await user.type(within(dialog).getByLabelText('Time needed (minutes)'), '60')
    await user.click(within(dialog).getByRole('button', { name: 'Accept booking' }))
    expect(await screen.findByText('Booking accepted at EGP 400.00. Khaled can pay now.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Accept booking 5' })).not.toBeInTheDocument())
    expect(screen.getByRole('link', { name: 'AC cleaning' })).toBeInTheDocument()
  })

  it('invoices a job in progress, then completes it and is paid', async () => {
    const user = renderApp('/technician/jobs/6', { as: SEED.technician })
    await user.click(await screen.findByRole('link', { name: 'Submit invoice' }))
    await user.click(await screen.findByRole('button', { name: /^Submit invoice for EGP\s1,800\.00$/ }))
    expect(await screen.findByText(/Invoice sent for EGP 1,800.00/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mark completed' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Mark completed' }))
    expect(await screen.findByText('Job completed. EGP 1,800.00 is released to you.')).toBeInTheDocument()
    expect(step('Completed')).toHaveTextContent('Payment released to the technician')
  })
})
