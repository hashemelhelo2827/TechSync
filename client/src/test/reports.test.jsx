import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp, SEED } from './utils.jsx'

// The staff Reports page (Admin functionalities 3 and 4, PLAN.md §3.3) against the fake API's seed.

const list = () => screen.getByRole('region', { name: 'All reports' })

describe('reports', () => {
  it('lists all eleven reports, and filters to the three detailed ones', async () => {
    const user = renderApp('/staff/reports', { as: SEED.staff })
    expect(await screen.findByRole('region', { name: 'All reports' })).toBeInTheDocument()
    expect(within(list()).getAllByRole('button')).toHaveLength(11)
    await user.click(within(list()).getByLabelText(/Detailed/))
    const rows = within(list()).getAllByRole('button')
    expect(rows.map((b) => b.textContent)).toEqual([expect.stringMatching(/^Order lines/), expect.stringMatching(/^Service jobs/), expect.stringMatching(/^Points ledger/)])
  })

  it('opens revenue first, with its count, total, lowest, highest and average', async () => {
    renderApp('/staff/reports', { as: SEED.staff })
    const report = await screen.findByRole('region', { name: 'Revenue' })
    const figure = (label) => within(report).getByText(label).nextSibling.textContent
    expect(await within(report).findByText('Payments')).toBeInTheDocument()
    expect(figure('Payments')).toBe('27')
    expect(figure('Total')).toMatch(/89,260\.00/)
    expect(figure('Smallest')).toMatch(/440\.00/)
    expect(figure('Largest')).toMatch(/10,380\.00/)
    expect(figure('Average')).toMatch(/3,305\.93/)
  })

  it('groups the order lines by company on the server', async () => {
    const user = renderApp('/staff/reports', { as: SEED.staff })
    await user.click(await within(await screen.findByRole('region', { name: 'All reports' })).findByRole('button', { name: /^Order lines/ }))
    const report = await screen.findByRole('region', { name: 'Order lines' })
    expect(await within(report).findByText('41 rows. Select a column heading to sort.')).toBeInTheDocument()
    await user.click(within(report).getByLabelText('By company'))
    expect(await within(report).findByText('2 groups. Select a column heading to sort.')).toBeInTheDocument()
    const delta = within(report).getByRole('cell', { name: 'Delta Auto Care' }).closest('tr')
    expect(within(delta).getByText('33')).toBeInTheDocument()
    expect(within(delta).getByText(/76,050\.00/)).toBeInTheDocument()
  })

  it('keeps a running balance in the points ledger', async () => {
    const user = renderApp('/staff/reports', { as: SEED.staff })
    await user.click(await within(await screen.findByRole('region', { name: 'All reports' })).findByRole('button', { name: /^Points ledger/ }))
    const report = await screen.findByRole('region', { name: 'Points ledger' })
    await user.click(await within(report).findByLabelText('By account'))
    const delta = (await within(report).findByRole('cell', { name: 'Delta Auto Care' })).closest('tr')
    expect(within(delta).getByText('+970')).toBeInTheDocument() // 570 from orders and reviews, 400 from two badges (D-068)
  })

  it('keeps reports to staff', async () => {
    renderApp('/staff/reports', { as: SEED.customer })
    expect(await screen.findByRole('link', { name: 'Find a technician' })).toBeInTheDocument()
  })
})
