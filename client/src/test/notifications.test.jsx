import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { db } from '../mocks/db.js'
import { renderApp, SEED } from './utils.jsx'

// The header's notifications bell (D-106). Seed facts (src/mocks/seed.js withNotifications): each account's three
// newest notifications are unread. Mariam's newest are the bids on her request #1 and on #4; Ahmed's newest is the
// win on job #6; the staff account has none.

const bell = (name = /^Notifications/) => screen.findByRole('button', { name })
const panel = () => screen.getByRole('region', { name: 'Notifications' })

describe('notifications bell', () => {
  it('shows the unread count, and opening an item marks it read and goes to its page', async () => {
    const user = renderApp('/customer', { as: SEED.customer })
    await user.click(await bell('Notifications, 3 unread'))
    expect(within(panel()).getByText('3 unread')).toBeInTheDocument()
    const items = within(panel()).getAllByRole('button', { name: /A technician bid on your request #1\./ })
    expect(items).toHaveLength(2)

    await user.click(items[0])
    expect(await screen.findByRole('heading', { level: 1, name: 'My requests' })).toBeInTheDocument()
    expect(await bell('Notifications, 2 unread')).toBeInTheDocument()
    await waitFor(() => expect(db().notifications.filter((n) => n.user_id === SEED.customer && !n.is_read)).toHaveLength(2))
  })

  it('marks everything read at once', async () => {
    const user = renderApp('/customer', { as: SEED.customer })
    await user.click(await bell('Notifications, 3 unread'))
    await user.click(within(panel()).getByRole('button', { name: 'Mark all as read' }))
    expect(within(panel()).getByText('All caught up')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument()
    await waitFor(() => expect(db().notifications.some((n) => n.user_id === SEED.customer && !n.is_read)).toBe(false))
  })

  it("sends a technician to the job, not to a customer's request", async () => {
    const user = renderApp('/technician', { as: SEED.technician })
    await user.click(await bell('Notifications, 3 unread'))
    await user.click(within(panel()).getByRole('button', { name: /Your bid on request #6 was accepted\./ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'My jobs' })).toBeInTheDocument()
    expect((await screen.findAllByRole('link', { name: /My jobs/ })).some((l) => l.getAttribute('href') === '/technician/jobs')).toBe(true)
  })

  it('closes on Escape and gives focus back to the bell', async () => {
    const user = renderApp('/company', { as: SEED.companyBoth })
    const button = await bell('Notifications, 3 unread')
    await user.click(button)
    expect(within(panel()).getAllByRole('button', { name: /New order #\d+ to fulfil\./ }).length).toBeGreaterThan(0)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Notifications' })).not.toBeInTheDocument()
    expect(button).toHaveFocus()
  })

  it('tells staff there is nothing yet', async () => {
    const user = renderApp('/staff', { as: SEED.staff })
    await user.click(await bell('Notifications'))
    expect(within(panel()).getByText('All caught up')).toBeInTheDocument()
    expect(within(panel()).getByText(/Nothing yet\./)).toBeInTheDocument()
  })

  it('tells a customer when a technician bids on their request', async () => {
    // Ahmed bids on Mariam's open request #2 through the fake API, as the Open requests page does.
    const { api, session } = await import('../lib/api.js')
    session.set(`mock.${SEED.technician}`)
    await api('/requests/2/bids', { method: 'POST', body: { bid_type: 'fixed', proposed_price: 300, estimated_minutes: 60 } })
    const owner = db().service_requests.find((r) => r.service_request_id === 2).customer_id
    const newest = db().notifications.filter((n) => n.user_id === owner).at(-1)
    expect(newest).toMatchObject({ kind: 'bid_received', is_read: false, payload: { service_request_id: 2 } })
  })
})
