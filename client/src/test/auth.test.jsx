import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { registerPayload, splitList } from '../lib/validation/auth.js'
import { renderApp } from './utils.jsx'

const signInForm = () => screen.getByRole('heading', { name: 'Sign in' }).closest('form')

async function fillDetails(user, { email = 'omar@example.com', phone = '010 1234 5678' } = {}) {
  await user.type(screen.getByLabelText('First name'), 'Omar')
  await user.type(screen.getByLabelText('Last name'), 'Hassan')
  await user.type(screen.getByLabelText('Email'), email)
  await user.type(screen.getByLabelText('Phone'), phone)
  await user.type(screen.getByLabelText('Password'), 'longenough')
  await user.type(screen.getByLabelText('Confirm password'), 'longenough')
}

async function chooseRole(user, value) {
  await user.click(screen.getByLabelText(/./, { selector: `input[value="${value}"]` }))
  await user.click(screen.getByRole('button', { name: 'Continue' }))
}

describe('sign in', () => {
  it('explains what is missing before submitting', async () => {
    const user = renderApp('/login')
    await user.click(within(signInForm()).getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Enter your email.')).toBeInTheDocument()
    expect(screen.getByText('Enter your password.')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  })

  it('rejects a malformed email', async () => {
    const user = renderApp('/login')
    await user.type(screen.getByLabelText('Email'), 'not-an-email')
    await user.type(screen.getByLabelText('Password'), 'secret')
    await user.click(within(signInForm()).getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Enter an email like name@example.com.')).toBeInTheDocument()
  })

  it("says so when the email and password don't match an account", async () => {
    const user = renderApp('/login')
    await user.type(screen.getByLabelText('Email'), 'nobody@example.com')
    await user.type(screen.getByLabelText('Password'), 'whatever1')
    await user.click(within(signInForm()).getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("That email and password don't match an account.")
  })

  it('signs in and opens the account’s area', async () => {
    const user = renderApp('/login')
    await user.type(screen.getByLabelText('Email'), 'hany@deltaautocare.test')
    await user.type(screen.getByLabelText('Password'), 'anything1')
    await user.click(within(signInForm()).getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('heading', { name: 'Overview', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Delta Auto Care')).toBeInTheDocument()
  })

  it('offers one-click sample accounts while the fake API is on', async () => {
    const user = renderApp('/login')
    await user.click(await screen.findByRole('button', { name: /Sign in as support/ }))
    expect(await screen.findByRole('link', { name: 'Tickets' })).toBeInTheDocument()
  })
})

describe('sign up', () => {
  it('keeps Continue disabled until an account type is chosen', async () => {
    const user = renderApp('/register')
    const next = screen.getByRole('button', { name: 'Continue' })
    expect(next).toBeDisabled()
    await user.click(screen.getByLabelText(/Customer/))
    expect(next).toBeEnabled()
  })

  it('creates a technician without a company and opens the technician area', async () => {
    const user = renderApp('/register')
    await chooseRole(user, 'technician')
    expect(screen.getByLabelText('Company you work for (optional)')).toBeInTheDocument()
    expect(screen.queryByLabelText('Company name')).not.toBeInTheDocument()
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByRole('link', { name: 'Open requests' })).toBeInTheDocument()
    expect(screen.getByText('Omar Hassan')).toBeInTheDocument()
  })

  it("rejects a technician's company that doesn't employ technicians (D-031)", async () => {
    const user = renderApp('/register')
    await chooseRole(user, 'technician')
    await fillDetails(user)
    await user.type(screen.getByLabelText('Company you work for (optional)'), 'Masr Spare Parts')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText(/No company called "Masr Spare Parts" employs technicians/)).toBeInTheDocument()
    expect(screen.getByLabelText('Company you work for (optional)')).toHaveFocus()
  })

  it('shows a taken email under the email field', async () => {
    const user = renderApp('/register')
    await chooseRole(user, 'customer')
    await fillDetails(user, { email: 'mariam.elsayed@techsync.test' })
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('An account already uses this email. Sign in instead.')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  })

  it('requires a company name and company type for a company', async () => {
    const user = renderApp('/register')
    await chooseRole(user, 'company')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText("Enter your company's name.")).toBeInTheDocument()
    expect(screen.getByText('Choose what your company does.')).toBeInTheDocument()
  })

  it('asks for the owner only when the person signing up is not the owner (D-034)', async () => {
    const user = renderApp('/register')
    await chooseRole(user, 'company')
    expect(screen.getByLabelText('I own this company')).toBeChecked()
    expect(screen.queryByLabelText('Owner first name')).not.toBeInTheDocument()
    await user.click(screen.getByLabelText('I own this company'))
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText("Enter the owner's first name.")).toBeInTheDocument()
  })

  it('catches mismatched passwords', async () => {
    const user = renderApp('/register')
    await chooseRole(user, 'customer')
    await user.type(screen.getByLabelText('Password'), 'longenough')
    await user.type(screen.getByLabelText('Confirm password'), 'different1')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText("Passwords don't match.")).toBeInTheDocument()
  })

  it('goes back to the account types with Change', async () => {
    const user = renderApp('/register')
    await chooseRole(user, 'customer')
    await user.click(screen.getByRole('button', { name: 'Change' }))
    expect(screen.getByRole('heading', { name: 'Create an account' })).toHaveFocus()
    expect(screen.getByLabelText(/Customer/)).toBeChecked()
  })
})

describe('registerPayload', () => {
  it('turns comma text into unique trimmed rows', () => {
    expect(splitList(' Split AC, fridge ,, Split AC ')).toEqual(['Split AC', 'fridge'])
  })

  it('copies the account holder into the owner names when they own the company', () => {
    const body = registerPayload({
      user_type: 'company', first_name: ' Hala ', last_name: 'Said', email: 'h@x.test', phone_number: '0100',
      password: 'p', password_confirm: 'p', company_name: 'Hala Fix', company_type: 'both', is_owner: true,
      owner_first_name: '', owner_last_name: '', registration_number: 'R1', tax_number: 'T1', website: '', business_category: '',
    })
    expect(body).toMatchObject({ owner_first_name: 'Hala', owner_last_name: 'Said', website: null, business_category: null })
    expect(body).not.toHaveProperty('password_confirm')
    expect(body).not.toHaveProperty('is_owner')
  })
})
