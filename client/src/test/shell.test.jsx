import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp, SEED } from './utils.jsx'

// the icon rail (lg and up); its links are named by sr-only labels
const sidebar = () => screen.getByRole('complementary', { name: 'Main' })

describe('route guards', () => {
  it('sends a signed-out visitor to sign in, then back to the page they asked for', async () => {
    const user = renderApp('/company/inventory')
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Email'), 'hany@deltaautocare.test')
    await user.type(screen.getByLabelText('Password'), 'anything1')
    await user.click(within(screen.getByRole('heading', { name: 'Sign in' }).closest('form')).getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('heading', { name: 'Inventory', level: 1 })).toBeInTheDocument()
  })

  it("sends a signed-in user out of another account type's area", async () => {
    renderApp('/company', { as: SEED.customer })
    expect(await screen.findByRole('link', { name: 'Find a technician' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Inventory' })).not.toBeInTheDocument()
  })

  it('keeps a signed-in user away from the sign-in page', async () => {
    renderApp('/login', { as: SEED.staff })
    expect(await screen.findByRole('link', { name: 'Tickets' })).toBeInTheDocument()
  })

  it('gives the staff account both admin and support pages, and no audit log', async () => {
    renderApp('/staff/users', { as: SEED.staff })
    expect(await screen.findByRole('link', { name: 'Tickets' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Staff accounts' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Audit log' })).not.toBeInTheDocument()
  })

  it('has no separate support area any more', async () => {
    renderApp('/support', { as: SEED.staff })
    expect(await screen.findByRole('heading', { name: /not found|couldn't find|doesn't exist/i })).toBeInTheDocument()
  })

  it('forgets a token the server no longer accepts', async () => {
    renderApp('/customer', { as: 999 })
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(localStorage.getItem('techsync-token')).toBeNull()
  })
})

describe('company pages follow company_type', () => {
  it('shows everything to a company that does both', async () => {
    renderApp('/company', { as: SEED.companyBoth })
    const nav = within(await screen.findByRole('navigation'))
    for (const name of ['Inventory', 'Orders', 'Sales', 'Technicians']) expect(nav.getByRole('link', { name })).toBeInTheDocument()
  })

  it('hides technicians from a parts-only company, and its address leads to the overview', async () => {
    renderApp('/company/technicians', { as: SEED.companyPartsOnly })
    expect(await screen.findByRole('heading', { name: 'Overview', level: 1 })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Technicians' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Inventory' })).toBeInTheDocument()
  })

  it('hides inventory, orders and sales from a company that only employs technicians', async () => {
    renderApp('/company', { as: SEED.companyTechniciansOnly })
    expect(await screen.findByRole('link', { name: 'Technicians' })).toBeInTheDocument()
    for (const name of ['Inventory', 'Orders', 'Sales']) expect(screen.queryByRole('link', { name })).not.toBeInTheDocument()
  })
})

describe('app shell', () => {
  it('marks the current page, titles it and says what it will cover', async () => {
    renderApp('/technician/messages', { as: SEED.technician })
    expect(await screen.findByRole('heading', { name: 'Messages', level: 1 })).toBeInTheDocument()
    expect(within(sidebar()).getByRole('link', { name: 'Messages' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText(/Chat \(report §2\.1\)/)).toBeInTheDocument()
    expect(document.title).toBe('Messages | TechSync')
  })

  it('moves between pages from the sidebar', async () => {
    const user = renderApp('/customer', { as: SEED.customer })
    await user.click(await screen.findByRole('link', { name: 'My requests' }))
    expect(await screen.findByRole('heading', { name: 'My requests', level: 1 })).toBeInTheDocument()
  })

  it('opens and closes the menu from the top bar', async () => {
    const user = renderApp('/customer', { as: SEED.customer })
    const menu = await screen.findByRole('button', { name: 'Open menu' })
    await user.click(menu)
    expect(menu).toHaveAttribute('aria-expanded', 'true')
    expect(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('link', { name: 'Overview' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(menu).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument()
    expect(menu).toHaveFocus()
  })

  it('signs out from the account menu, back to the sign-in page', async () => {
    const user = renderApp('/customer', { as: SEED.customer })
    const account = await screen.findByRole('button', { name: /Mariam El-Sayed/ })
    expect(account).toHaveAttribute('aria-expanded', 'false')
    await user.click(account)
    expect(account).toHaveAttribute('aria-expanded', 'true')
    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(localStorage.getItem('techsync-token')).toBeNull()
  })

  it('closes the account menu with Escape and returns focus to it', async () => {
    const user = renderApp('/customer', { as: SEED.customer })
    const account = await screen.findByRole('button', { name: /Mariam El-Sayed/ })
    await user.click(account)
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument()
    expect(account).toHaveFocus()
  })
})
