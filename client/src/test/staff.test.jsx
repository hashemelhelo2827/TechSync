import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { db } from '../mocks/db.js'
import { renderApp, SEED } from './utils.jsx'

// The staff desk (DECISIONS D-059, D-063) against the fake API's seed: Admin functionalities 2, 5, 6 and
// Support functionalities 1–5 (report §2.5, §2.6).

describe('staff desk', () => {
  it('counts what is waiting on the overview tower', async () => {
    renderApp('/staff', { as: SEED.staff })
    const tower = await screen.findByRole('region', { name: 'Waiting for staff' })
    const figure = (label) => within(tower).getByText(label).nextSibling.textContent
    expect(figure('Open tickets')).toBe('4')
    expect(figure('Disputes to decide')).toBe('1')
    expect(figure('Technicians to verify')).toBe('2')
    expect(within(tower).getByText('1 escalated, 3 not taken')).toBeInTheDocument()
  })

  it('verifies a technician and logs it in the account history', async () => {
    const user = renderApp('/staff/users', { as: SEED.staff })
    // a technician is listed by their own name, not their employer's
    expect(await screen.findByRole('button', { name: /^Youssef Ibrahim/ })).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: /^Mahmoud Abdelaziz/ }))
    const account = await screen.findByRole('region', { name: 'Mahmoud Abdelaziz' })
    await user.click(await within(account).findByRole('button', { name: 'Verify account' }))
    expect(await within(account).findByText('Mahmoud Abdelaziz is verified.')).toBeInTheDocument()
    expect(within(account).getByRole('button', { name: 'Remove verification' })).toBeInTheDocument()
    expect(within(account).getByText('Verified', { selector: 'li span' })).toBeInTheDocument()
  })

  it('does not let staff disable their own account', async () => {
    const user = renderApp('/staff/users', { as: SEED.staff })
    await user.click(await screen.findByLabelText(/^Staff/))
    await user.click(within(await screen.findByRole('table')).getByRole('button', { name: /^Nour Hassan/ }))
    const account = await screen.findByRole('region', { name: 'Nour Hassan' })
    expect(await within(account).findByText('Email')).toBeInTheDocument()
    expect(within(account).queryByRole('button', { name: 'Disable account' })).not.toBeInTheDocument()
  })

  it('asks why before deciding a dispute, then resolves it', async () => {
    const user = renderApp('/staff/disputes', { as: SEED.staff })
    const dispute = await screen.findByRole('article', { name: /^#1 / })
    await user.click(within(dispute).getByRole('button', { name: /^Resolve for/ }))
    expect(await within(dispute).findByText('Write what was decided.')).toBeInTheDocument()
    await user.type(within(dispute).getByLabelText('What was decided'), 'Refunded the installation in full.')
    await user.click(within(dispute).getByRole('button', { name: /^Resolve for/ }))
    expect(await screen.findByText('No dispute is waiting for a decision.')).toBeInTheDocument()
    await user.click(screen.getByLabelText(/^Decided/))
    const decided = await screen.findByRole('article', { name: /^#1 / })
    expect(within(decided).getByText(/Refunded the installation in full\./)).toBeInTheDocument()
  })

  it('takes a ticket, then closes it', async () => {
    const user = renderApp('/staff/tickets', { as: SEED.staff })
    const queue = await screen.findByRole('region', { name: /^Ticket queue/ })
    await user.click(within(queue).getByRole('button', { name: /^Payout for my last job/ }))
    const ticket = await screen.findByRole('region', { name: 'Payout for my last job is not showing' })
    expect(within(ticket).getByText('Nobody has taken it yet.')).toBeInTheDocument()
    await user.click(within(ticket).getByRole('button', { name: 'Take it' }))
    expect(await within(ticket).findByText('The ticket is yours.')).toBeInTheDocument()
    expect(within(ticket).getByText('you')).toBeInTheDocument()
    await user.click(within(ticket).getByRole('button', { name: 'Close ticket' }))
    expect(await within(ticket).findByText('Ticket closed.')).toBeInTheDocument()
    expect(within(queue).queryByRole('button', { name: /^Payout for my last job/ })).not.toBeInTheDocument()
  })

  it('monitors service requests and points a disputed one to its dispute', async () => {
    const user = renderApp('/staff/requests', { as: SEED.staff })
    const list = await screen.findByRole('region', { name: /^Service requests/ })
    // open, assigned and in-progress requests first; completed ones wait behind their filter
    expect(within(list).getAllByRole('button')).toHaveLength(6)
    expect(within(list).queryByRole('button', { name: /^#7 / })).not.toBeInTheDocument()
    await user.click(screen.getByLabelText(/^Disputed/))
    await user.click(within(list).getByRole('button', { name: /^#6 AC installation/ }))
    const job = await screen.findByRole('article', { name: '#6 AC installation' })
    expect(within(job).getByText(/is being investigated\./)).toBeInTheDocument()
    expect(within(job).getByRole('link', { name: 'Go to disputes' })).toHaveAttribute('href', '/staff/disputes')
    expect(await within(job).findByText('Work started', { selector: 'p' })).toBeInTheDocument()
  })

  it('shows staff every bid on a request and finds requests by person', async () => {
    const user = renderApp('/staff/requests', { as: SEED.staff })
    await user.type(await screen.findByRole('searchbox', { name: 'Search requests' }), 'mariam')
    const list = screen.getByRole('region', { name: /^Service requests/ })
    expect(within(list).getAllByRole('button').map((b) => b.textContent.match(/^#\d+/)[0])).toEqual(['#1', '#4'])
    await user.click(within(list).getByRole('button', { name: /^#1 AC repair/ }))
    const job = await screen.findByRole('article', { name: '#1 AC repair' })
    const bids = within(await within(job).findByRole('region', { name: 'Bids' })).getAllByRole('listitem')
    expect(bids.map((b) => b.firstChild.firstChild.textContent)).toEqual(['Ahmed Mostafa', 'Hassan Zaki'])
    expect(within(job).getByText('12 Mossadak St, Dokki, Giza')).toBeInTheDocument()
  })

  it('totals escrow and links a disputed payment to its job', async () => {
    const user = renderApp('/staff/payments', { as: SEED.staff })
    const escrow = await screen.findByRole('region', { name: 'In escrow' })
    expect(within(escrow).getByText('1 payment disputed')).toBeInTheDocument()
    await user.click(screen.getByLabelText(/^Disputed/))
    const table = screen.getByRole('table', { name: 'Payments' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(1)
    expect(within(rows[0]).getByRole('link', { name: 'Job #6, AC installation' })).toHaveAttribute('href', '/staff/requests?request=6')
    expect(within(rows[0]).getByText('EGP 1,800.00')).toBeInTheDocument()
  })

  it('finds payments by the person who paid', async () => {
    const user = renderApp('/staff/payments', { as: SEED.staff })
    await user.type(await screen.findByRole('searchbox', { name: 'Search payments' }), 'khaled')
    const rows = within(screen.getByRole('table', { name: 'Payments' })).getAllByRole('row').slice(1)
    expect(rows.length).toBeGreaterThan(0)
    rows.forEach((r) => expect(within(r).getByRole('link', { name: 'Khaled Shawky' })).toBeInTheDocument())
  })

  it('adds an admin, refusing an email already in use', async () => {
    const user = renderApp('/staff/admins', { as: SEED.staff })
    const form = await screen.findByRole('form', { name: 'Add staff account' })
    await user.type(within(form).getByLabelText('First name'), 'Laila')
    await user.type(within(form).getByLabelText('Last name'), 'Fawzy')
    await user.type(within(form).getByLabelText('Email'), 'nour.hassan@techsync.test')
    await user.type(within(form).getByLabelText('Phone number'), '011 2020 3030')
    await user.click(within(form).getByLabelText(/Admin account/))
    await user.type(within(form).getByLabelText('Password'), 'staffdesk1')
    await user.type(within(form).getByLabelText('Type the password again'), 'staffdesk1')
    await user.click(within(form).getByRole('button', { name: 'Add staff account' }))
    expect(await within(form).findByText('An account already uses this email.')).toBeInTheDocument()
    await user.clear(within(form).getByLabelText('Email'))
    await user.type(within(form).getByLabelText('Email'), 'laila.fawzy@techsync.test')
    await user.click(within(form).getByRole('button', { name: 'Add staff account' }))
    expect(await screen.findByText('Laila Fawzy (Admin) can now sign in with the email and password you set.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Laila Fawzy' })).toBeInTheDocument()
  }, 20000)

  it('deletes a staff account added by an admin', async () => {
    const user = renderApp('/staff/admins', { as: SEED.staff })
    const form = await screen.findByRole('form', { name: 'Add staff account' })
    await user.type(within(form).getByLabelText('First name'), 'Tamer')
    await user.type(within(form).getByLabelText('Last name'), 'Samy')
    await user.type(within(form).getByLabelText('Email'), 'tamer.samy@techsync.test')
    await user.type(within(form).getByLabelText('Phone number'), '011 4040 5050')
    await user.type(within(form).getByLabelText('Password'), 'staffdesk1')
    await user.type(within(form).getByLabelText('Type the password again'), 'staffdesk1')
    await user.click(within(form).getByRole('button', { name: 'Add staff account' }))
    expect(await screen.findByText('Tamer Samy (Support) can now sign in with the email and password you set.')).toBeInTheDocument()
    const row = screen.getByRole('link', { name: 'Tamer Samy' }).closest('tr')
    await user.click(within(row).getByRole('button', { name: 'Delete' }))
    await user.click(within(row).getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText('Removed staff account Tamer Samy.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Tamer Samy' })).not.toBeInTheDocument()
  }, 20000)

  it('approves a pending transfer payment and moves it to escrow', async () => {
    const t = db()
    const paymentId = Math.max(...t.payments.map((p) => p.payment_id)) + 1
    t.payments.push({
      payment_id: paymentId, order_id: null, service_request_id: 4, payer_user_id: SEED.customer,
      payee_technician_id: SEED.technician, payee_company_id: null, amount: 500,
      method: 'wallet', status: 'pending', reference_number: 'TXN-APP-1', created_at: new Date().toISOString(),
    })
    const user = renderApp('/staff/payments', { as: SEED.staff })
    await user.click(await screen.findByLabelText(/^Pending/))
    const row = screen.getByText('TXN-APP-1').closest('tr')
    await user.click(within(row).getByRole('button', { name: 'Approve' }))
    expect(await screen.findByText(`Payment #${paymentId} approved and held in escrow.`)).toBeInTheDocument()
    expect(t.payments.find((p) => p.payment_id === paymentId).status).toBe('held')
  })

  it('rejects a pending order payment, cancels the order, and restores stock', async () => {
    const t = db()
    const order = t.orders.find((o) => o.status === 'placed')
    const line = t.order_items.find((i) => i.order_id === order.order_id)
    const listing = t.company_parts.find((cp) => cp.company_id === line.company_id && cp.part_id === line.part_id)
    const stockBefore = listing.stock_qty
    const payment = t.payments.find((p) => p.order_id === order.order_id)
    payment.status = 'pending'
    payment.reference_number = 'TXN-REJ-1'
    const user = renderApp('/staff/payments', { as: SEED.staff })
    await user.click(await screen.findByLabelText(/^Pending/))
    const row = screen.getByText('TXN-REJ-1').closest('tr')
    await user.click(within(row).getByRole('button', { name: 'Reject' }))
    expect(await screen.findByText(`Payment #${payment.payment_id} rejected.`)).toBeInTheDocument()
    expect(payment.status).toBe('refunded')
    expect(order.status).toBe('cancelled')
    expect(listing.stock_qty).toBe(stockBefore + line.qty)
  })
})
