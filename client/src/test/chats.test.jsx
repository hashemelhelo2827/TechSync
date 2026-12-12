import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { api, session } from '../lib/api.js'
import { renderApp, SEED } from './utils.jsx'

// Messages in every area (report §2.1, DECISIONS D-072) against the fake API's chat seed (report §3.12 rows 26–27).

const list = () => screen.findByRole('region', { name: /^Conversations/ })

describe('messages', () => {
  it('lists conversations with unread counts, and reading one clears its count', async () => {
    const user = renderApp('/technician/messages', { as: SEED.technician })
    const chats = await list()
    // Ahmed has four unanswered messages: from Mariam, Laila, Delta Auto Care and Khaled.
    expect(within(chats).getByRole('radio', { name: /^Unread/ })).toHaveAccessibleName(/4/)
    const mariam = within(chats).getByRole('button', { name: /^Mariam El-Sayed/ })
    expect(mariam).toHaveTextContent('1 unread')
    await user.click(mariam)
    const log = await screen.findByRole('log', { name: 'Messages with Mariam El-Sayed' })
    expect(within(log).getByText('I will accept it tonight, thanks!')).toBeInTheDocument()
    expect(screen.getByText(/Mariam started this conversation on/)).toBeInTheDocument()
    expect(await within(chats).findByRole('button', { name: /^Mariam El-Sayed/ })).not.toHaveTextContent('unread')
  })

  it('sends a message and shows it at the end of the conversation', async () => {
    const user = renderApp('/customer/messages', { as: SEED.customer })
    await user.click(within(await list()).getByRole('button', { name: /^Youssef Ibrahim/ }))
    const box = await screen.findByLabelText('Message Youssef Ibrahim')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByText('Write a message first.')).toBeInTheDocument()
    await user.type(box, 'The key is with Am Saber now.{Enter}')
    const log = screen.getByRole('log', { name: 'Messages with Youssef Ibrahim' })
    expect(await within(log).findByText('The key is with Am Saber now.')).toBeInTheDocument()
    expect(within(log).getByText(/, sent$/)).toBeInTheDocument()
    expect(box).toHaveValue('')
    expect(within(await list()).getByRole('button', { name: /^Youssef Ibrahim/ })).toHaveTextContent('You: The key is with Am Saber now.')
  })

  it('keeps a closed conversation to read but not to write in', async () => {
    const user = renderApp('/customer/messages', { as: SEED.customer })
    await user.click(within(await list()).getByLabelText(/^Closed/))
    await user.click(within(await list()).getByRole('button', { name: /^Delta Auto Care/ }))
    expect(await screen.findByText(/This conversation is closed\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Start a new one' }))
    expect(await screen.findByRole('heading', { name: 'Delta Auto Care' })).toBeInTheDocument()
    expect(screen.getByText(/Your first message starts the conversation\./)).toBeInTheDocument()
  })

  it('closes, then archives a conversation, and never reopens it (Q-012)', async () => {
    const user = renderApp('/customer/messages', { as: SEED.customer })
    await user.click(within(await list()).getByRole('button', { name: /^Youssef Ibrahim/ }))
    await user.click(await screen.findByRole('button', { name: 'Close' }))
    expect(await screen.findByText(/This conversation is closed\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Archive' }))
    expect(await screen.findByText(/This conversation is archived\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument()
    const { chats } = await api('/chats')
    const id = chats.find((c) => c.status === 'archived').session_id
    await expect(api(`/chats/${id}`, { method: 'PATCH', body: { status: 'open' } })).rejects.toMatchObject({ status: 422 })
  })

  it('starts a conversation from a technician’s profile', async () => {
    const user = renderApp('/customer/technicians/12', { as: SEED.customer })
    await user.click(await screen.findByRole('link', { name: 'Message Mostafa Kamal' }))
    expect(await screen.findByRole('heading', { name: 'Mostafa Kamal' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('Message Mostafa Kamal'), 'Do you work on Hyundai gearboxes?')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    const log = await screen.findByRole('log', { name: 'Messages with Mostafa Kamal' })
    expect(within(log).getByText('Do you work on Hyundai gearboxes?')).toBeInTheDocument()
    expect(screen.getByText(/You started this conversation on/)).toBeInTheDocument()
  })

  it('reaches support, and staff see the new message', async () => {
    const user = renderApp('/company/messages', { as: SEED.companyPartsOnly })
    await user.click(await screen.findByRole('button', { name: 'Contact support' }))
    await user.type(await screen.findByLabelText('Message TechSync support'), 'How do we add a parts category?')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByRole('log', { name: 'Messages with Nour Hassan' })).toHaveTextContent('How do we add a parts category?')

    session.set(`mock.${SEED.staff}`)
    const { chats } = await api('/chats')
    const fromMasr = chats.find((c) => c.other.user_id === SEED.companyPartsOnly && c.status === 'open')
    expect(fromMasr).toMatchObject({ my_role: 'r', unread: 1, other: { company_name: 'Masr Spare Parts' } })
  })

  it('refuses messages to yourself, into closed chats and into other people’s chats', async () => {
    session.set(`mock.${SEED.customer}`)
    await expect(api('/chats', { method: 'POST', body: { receiver_id: SEED.customer, content: 'hi' } })).rejects.toMatchObject({ status: 422 })
    await expect(api('/chats/5/messages', { method: 'POST', body: { content: 'hi' } })).rejects.toMatchObject({ status: 422 })
    await expect(api('/chats/3/messages')).rejects.toMatchObject({ status: 404 })
    // Writing to someone you already have an open chat with adds to it instead of opening a second one.
    const before = (await api('/chats')).chats.length
    const { chat } = await api('/chats', { method: 'POST', body: { receiver_id: SEED.technician, content: 'One more thing.' } })
    expect(chat.session_id).toBe(1)
    expect((await api('/chats')).chats).toHaveLength(before)
  })
})
