import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import App from '../App.jsx'

const at = (path) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)

describe('routing', () => {
  it('sends / to the sign-up page, the front page (D-077)', () => {
    at('/')
    expect(screen.getByRole('heading', { name: 'What is TechSync?' })).toBeInTheDocument()
  })
  it('renders the sign-in page at /login', () => {
    at('/login')
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  })
  it('renders the sign-up page at /register', () => {
    at('/register')
    expect(screen.getByRole('heading', { name: 'What is TechSync?' })).toBeInTheDocument()
  })
  it('shows a not-found page for unknown paths', () => {
    at('/nope')
    expect(screen.getByRole('heading', { name: "This page doesn't exist" })).toBeInTheDocument()
  })
})
