import { SendHorizontal } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import FrameArt from '../../components/ui/FrameArt.jsx'
import Hex from '../../components/ui/Hex.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { api } from '../../lib/api.js'
import { useAuth } from '../../lib/auth/context.js'
import { date, dayLabel, initialsOf, time } from '../../lib/format.js'
import { displayName } from '../../lib/staff.js'
import { useApi } from '../../lib/useApi.js'

// Chat, in every area (report §2.1 "all users", DECISIONS D-072): the caller's conversations beside the open one.
// GET /chats, POST /chats, GET and POST /chats/:id/messages (PLAN.md §4 "Common"; shapes CONTRACT.md "Chats").
// ?chat= names the open conversation; ?to=<user_id> (or ?to=support) opens a new one, as the "Message" links on
// other pages do; they pass the person in the link's state so the page can name them before the first message.

const WHO = { customer: 'Customer', technician: 'Technician', company: 'Company', staff: 'TechSync staff' }
// A bubble's corner nearest its sender is cut like a hex nut's flat.
const CUT = 10
const BUBBLE = {
  mine: { clipPath: `polygon(0 0, 100% 0, 100% calc(100% - ${CUT}px), calc(100% - ${CUT}px) 100%, 0 100%)` },
  theirs: { clipPath: `polygon(0 0, 100% 0, 100% 100%, ${CUT}px 100%, 0 calc(100% - ${CUT}px))` },
}
const byLatest = (chats) => [...chats].sort((a, b) => b.updated_at.localeCompare(a.updated_at))

export default function Messages() {
  const { user: me } = useAuth()
  const { state } = useLocation()
  const [params, setParams] = useSearchParams()
  const [show, setShow] = useState('current')
  const list = useApi('/chats')
  const { setData } = list
  const onChat = useCallback((chat) => setData((d) => ({
    chats: byLatest([chat, ...d.chats.filter((c) => c.session_id !== chat.session_id)]),
  })), [setData])

  // Silent background refresh of the conversation list every 3 s while visible (D-116).
  useEffect(() => {
    const controller = new AbortController()
    const poll = () => {
      if (document.visibilityState === 'hidden') return
      api('/chats', { signal: controller.signal }).then((d) => setData(d)).catch(() => {})
    }
    const timer = setInterval(poll, 3_000)
    const onVisible = () => { if (document.visibilityState === 'visible') poll() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', poll)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', poll)
    }
  }, [setData])

  if (list.error && !list.data) return <LoadError error={list.error} onRetry={list.reload} />
  if (!list.data) return <Loading label="Loading conversations…" />

  const chats = list.data.chats
  const to = params.get('to')
  // A "Message" link to someone you already have an open conversation with opens that conversation.
  const existing = to && chats.find((c) => c.status === 'open' && (to === 'support' ? c.other.user_type === 'staff' : c.other.user_id === Number(to)))
  const openId = Number(params.get('chat')) || existing?.session_id || null
  const composing = Boolean(to) && !existing
  const selected = Boolean(openId) || composing

  const go = (next) => setParams((p) => {
    p.delete('chat'); p.delete('to')
    for (const [k, v] of Object.entries(next)) p.set(k, v)
    return p
  }, { replace: true })

  const FILTERS = [
    ['current', 'Current', (c) => c.status === 'open'],
    ['unread', 'Unread', (c) => c.unread > 0],
    ['past', 'Closed', (c) => c.status !== 'open'],
  ]
  const shown = chats.filter(FILTERS.find(([k]) => k === show)[2])
  const EMPTY = { current: 'No conversations yet.', unread: 'You have read everything.', past: 'No closed conversations.' }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[24rem_minmax(0,1fr)] lg:items-start">
      <section aria-labelledby="chats-title" className={`${frame.track} min-w-0 flex-col ${selected ? 'hidden lg:flex' : 'flex'}`}>
        <FrameArt kind="track" />
        <TileHeader id="chats-title" title="Conversations" count={chats.length}>
          {me.user_type !== 'staff' && <button type="button" className={button.chip} onClick={() => go({ to: 'support' })}>Contact support</button>}
        </TileHeader>
        <div className="px-4 pb-3">
          <Segmented label="Show" value={show} onChange={setShow} options={FILTERS.map(([value, label, f]) => ({ value, label, count: chats.filter(f).length }))} />
        </div>
        {shown.length === 0 ? <p className="px-6 pt-2 pb-6 text-sm text-muted">{EMPTY[show]}</p> : (
          <ul className="flex flex-col gap-1 px-3 pb-4">
            {shown.map((c) => <ChatRow key={c.session_id} chat={c} current={c.session_id === openId} onOpen={() => go({ chat: c.session_id })} />)}
          </ul>
        )}
      </section>

      {openId ? (
        <Thread key={openId} chatId={openId} onChat={onChat} onBack={() => go({})}
          onRestart={(person) => go({ to: person.user_id })} />
      ) : composing ? (
        <NewChat key={to} to={to} person={to === 'support' ? null : state?.person ?? chats.find((c) => c.other.user_id === Number(to))?.other} onBack={() => go({})}
          onStarted={(chat) => { onChat(chat); go({ chat: chat.session_id }) }} />
      ) : (
        <section aria-label="Conversation" className={`${frame.clipboard} hidden px-7 py-8 lg:block`}>
          <FrameArt kind="clipboard" tint={{ light: 'glacier', dark: 'royal' }} />
          <p className="font-semibold">Pick a conversation</p>
          <p className="mt-1 max-w-prose text-sm text-muted">
            To write to someone new, open their profile, request or account and choose Message.
            {me.user_type !== 'staff' && ' For help with TechSync itself, contact support.'}
          </p>
        </section>
      )}
    </div>
  )
}

function ChatRow({ chat: c, current, onOpen }) {
  const last = c.last_message
  const name = displayName(c.other)
  return (
    <li>
      <button type="button" onClick={onOpen} aria-current={current ? 'true' : undefined}
        className={`flex w-full cursor-pointer items-start gap-3 rounded-[14px] px-3 py-2.5 text-left hover:bg-select focus-visible:outline-2 focus-visible:outline-accent ${current ? 'bg-select' : ''}`}>
        <Hex initials={initialsOf(name)} tone={c.unread ? 'accent' : 'ink'} className="mt-0.5 size-9 text-[11px]" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-baseline justify-between gap-2">
            <span className={`min-w-0 truncate text-sm ${c.unread ? 'font-semibold' : 'font-medium'}`}>{name}</span>
            {last && <span className="shrink-0 text-xs text-muted tabular-nums">{dayLabel(last.created_at) === 'Today' ? time(last.created_at) : dayLabel(last.created_at)}</span>}
          </span>
          <span className="flex items-center gap-2">
            <span className={`min-w-0 flex-1 truncate text-[13px] ${c.unread ? 'text-ink' : 'text-muted'}`}>
              {last ? `${last.mine ? 'You: ' : ''}${last.content}` : 'No messages yet'}
            </span>
            {c.unread > 0 && (
              <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-ink tabular-nums">
                {c.unread}<span className="sr-only"> unread</span>
              </span>
            )}
            {c.status !== 'open' && <StatusBadge status={c.status} />}
          </span>
        </span>
      </button>
    </li>
  )
}

// Who started it (report §2.1: the interface shows the initiator and the receiver of every conversation).
function startedBy(c) {
  const who = c.my_role === 'i' ? 'You' : displayName(c.other).split(' ')[0]
  return `${who} started this conversation on ${date(c.created_at)}.`
}

function Thread({ chatId, onChat, onBack, onRestart }) {
  const res = useApi(`/chats/${chatId}/messages`)
  const { setData } = res
  const [notice, setNotice] = useState('')
  const [moving, setMoving] = useState(false)
  // Opening a conversation reads it, and sending changes its last message: pass the server's row back to the list.
  const chat = res.data?.chat
  const hasError = Boolean(res.error && !res.data)
  useEffect(() => { if (chat) onChat(chat) }, [chat, onChat])

  // Silent live refresh of incoming messages every 2.5 s while visible (D-116).
  useEffect(() => {
    if (hasError) return
    const controller = new AbortController()
    const poll = () => {
      if (document.visibilityState === 'hidden') return
      api(`/chats/${chatId}/messages`, { signal: controller.signal })
        .then((d) => setData(d))
        .catch(() => {})
    }
    const timer = setInterval(poll, 2_500)
    const onVisible = () => { if (document.visibilityState === 'visible') poll() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', poll)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', poll)
    }
  }, [chatId, setData, hasError])

  if (res.error && !res.data) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data) return <section aria-label="Conversation" className={`${frame.clipboard} px-7 py-8`}><FrameArt kind="clipboard" /><Loading label="Loading messages…" /></section>

  const { chat: c, messages } = res.data
  const name = displayName(c.other)
  const send = async (content) => {
    const { message, chat } = await api(`/chats/${c.session_id}/messages`, { method: 'POST', body: { content } })
    res.setData((d) => ({
      chat,
      messages: d.messages.some((m) => m.message_id === message.message_id) ? d.messages : [...d.messages, message],
    }))
  }
  // Either side closes or archives a conversation (Q-012, D-075).
  const move = async (status) => {
    setMoving(true)
    setNotice('')
    try {
      const { chat } = await api(`/chats/${c.session_id}`, { method: 'PATCH', body: { status } })
      res.setData((d) => ({ ...d, chat }))
    } catch (e) {
      setNotice(e.message)
    } finally {
      setMoving(false)
    }
  }

  return (
    <section aria-labelledby="thread-title" className={`${frame.clipboard} flex min-w-0 flex-col px-5 pt-4 pb-5 sm:px-7`}>
      <FrameArt kind="clipboard" />
      <ThreadHead name={name} type={c.other.user_type} note={startedBy(c)} onBack={onBack} status={c.status}>
        {c.status === 'open' && <button type="button" disabled={moving} className={button.chip} onClick={() => move('closed')}>Close</button>}
        {c.status !== 'archived' && <button type="button" disabled={moving} className={button.chip} onClick={() => move('archived')}>Archive</button>}
      </ThreadHead>
      {notice && <p role="alert" className="mt-2 text-sm text-danger">{notice}</p>}
      <MessageLog name={name} messages={messages} />
      {c.status === 'open' ? <Composer onSend={send} label={`Message ${name}`} /> : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[14px] bg-select px-4 py-3">
          <p className="text-sm text-muted">This conversation is {c.status}. It stays here to read, but no new messages can be added.</p>
          <button type="button" className={button.small} onClick={() => onRestart(c.other)}>Start a new one</button>
        </div>
      )}
    </section>
  )
}

function NewChat({ to, person, onBack, onStarted }) {
  const name = to === 'support' ? 'TechSync support' : person ? displayName(person) : 'New conversation'
  const send = async (content) => {
    const body = to === 'support' ? { to_support: true, content } : { receiver_id: Number(to), content }
    const { chat } = await api('/chats', { method: 'POST', body })
    onStarted(chat)
  }
  return (
    <section aria-labelledby="thread-title" className={`${frame.clipboard} flex min-w-0 flex-col px-5 pt-4 pb-5 sm:px-7`}>
      <FrameArt kind="clipboard" />
      <ThreadHead name={name} type={to === 'support' ? 'staff' : person?.user_type} onBack={onBack}
        note={to === 'support' ? 'Ask about an account, a payment or anything that went wrong. A staff member answers here.' : 'Your first message starts the conversation.'} />
      <p className="my-8 text-center text-sm text-muted">No messages yet.</p>
      <Composer onSend={send} label={`Message ${name}`} autoFocus />
    </section>
  )
}

function ThreadHead({ name, type, note, status, onBack, children }) {
  return (
    <div className="flex items-start gap-3 border-b border-line pb-4">
      <button type="button" onClick={onBack} className={`${button.chip} -ml-2 lg:hidden`}>Back</button>
      <Hex initials={initialsOf(name)} tone="accent" className="size-11 text-[13px]" />
      <div className="min-w-0 flex-1">
        <h2 id="thread-title" className="truncate text-lg font-semibold">{name}</h2>
        <p className="text-xs text-muted">{[WHO[type], note].filter(Boolean).join('. ')}</p>
      </div>
      {status && status !== 'open' && <StatusBadge status={status} />}
      {children && <div className="flex shrink-0 items-center gap-1">{children}</div>}
    </div>
  )
}

// The messages, oldest first, under day headings. A run of messages from one side shows its time once, at the end.
function MessageLog({ name, messages }) {
  const scroller = useRef(null)
  useLayoutEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length])
  const first = name.split(' ')[0]
  const lastMine = messages.findLast((m) => m.mine)

  return (
    <div ref={scroller} role="log" aria-label={`Messages with ${name}`} tabIndex={0}
      className="-mx-2 mt-2 max-h-[min(60vh,34rem)] min-h-56 overflow-y-auto px-2 py-3 focus-visible:outline-2 focus-visible:outline-accent">
      <ol className="flex flex-col">
        {messages.map((m, i) => {
          const prev = messages[i - 1]
          const next = messages[i + 1]
          const newDay = !prev || dayLabel(prev.created_at) !== dayLabel(m.created_at)
          const endsRun = !next || next.mine !== m.mine || new Date(next.created_at) - new Date(m.created_at) > 5 * 60_000 || dayLabel(next.created_at) !== dayLabel(m.created_at)
          return (
            <li key={m.message_id} className="flex flex-col">
              {newDay && <p className="my-3 self-center rounded-full bg-select px-3 py-0.5 text-xs font-medium text-muted">{dayLabel(m.created_at)}</p>}
              <div className={`flex max-w-[85%] flex-col sm:max-w-[75%] ${m.mine ? 'items-end self-end' : 'items-start self-start'} ${endsRun ? 'mb-3' : 'mb-1'}`}>
                <p style={m.mine ? BUBBLE.mine : BUBBLE.theirs}
                  className={`rounded-[18px] px-4 py-2.5 text-[15px] leading-snug break-words whitespace-pre-wrap ${m.mine ? 'rounded-br-none bg-accent text-accent-ink' : 'rounded-bl-none bg-card text-ink'}`}>
                  <span className="sr-only">{m.mine ? 'You' : first}: </span>{m.content}
                </p>
                {endsRun && (
                  <span className="mt-1 px-1 text-[11px] text-muted tabular-nums">
                    {time(m.created_at)}{m === lastMine && m === messages.at(-1) ? (m.is_read ? ', seen' : ', sent') : ''}
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

// Enter sends; Shift+Enter starts a new line.
function Composer({ onSend, label, autoFocus = false }) {
  const id = useId()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e) => {
    e?.preventDefault()
    if (busy) return
    if (!text.trim()) { setError('Write a message first.'); return }
    setBusy(true)
    setError('')
    try {
      await onSend(text.trim())
      setText('')
    } catch (err) {
      setError(err.fields?.content ?? err.fields?.receiver_id ?? err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 flex flex-col gap-1.5">
      <label htmlFor={id} className="sr-only">{label}</label>
      <div className="flex items-end gap-2">
        <textarea id={id} rows={2} value={text} autoFocus={autoFocus} placeholder="Write a message"
          aria-invalid={error ? 'true' : undefined} aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => { setText(e.target.value); if (error) setError('') }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e) }}
          className="min-h-12 w-full min-w-0 flex-1 resize-y rounded-[14px] border border-line bg-card px-3.5 py-2.5 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink" />
        <button type="submit" disabled={busy} className={`${button.accent} shrink-0`}>
          <SendHorizontal className="size-4" aria-hidden="true" />Send
        </button>
      </div>
      <p id={`${id}-error`} role="status" className="text-sm text-danger empty:hidden">{error}</p>
    </form>
  )
}
