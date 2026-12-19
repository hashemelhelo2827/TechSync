import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { api } from '../lib/api.js'
import { renderApp, SEED } from './utils.jsx'

// End-to-end GUI checks (against MSW) for all five Staff CRUD tables added in D-113:
// Categories, Services, Parts (/staff/catalog) and Tiers, Point rules (/staff/rules).

describe('staff catalog and points rules CRUD UI', () => {
  it('adds, edits, and deletes a category', async () => {
    const user = renderApp('/staff/catalog', { as: SEED.staff })
    expect(await screen.findByRole('button', { name: 'Plumbing' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /New category/ }))
    const form = await screen.findByRole('form', { name: 'New category' })
    await user.type(within(form).getByLabelText('Category name'), 'Solar')
    await user.clear(within(form).getByLabelText('Default duration (minutes)'))
    await user.type(within(form).getByLabelText('Default duration (minutes)'), '90')
    await user.click(within(form).getByRole('button', { name: 'Add category' }))
    expect(await screen.findByText('Added category Solar.')).toBeInTheDocument()

    const saved = await screen.findByRole('form', { name: 'Solar' })
    await user.clear(within(saved).getByLabelText('Category name'))
    await user.type(within(saved).getByLabelText('Category name'), 'Solar & PV')
    await user.click(within(saved).getByRole('button', { name: 'Save category' }))
    expect(await screen.findByText('Saved category Solar & PV.')).toBeInTheDocument()

    const edited = await screen.findByRole('form', { name: 'Solar & PV' })
    await user.click(within(edited).getByRole('button', { name: 'Delete Solar & PV' }))
    await user.click(within(edited).getByRole('button', { name: 'Delete Solar & PV' }))
    expect(await screen.findByText('Deleted category Solar & PV.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Solar & PV' })).not.toBeInTheDocument())
  })

  it('adds, edits, and deletes a service including decimal base prices', async () => {
    const user = renderApp('/staff/catalog?tab=services', { as: SEED.staff })
    const leakRow = (await screen.findByRole('button', { name: 'Leak repair' })).closest('tr')
    expect(within(leakRow).getByText('Plumbing')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /New service/ }))
    const form = await screen.findByRole('form', { name: 'New service' })
    await user.type(within(form).getByLabelText('Service name'), 'Filter swap')
    await user.selectOptions(within(form).getByLabelText('Category'), '1')
    await user.click(within(form).getByRole('button', { name: 'Add service' }))
    expect(await within(form).findByText('Enter a price from 0 with at most two decimals.')).toBeInTheDocument()
    await expect(api('/staff/services', {
      method: 'POST',
      body: { name: 'Bad', category_id: 1, base_price: [10] },
    })).rejects.toMatchObject({ status: 422 })

    await user.type(within(form).getByLabelText('Base price (EGP)'), '19.99')
    await user.click(within(form).getByRole('button', { name: 'Add service' }))
    expect(await screen.findByText('Added service Filter swap.')).toBeInTheDocument()

    const saved = await screen.findByRole('form', { name: 'Filter swap' })
    await user.clear(within(saved).getByLabelText('Base price (EGP)'))
    await user.type(within(saved).getByLabelText('Base price (EGP)'), '24.50')
    await user.click(within(saved).getByRole('button', { name: 'Save service' }))
    expect(await screen.findByText('Saved service Filter swap.')).toBeInTheDocument()

    const edited = await screen.findByRole('form', { name: 'Filter swap' })
    await user.click(within(edited).getByRole('button', { name: 'Delete Filter swap' }))
    await user.click(within(edited).getByRole('button', { name: 'Delete Filter swap' }))
    expect(await screen.findByText('Deleted service Filter swap.')).toBeInTheDocument()
  })

  it('adds, edits, and deletes a master part', async () => {
    const user = renderApp('/staff/catalog?tab=parts', { as: SEED.staff })
    expect(await screen.findByRole('button', { name: 'Oil filter' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /New part/ }))
    const form = await screen.findByRole('form', { name: 'New part' })
    await user.type(within(form).getByLabelText('Part name'), 'Brass valve')
    await user.type(within(form).getByLabelText('Brand'), 'Grohe')
    await user.click(within(form).getByRole('button', { name: 'Add part' }))
    expect(await screen.findByText('Added part Brass valve.')).toBeInTheDocument()

    const saved = await screen.findByRole('form', { name: 'Brass valve' })
    await user.type(within(saved).getByLabelText('Model number'), 'GR-10')
    await user.click(within(saved).getByRole('button', { name: 'Save part' }))
    expect(await screen.findByText('Saved part Brass valve.')).toBeInTheDocument()

    const edited = await screen.findByRole('form', { name: 'Brass valve' })
    await user.click(within(edited).getByRole('button', { name: 'Delete Brass valve' }))
    await user.click(within(edited).getByRole('button', { name: 'Delete Brass valve' }))
    expect(await screen.findByText('Deleted part Brass valve.')).toBeInTheDocument()
  })

  it('adds, edits, and removes a standing tier', async () => {
    const user = renderApp('/staff/rules?tab=tiers', { as: SEED.staff })
    expect(await screen.findByRole('button', { name: 'Silver' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /New tier/ }))
    const form = await screen.findByRole('form', { name: 'New tier' })
    await user.type(within(form).getByLabelText('Tier name'), 'Platinum')
    await user.type(within(form).getByLabelText('Minimum lifetime points'), '3000')
    await user.click(within(form).getByRole('button', { name: 'Add tier' }))
    expect(await screen.findByText('Added tier Platinum.')).toBeInTheDocument()

    const saved = await screen.findByRole('form', { name: 'Platinum' })
    await user.clear(within(saved).getByLabelText('Tier name'))
    await user.type(within(saved).getByLabelText('Tier name'), 'Diamond')
    await user.click(within(saved).getByRole('button', { name: 'Save tier' }))
    expect(await screen.findByText('Saved tier Diamond.')).toBeInTheDocument()

    const edited = await screen.findByRole('form', { name: 'Diamond' })
    await user.click(within(edited).getByRole('button', { name: 'Delete Diamond' }))
    await user.click(within(edited).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Removed tier Diamond.')).toBeInTheDocument()
  })

  it('adds, edits, and removes a point rule', async () => {
    const user = renderApp('/staff/rules?tab=point-rules', { as: SEED.staff })
    expect(await screen.findByText('No per-action point rules yet. Add one above.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /New point rule/ }))
    const form = await screen.findByRole('form', { name: 'New point rule' })
    await user.type(within(form).getByLabelText('Action'), 'submit_review')
    await user.type(within(form).getByLabelText('Base points'), '15')
    await user.selectOptions(within(form).getByLabelText('Applies to'), 'customer')
    await user.click(within(form).getByRole('button', { name: 'Add rule' }))
    expect(await screen.findByText('Added rule submit_review.')).toBeInTheDocument()

    const saved = await screen.findByRole('form', { name: 'submit_review' })
    await user.clear(within(saved).getByLabelText('Base points'))
    await user.type(within(saved).getByLabelText('Base points'), '20')
    await user.click(within(saved).getByRole('button', { name: 'Save rule' }))
    expect(await screen.findByText('Saved rule submit_review.')).toBeInTheDocument()

    const edited = await screen.findByRole('form', { name: 'submit_review' })
    await user.click(within(edited).getByRole('button', { name: 'Delete submit_review' }))
    await user.click(within(edited).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Removed rule submit_review.')).toBeInTheDocument()
  })
})
