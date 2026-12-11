import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import App from '../App.jsx'
import { splitList } from '../lib/validation/auth.js'

const at = (path) => {
  const user = userEvent.setup()
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
  return user
}
const form = () => screen.getByRole('button', { name: /continue|create account|sign in/i }).closest('form')

describe('sign in', () => {
  it('explains what is missing before submitting', async () => {
    const user = at('/login')
    await user.click(within(form()).getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Enter your email.')).toBeInTheDocument()
    expect(screen.getByText('Enter your password.')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  })

  it('rejects a malformed email', async () => {
    const user = at('/login')
    await user.type(screen.getByLabelText('Email'), 'not-an-email')
    await user.type(screen.getByLabelText('Password'), 'secret')
    await user.click(within(form()).getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Enter an email like name@example.com.')).toBeInTheDocument()
  })
})

describe('sign up', () => {
  it('keeps Continue disabled until an account type is chosen', async () => {
    const user = at('/register')
    const next = screen.getByRole('button', { name: 'Continue' })
    expect(next).toBeDisabled()
    await user.click(screen.getByLabelText(/Customer/))
    expect(next).toBeEnabled()
  })

  it('asks a technician for an optional company and accepts it empty', async () => {
    const user = at('/register')
    await user.click(screen.getByLabelText(/Technician/))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByLabelText('Company you work for (optional)')).toBeInTheDocument()
    expect(screen.queryByLabelText('Company name')).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('First name'), 'Omar')
    await user.type(screen.getByLabelText('Last name'), 'Hassan')
    await user.type(screen.getByLabelText('Email'), 'omar@example.com')
    await user.type(screen.getByLabelText('Phone'), '010 1234 5678')
    await user.type(screen.getByLabelText('Password'), 'longenough')
    await user.type(screen.getByLabelText('Confirm password'), 'longenough')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByRole('status')).toHaveTextContent("isn't connected yet")
  })

  it('requires a company name and company type for a company', async () => {
    const user = at('/register')
    await user.click(screen.getByLabelText(/Company/, { selector: 'input[value="company"]' }))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText("Enter your company's name.")).toBeInTheDocument()
    expect(screen.getByText('Choose what your company does.')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('catches mismatched passwords', async () => {
    const user = at('/register')
    await user.click(screen.getByLabelText(/Customer/))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.type(screen.getByLabelText('Password'), 'longenough')
    await user.type(screen.getByLabelText('Confirm password'), 'different1')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText("Passwords don't match.")).toBeInTheDocument()
  })

  it('goes back to the account types with Change', async () => {
    const user = at('/register')
    await user.click(screen.getByLabelText(/Customer/))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(screen.getByRole('button', { name: 'Change' }))
    expect(screen.getByRole('heading', { name: 'Create an account' })).toHaveFocus()
    expect(screen.getByLabelText(/Customer/)).toBeChecked()
  })
})

describe('splitList', () => {
  it('turns comma text into unique trimmed rows', () => {
    expect(splitList(' Split AC, fridge ,, Split AC ')).toEqual(['Split AC', 'fridge'])
  })
})
