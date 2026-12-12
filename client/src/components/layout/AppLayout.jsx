import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router'
import { ChevronDown, LogOut, Menu, X } from 'lucide-react'
import GlyphField from '../domain/GlyphField.jsx'
import Hex from '../ui/Hex.jsx'
import Logo from '../ui/Logo.jsx'
import { Loading } from '../ui/PageState.jsx'
import ThemeToggle from '../ui/ThemeToggle.jsx'
import { useAuth } from '../../lib/auth/context.js'
import { initialsOf } from '../../lib/format.js'
import { MOCKS_ON } from '../../lib/env.js'
import { AREA_PATHS } from '../../lib/roles.js'
import { AREA_LABELS, visibleNav } from './nav.js'

// The signed-in shell (DECISIONS D-037): one rounded window floating on the sign-in page's animated
// background. Inside it, an icon rail (the area's pages) and a top bar with the page title,
// the theme and the account menu (sign out). Below the lg breakpoint the rail becomes a menu opened from the top bar.

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink'
const raised = 'shadow-tile dark:shadow-none dark:ring-1 dark:ring-line'

// Thin orbit lines and a few dots across the backdrop, after the reference's background. Fixed, behind the window.
function Orbits() {
  return (
    <svg className="orbits" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.2">
        <path d="M-80 640 C 260 380, 620 980, 1060 640 S 1500 260, 1560 120" />
        <path d="M300 -60 C 520 220, 980 -40, 1240 180 S 1460 520, 1520 600" opacity="0.7" />
      </g>
      <g fill="currentColor">
        <circle cx="1396" cy="640" r="5" className="fill-accent" />
        <circle cx="40" cy="760" r="4" className="fill-brass" />
        <circle cx="1180" cy="40" r="3" />
        <circle cx="210" cy="90" r="2.5" />
      </g>
    </svg>
  )
}

// A name shown beside a rail icon on hover and keyboard focus. The control's accessible name is its
// sr-only label, so screen readers never depend on this.
function Tip({ children }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-1/2 left-full z-50 ml-3 hidden -translate-y-1/2 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-card shadow-tile group-hover:block group-focus-visible:block"
    >
      {children}
    </span>
  )
}

// The ink focus ring would vanish on the ink rail, so rail controls use the card colour.
const railFocus = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white'

// One end of the rail: an S-curve that leaves the window's edge running straight along it and meets the rail's
// full width running straight down, so both joins are smooth. The bottom end is the same curve flipped.
function RailCap({ bottom = false }) {
  return (
    <svg viewBox="0 0 76 88" preserveAspectRatio="none" className={`block h-22 w-19 shrink-0 [@media(max-height:940px)]:h-12 text-rail ${bottom ? '-scale-y-100' : ''}`} aria-hidden="true">
      <path d="M0 0 C0 38 76 34 76 88 L0 88 Z" fill="currentColor" />
    </svg>
  )
}

// The account chip opens a small panel with the account and Sign out. Escape or a click elsewhere closes it,
// and focus goes back to the chip. Below md the chip is hidden; the menu dialog has its own Sign out.
function AccountMenu({ name, detail, initials, onSignOut }) {
  const [open, setOpen] = useState(false)
  const button = useRef(null)
  const panel = useRef(null)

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

  return (
    <div className="relative hidden md:block">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="account-menu"
        className={`flex cursor-pointer items-center gap-2.5 rounded-full bg-card py-1 pr-3 pl-1 text-left ${raised} ${focusRing}`}
      >
        <Hex initials={initials} className="size-9 text-[12px]" />
        <span className="min-w-0 leading-tight">
          <span className="block max-w-44 truncate text-[13px] font-semibold">{name}</span>
          <span className="block max-w-44 truncate text-xs text-muted">{detail}</span>
        </span>
        <ChevronDown className={`size-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div ref={panel} id="account-menu" className="absolute top-full right-0 z-40 mt-2 w-60 rounded-[18px] bg-card p-2 shadow-window dark:ring-1 dark:ring-line">
          <p className="px-3 pt-2 pb-3 text-xs text-muted">
            Signed in as <span className="block truncate text-[13px] font-semibold text-ink">{name}</span>
          </p>
          <button
            type="button"
            onClick={onSignOut}
            className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-panel ${focusRing}`}
          >
            <LogOut className="size-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}
    </div>
  )
}

const entryOf = (loc) => ({ key: loc.key, pathname: loc.pathname, to: `${loc.pathname}${loc.search}${loc.hash}` })

// Tracks visited routes inside the signed-in shell so sub-page BackLinks return to the page you came from.
function nextTrail(prev, loc, navType) {
  const entry = entryOf(loc)
  const cur = prev.entries[prev.index]
  if (cur.key === entry.key && cur.to === entry.to) return prev
  if (navType === 'PUSH') {
    const base = prev.entries.slice(0, prev.index + 1)
    if (base.at(-1).to === entry.to) return { entries: [...base.slice(0, -1), entry], index: base.length - 1 }
    return { entries: [...base, entry], index: base.length }
  }
  if (navType === 'REPLACE') {
    const base = prev.entries.slice(0, prev.index)
    return { entries: [...base, entry], index: base.length }
  }
  const found = prev.entries.findIndex((e) => e.key === entry.key)
  return found !== -1 ? { entries: prev.entries, index: found } : { entries: [entry], index: 0 }
}

function previousOf({ entries, index }) {
  const current = entries[index]
  for (let i = index - 1; i >= 0; i -= 1) {
    if (entries[i].pathname !== current.pathname) return { ...entries[i], delta: i - index }
  }
  return null
}

export default function AppLayout({ area }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { pathname } = location
  const navType = useNavigationType()
  const [trail, setTrail] = useState(() => ({ entries: [entryOf(location)], index: 0 }))
  const activeTrail = nextTrail(trail, location, navType)
  if (activeTrail !== trail) setTrail(activeTrail)
  const previous = previousOf(activeTrail)
  const [open, setOpen] = useState(false)
  const menuButton = useRef(null)
  const drawer = useRef(null)

  const home = AREA_PATHS[area]
  const items = visibleNav(area, user)
  const to = (item) => (item.path ? `${home}/${item.path}` : home)
  // The sidebar page itself, or the one a sub-page (a request, a profile) sits under.
  const current = items.find((item) => pathname === to(item)) ?? items.find((item) => item.path && pathname.startsWith(`${to(item)}/`))
  const title = current?.label ?? AREA_LABELS[area]

  useEffect(() => { document.title = `${title} | TechSync` }, [title])

  // Menu (small screens): focus moves to the current page's link, Escape closes it, focus returns.
  const close = () => { setOpen(false); menuButton.current?.focus() }
  useEffect(() => {
    if (!open) return
    drawer.current?.querySelector('nav [aria-current="page"], nav a')?.focus()
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      menuButton.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const signOut = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  const isCompany = user.user_type === 'company'
  const name = isCompany ? user.company_name : `${user.first_name} ${user.last_name}`
  const detail = isCompany ? `${user.first_name} ${user.last_name}` : AREA_LABELS[area]
  const initials = initialsOf(name)

  return (
    <div className="min-h-svh p-2 sm:p-4 lg:p-6 xl:p-8">
      {/* the sign-in page's animated background, held still behind the window (GlyphField `fixed`) */}
      <GlyphField fixed />
      <Orbits />

      <div className={`relative flex min-h-[calc(100svh-1rem)] rounded-[24px] bg-panel ring-1 ring-white/70 sm:min-h-[calc(100svh-2rem)] lg:min-h-[calc(100svh-3rem)] lg:rounded-[32px] xl:min-h-[calc(100svh-4rem)] shadow-window dark:ring-white/8`}>
        {/* The rail is a tab growing out of the window's left edge, as in the reference: flat against the edge,
            flaring out and back in with an S-curve at each end (RailCap). */}
        <aside aria-label="Main" className="sticky top-6 z-30 hidden h-[calc(100svh-3rem)] w-25 shrink-0 flex-col gap-4 pt-7 pb-12 lg:flex [@media(max-height:940px)]:gap-3 [@media(max-height:940px)]:pt-5 [@media(max-height:940px)]:pb-5 xl:top-8 xl:h-[calc(100svh-4rem)]">
          <div className="flex w-19 justify-center">
            <Link to={home} aria-label={`TechSync ${AREA_LABELS[area]} overview`} className={`rounded-md text-ink ${focusRing}`}>
              <Logo variant="mark" className="h-9" />
            </Link>
          </div>

          <div className="flex w-19 flex-col">
            <RailCap />
            <div className="-my-px flex flex-col items-center bg-rail py-2">
              <nav aria-label={`${AREA_LABELS[area]} pages`}>
                <ul className="flex flex-col gap-2 [@media(max-height:940px)]:gap-1">
                  {items.map((item) => (
                    <li key={item.path}>
                      <NavLink
                        to={to(item)}
                        end={!item.path}
                        className={({ isActive }) =>
                          `group relative grid size-11 place-items-center rounded-[16px] transition-colors [@media(max-height:940px)]:size-10 ${railFocus} ${
                            isActive ? 'bg-white text-rail shadow-float' : 'text-white/65 hover:bg-white/12 hover:text-white'
                          }`
                        }
                      >
                        <item.Icon className="size-5" aria-hidden="true" />
                        <span className="sr-only">{item.label}</span>
                        <Tip>{item.label}</Tip>
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </nav>

            </div>
            <RailCap bottom />
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center gap-3 px-4 pt-5 pb-2 sm:px-8 sm:pt-7 lg:pl-2">
            <button
              ref={menuButton}
              type="button"
              onClick={() => setOpen(true)}
              className={`grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-card text-ink lg:hidden ${raised} ${focusRing}`}
              aria-label="Open menu"
              aria-controls="app-menu"
              aria-expanded={open}
            >
              <Menu className="size-5" aria-hidden="true" />
            </button>
            <h1 className="min-w-0 flex-1 truncate text-[22px] font-semibold tracking-tight sm:text-[28px]">{title}</h1>
            {MOCKS_ON && (
              <span
                className="hidden rounded-full border border-dashed border-muted px-2.5 py-1 text-xs text-muted xl:inline"
                title="The TechSync server isn't connected yet, so everything here is sample data."
              >
                Sample data
              </span>
            )}
            <ThemeToggle />
            <AccountMenu name={name} detail={detail} initials={initials} onSignOut={signOut} />
          </header>

          <main className="w-full flex-1 px-4 pt-4 pb-8 sm:px-8 lg:pl-2">
            <Suspense fallback={<Loading />}>
              <Outlet context={{ area, item: current, previous }} />
            </Suspense>
          </main>
        </div>
      </div>

      {/* menu, below lg */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/30" onClick={close} aria-hidden="true" />
          <div
            ref={drawer}
            id="app-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className="absolute inset-y-2 left-2 flex w-[272px] flex-col rounded-[24px] bg-panel-solid shadow-window dark:ring-1 dark:ring-line"
          >
            <div className="flex h-16 shrink-0 items-center justify-between pr-3 pl-5">
              <Link to={home} onClick={() => setOpen(false)} className={`rounded-sm text-ink ${focusRing}`} aria-label={`TechSync ${AREA_LABELS[area]} overview`}>
                <Logo className="h-6" />
              </Link>
              <button type="button" onClick={close} className={`grid size-9 cursor-pointer place-items-center rounded-full text-muted hover:text-ink ${focusRing}`} aria-label="Close menu">
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>
            <nav aria-label={`${AREA_LABELS[area]} pages, menu`} className="flex-1 overflow-y-auto px-3">
              <ul className="flex flex-col gap-1">
                {items.map((item) => (
                  <li key={item.path}>
                    <NavLink
                      to={to(item)}
                      end={!item.path}
                      onClick={() => setOpen(false)}
                      className={({ isActive }) =>
                        `flex h-11 items-center gap-3 rounded-[14px] px-3 text-sm ${focusRing} ${
                          isActive ? 'bg-accent font-semibold text-accent-ink' : 'text-muted hover:bg-card hover:text-ink'
                        }`
                      }
                    >
                      <item.Icon className="size-[18px] shrink-0" aria-hidden="true" />
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
            <div className={`m-3 flex items-center gap-3 rounded-[18px] bg-card p-3 ${raised}`}>
              <Hex initials={initials} className="size-10 text-[13px]" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{name}</p>
                <p className="truncate text-xs text-muted">{detail}</p>
              </div>
              <button type="button" onClick={signOut} className={`grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-muted hover:text-ink ${focusRing}`} aria-label="Sign out">
                <LogOut className="size-[18px]" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
