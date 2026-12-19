import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp, SEED } from './utils.jsx'

// The peer suite for Mostafa's customer and technician pages (PLAN.md §10.3: Moaz writes it). jobs.test.jsx and
// account.test.jsx walk the happy paths; this file covers what they leave out: the filters, the pages reached
// out of order, someone else's request, and the waits a job can be in. Seed facts (src/mocks/seed.js): Mariam
// (customer 3) has #1 open, #4 assigned and unpaid, #7 completed and paid, #9 cancelled. Ahmed (technician 5) bid
// on #1 and #3 but not #2; Youssef (technician 6) holds #4.

const YOUSSEF = 6
const countOf = (name) => screen.getByRole('radio', { name: new RegExp(`^${name}`) }).labels[0].textContent.replace(name, '')

describe('customer: my requests', () => {
  it('filters by stage, with a count on each choice', async () => {
    const user = renderApp('/customer/requests', { as: SEED.customer })
    expect(await screen.findByRole('radio', { name: /^Active/ })).toBeChecked()
    expect(countOf('Active')).toBe('2')
    expect(countOf('Completed')).toBe('1')
    expect(countOf('Cancelled')).toBe('1')
    expect(countOf('All')).toBe('4')

    await user.click(screen.getByRole('radio', { name: /^Cancelled/ }))
    expect(await screen.findByText('AC cleaning')).toBeInTheDocument()
    expect(screen.queryByText('Car electrics')).not.toBeInTheDocument()
  })

  it("does not open another customer's request", async () => {
    renderApp('/customer/requests/2', { as: SEED.customer })
    expect(await screen.findByRole('alert')).toHaveTextContent("This page couldn't load.")
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })
})

describe('customer: checkout reached out of order', () => {
  it('says a paid request is already paid, and offers no way to pay again', async () => {
    renderApp('/customer/requests/7/pay', { as: SEED.customer })
    expect(await screen.findByText('This request is already paid.')).toBeInTheDocument()
    expect(screen.getByText(/is released/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Pay / })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the request' })).toHaveAttribute('href', '/customer/requests/7')
  })

  it('has nothing to pay before a bid is accepted', async () => {
    renderApp('/customer/requests/1/pay', { as: SEED.customer })
    expect(await screen.findByText('There is nothing to pay yet.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Pay / })).not.toBeInTheDocument()
  })

  it('offers card and mobile wallet, and pays the accepted price', async () => {
    const user = renderApp('/customer/requests/4/pay', { as: SEED.customer })
    expect(await screen.findByRole('heading', { name: "You're paying for" })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /^Bank transfer \/ Card/ })).toBeChecked()
    expect(screen.queryByRole('radio', { name: /^cash$/i })).not.toBeInTheDocument()
    expect(screen.getAllByRole('radio', { name: /Bank transfer|Mobile wallet/ })).toHaveLength(2)
    await user.click(screen.getByRole('radio', { name: /^Mobile wallet/ }))
    await user.type(screen.getByLabelText('Transfer reference number'), 'TXN-4001')
    await user.click(screen.getByRole('button', { name: /^Submit payment / }))
    expect(await screen.findByText(/Waiting for TechSync staff approval before escrow is funded/)).toBeInTheDocument()
  })
})

describe('customer: find a technician', () => {
  it('narrows by governorate and by rating', async () => {
    const user = renderApp('/customer/technicians', { as: SEED.customer })
    expect(await screen.findByText('Ahmed Mostafa')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Governorate'), 'Giza')
    await waitFor(() => expect(screen.queryByText('Ahmed Mostafa')).not.toBeInTheDocument())
    expect(screen.getByText('Youssef Ibrahim')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Governorate'), '')
    await user.selectOptions(screen.getByLabelText('Rating'), '4.5')
    await waitFor(() => expect(screen.queryByText('Youssef Ibrahim')).not.toBeInTheDocument())
    expect(screen.getByText('Ahmed Mostafa')).toBeInTheDocument()
    expect(screen.getByText('Mostafa Kamal')).toBeInTheDocument()
  })
})

describe('technician: open requests and jobs', () => {
  it('separates requests not bid on yet from the bids already sent', async () => {
    const user = renderApp('/technician/open-requests', { as: SEED.technician })
    expect(await screen.findByRole('radio', { name: /^Not bid yet/ })).toBeChecked()
    expect(countOf('Not bid yet')).toBe('1')
    expect(countOf('Your bids')).toBe('2')
    expect(screen.getByRole('button', { name: /^Place a bid on request 2,/ })).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: /^Your bids/ }))
    expect(await screen.findAllByText('Waiting for the customer')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /^Place a bid/ })).not.toBeInTheDocument()
  })

  it('waits for the customer to pay before a job can start', async () => {
    renderApp('/technician/jobs/4', { as: YOUSSEF })
    expect(await screen.findByText('Waiting for payment')).toBeInTheDocument()
    expect(screen.getByText("Mariam hasn't paid into escrow yet. You can start once they have.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start the job' })).not.toBeInTheDocument()
  })

  it("does not open another technician's job", async () => {
    renderApp('/technician/jobs/8', { as: SEED.technician })
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("This page couldn't load.")
    expect(within(alert).queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    // the back link and the sidebar both lead to My jobs
    for (const link of screen.getAllByRole('link', { name: /My jobs/ })) expect(link).toHaveAttribute('href', '/technician/jobs')
  })

  it('lists finished jobs under Completed, with no next step', async () => {
    const user = renderApp('/technician/jobs', { as: SEED.technician })
    await user.click(await screen.findByRole('radio', { name: /^Completed/ }))
    expect(countOf('Completed')).toBe('3')
    expect(screen.queryByRole('link', { name: /for job \d+$/ })).not.toBeInTheDocument()
  })
})

describe('customer: companies, search filters, assets and family (D-123, D-124)', () => {
  it('filters technicians by name and redirects company technicians to their company page', async () => {
    const user = renderApp('/customer/technicians', { as: SEED.customer })
    expect(await screen.findByText('Ahmed Mostafa')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Technician name'), 'Youssif')
    await waitFor(() => expect(screen.queryByText('Ahmed Mostafa')).not.toBeInTheDocument())
    expect(screen.getByText('Youssef Ibrahim')).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: "View Youssef Ibrahim's profile" }))
    expect(await screen.findByRole('heading', { name: /Book via Delta Auto Care/ })).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Open Delta Auto Care & book' }))
    expect(await screen.findByRole('heading', { name: 'Book with Delta Auto Care' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /^Delta Auto Care/, level: 2 })).toBeInTheDocument()
  }, 15000)

  it('adds and deletes a vehicle, and links and removes a family member', async () => {
    const user = renderApp('/customer/assets', { as: SEED.customer })
    await user.type(await screen.findByLabelText('Plate number'), 'ABC 9999')
    await user.type(screen.getByLabelText('Make / Brand'), 'Toyota')
    await user.type(screen.getByLabelText('Model'), 'Corolla')
    await user.click(screen.getByRole('button', { name: 'Add vehicle' }))
    expect(await screen.findByText('Vehicle added. You can now pick it when requesting a repair.')).toBeInTheDocument()
    expect(screen.getByText('ABC 9999')).toBeInTheDocument()

    const list = screen.getByRole('region', { name: /Saved vehicles & appliances/ })
    await user.click(within(list).getAllByRole('button', { name: 'Delete' })[0])
    await user.click(within(list).getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText('Asset removed.')).toBeInTheDocument()
    expect(screen.queryByText('ABC 9999')).not.toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: /^Family members/ }))
    await user.type(await screen.findByLabelText('Email or phone number'), 'laila.mansour@techsync.test')
    await user.click(screen.getByRole('button', { name: 'Link family member' }))
    expect(await screen.findByText('Laila Mansour is now linked as a family member.')).toBeInTheDocument()
    const familyList = screen.getByRole('region', { name: /Linked family members/ })
    await user.click(within(familyList).getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('Removed Laila Mansour from your family list.')).toBeInTheDocument()
  }, 15000)
})
