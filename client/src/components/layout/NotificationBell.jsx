import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Bell } from 'lucide-react'
import { api } from '../../lib/api.js'
import { dayLabel, time } from '../../lib/format.js'
import { describe } from '../../lib/notifications.js'

// The header's bell (D-106; report §7 "notifications (user_id, is_read): unread badge in the header").
// It loads on every page change and once a minute, so a bid or an award shows up without a reload.
// The panel works like the account menu: Escape or a click elsewhere closes it, and focus returns to the bell.

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink'
const REFRESH_MS = 4_000

export default function NotificationBell({ area }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [data, setData] = useState({ notifications: [], unread: 0 })
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const button = useRef(null)
  const panel = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    const load = () => {
      if (document.visibilityState === 'hidden') return
      api('/me/notifications', { signal: controller.signal })
        .then((d) => { setData(d); setFailed(false) })
        .catch((e) => { if (e.name !== 'AbortError') setFailed(true) })
    }
    load()
    const timer = setInterval(load, REFRESH_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', load)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', load)
    }
  }, [pathname])

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    api('/me/notifications', { signal: controller.signal })
      .then((d) => { setData(d); setFailed(false) })
      .catch((e) => { if (e.name !== 'AbortError') setFailed(true) })
    return () => controller.abort()
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    const onPointer = (e) => {
      if (!panel.current?.contains(e.target) && !button.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open])

  // Mark it read before leaving: the next page's reload must not answer before the change lands.
  const go = async (n, to) => {
    setOpen(false)
    if (!n.is_read) {
      setData((d) => ({ unread: Math.max(0, d.unread - 1), notifications: d.notifications.map((x) => (x === n ? { ...x, is_read: true } : x)) }))
      await api(`/me/notifications/${n.notification_id}`, { method: 'PATCH', body: { is_read: true } }).catch(() => {})
    }
    navigate(to)
  }

  const readAll = async () => {
    setData((d) => ({ unread: 0, notifications: d.notifications.map((x) => ({ ...x, is_read: true })) }))
    await api('/me/notifications/read-all', { method: 'POST' }).catch(() => {})
  }

  const { notifications, unread } = data
  const label = unread ? `Notifications, ${unread} unread` : 'Notifications'

  return (
    <div className="relative">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="notifications-panel"
        aria-label={label}
        className={`relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-card text-ink shadow-tile dark:shadow-none dark:ring-1 dark:ring-line ${focusRing}`}
      >
        <Bell className="size-[18px]" aria-hidden="true" />
        {unread > 0 && (
          <span aria-hidden="true" className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-semibold text-accent-ink ring-2 ring-panel">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          ref={panel}
          id="notifications-panel"
          role="region"
          aria-label="Notifications"
          className="absolute top-full right-0 z-40 mt-2 w-[min(23rem,calc(100vw-2rem))] rounded-[18px] bg-card p-2 shadow-window dark:ring-1 dark:ring-line"
        >
          <div className="flex items-center justify-between gap-3 px-3 pt-2 pb-2">
            <p className="text-[13px] font-semibold">{unread ? `${unread} unread` : 'All caught up'}</p>
            {unread > 0 && (
              <button type="button" onClick={readAll} className={`cursor-pointer rounded-md text-xs font-medium text-muted hover:text-ink ${focusRing}`}>
                Mark all as read
              </button>
            )}
          </div>
          {failed && !notifications.length ? (
            <p className="px-3 pb-3 text-sm text-muted">Notifications couldn&apos;t load. They&apos;ll try again shortly.</p>
          ) : !notifications.length ? (
            <p className="px-3 pb-3 text-sm text-muted">Nothing yet. Bids, finished jobs, orders and badges will show up here.</p>
          ) : (
            <ul className="max-h-[min(26rem,60svh)] overflow-y-auto">
              {notifications.map((n) => {
                const { text, to } = describe(n, area)
                return (
                  <li key={n.notification_id}>
                    <button
                      type="button"
                      onClick={() => go(n, to)}
                      className={`flex w-full cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-panel ${focusRing}`}
                    >
                      <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${n.is_read ? 'bg-transparent' : 'bg-accent'}`} />
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm ${n.is_read ? 'text-muted' : 'font-medium text-ink'}`}>
                          {text}
                          {!n.is_read && <span className="sr-only"> (unread)</span>}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted">{dayLabel(n.created_at)}, {time(n.created_at)}</span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
