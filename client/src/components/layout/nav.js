import {
  Award, Boxes, Building2, CalendarClock, ChartColumn, ClipboardList, FileBarChart, Inbox, LayoutDashboard,
  LifeBuoy, MessageSquare, Package, Scale, Search, Settings, ShieldCheck, Star, UserRound, Users,
  Wallet, Wrench,
} from 'lucide-react'
import { AREA_PATHS, employsTechnicians, sellsParts } from '../../lib/roles.js'

// The sidebar of each area, and therefore its routes. Pages come from PLAN.md §6; `covers` names the
// functionalities (report §2.2–§2.7) each page implements, so an unbuilt page says what it is for.
// `show` hides a page the user's account can't use; its route then sends them to the overview.

const overview = (covers) => ({ path: '', label: 'Overview', Icon: LayoutDashboard, covers })
const messages = { path: 'messages', label: 'Messages', Icon: MessageSquare, covers: 'Chat (report §2.1)' }
const points = (covers) => ({ path: 'points', label: 'Points and badges', Icon: Award, covers })
const settings = (covers) => ({ path: 'settings', label: 'Settings', Icon: Settings, covers })

export const NAV = {
  customer: [
    overview('Customer functionality 6 (track your requests at a glance)'),
    { path: 'technicians', label: 'Find a technician', Icon: Search, covers: 'Customer functionalities 2, 4 and 5' },
    { path: 'requests', label: 'My requests', Icon: ClipboardList, covers: 'Customer functionalities 3, 5, 6, 7 and 8' },
    { path: 'parts', label: 'Parts catalog', Icon: Boxes, covers: 'Ordering parts (report §5 item 24, DECISIONS D-078)' },
    { path: 'orders', label: 'Orders', Icon: Package, covers: 'Customer functionality 9' },
    { path: 'payments', label: 'Payments', Icon: Wallet, covers: 'Customer functionalities 7 and 9' },
    messages,
    points('Badges and Royal Points (report §2.1, PLAN.md §5)'),
    settings('Customer functionalities 1 and 10'),
  ],
  technician: [
    overview('Technician functionalities 6 and 12'),
    { path: 'open-requests', label: 'Open requests', Icon: Inbox, covers: 'Technician functionality 4' },
    { path: 'jobs', label: 'My jobs', Icon: Wrench, covers: 'Technician functionalities 5, 6 and 9' },
    { path: 'availability', label: 'Availability', Icon: CalendarClock, covers: 'Technician functionality 3' },
    { path: 'parts', label: 'Parts catalog', Icon: Boxes, covers: 'Technician functionalities 7 and 8' },
    { path: 'orders', label: 'Orders', Icon: Package, covers: 'Technician functionality 8' },
    messages,
    points('Technician functionalities 10 and 12'),
    { path: 'profile', label: 'Profile', Icon: UserRound, covers: 'Technician functionalities 1, 2 and 10' },
    settings('Technician functionality 11'),
  ],
  company: [
    overview('Company functionality C3'),
    { path: 'inventory', label: 'Inventory', Icon: Boxes, covers: 'Company functionalities 3, 4 and 5', show: sellsParts },
    { path: 'orders', label: 'Orders', Icon: Package, covers: 'Company functionality 6', show: sellsParts },
    { path: 'sales', label: 'Sales', Icon: ChartColumn, covers: 'Company functionality 7', show: sellsParts },
    { path: 'technicians', label: 'Technicians', Icon: Users, covers: 'Company functionality C2 (DECISIONS D-031)', show: employsTechnicians },
    { path: 'reviews', label: 'Reviews', Icon: Star, covers: 'Company functionality C4' },
    messages,
    points('Badges and Royal Points (report §2.1, PLAN.md §5)'),
    { path: 'profile', label: 'Company profile', Icon: Building2, covers: 'Company functionalities 2 and C1' },
    settings('Company functionalities 8 and C5'),
  ],
  // One staff area for admin and support work (D-059): Admin functionalities 1–7 and Support 1–8.
  // Admin functionality 8 (audit log) is out of scope: Hashem dropped it.
  admin: [
    overview('Admin functionality 3 and Support functionality 3 (key figures and what needs attention)'),
    { path: 'tickets', label: 'Tickets', Icon: LifeBuoy, covers: 'Support functionalities 2 and 5' },
    { path: 'requests', label: 'Service requests', Icon: ClipboardList, covers: 'Support functionality 3' },
    { path: 'disputes', label: 'Disputes', Icon: Scale, covers: 'Admin functionality 6 and Support functionality 3' },
    { path: 'payments', label: 'Payments', Icon: Wallet, covers: 'Admin functionality 6' },
    { path: 'users', label: 'Users', Icon: Users, covers: 'Admin functionality 5 and Support functionality 4' },
    { path: 'admins', label: 'Staff accounts', Icon: ShieldCheck, covers: 'Admin functionality 2' },
    { path: 'reports', label: 'Reports', Icon: FileBarChart, covers: 'Admin functionalities 3 and 4, Support functionalities 6 and 7' },
    { path: 'rules', label: 'Points rules', Icon: Award, covers: 'Rule builder, badges and challenges (PLAN.md §5)' },
    messages,
    settings('Admin functionalities 1 and 7, Support functionalities 1 and 8'),
  ],
}

export const AREA_LABELS = {
  customer: 'Customer',
  technician: 'Technician',
  company: 'Company',
  admin: 'Staff',
}

export const visibleNav = (area, user) => NAV[area].filter((item) => !item.show || item.show(user))

// Human-readable name for a route inside `area`, used by BackLink when returning to the previous page.
export function pageLabel(area, pathname) {
  const home = AREA_PATHS[area]
  if (!home || !pathname) return null
  const items = NAV[area] ?? []
  const navMatch = items.find((item) => pathname === (item.path ? `${home}/${item.path}` : home))
  if (navMatch) return navMatch.label
  if (!pathname.startsWith(`${home}/`)) return null
  const rest = pathname.slice(home.length + 1)
  if (rest === 'points/leaderboard') return 'Leaderboard'
  if (rest === 'points/challenges') return 'Challenges'
  if (rest === 'requests/new') return 'New request'
  if (/^requests\/[^/]+\/pay$/.test(rest)) return 'Checkout'
  if (/^requests\/[^/]+\/review$/.test(rest)) return 'Write a review'
  const req = rest.match(/^requests\/([^/]+)$/)
  if (req) return `Request #${req[1]}`
  if (/^technicians\/[^/]+$/.test(rest)) return 'Technician profile'
  if (/^jobs\/[^/]+\/invoice$/.test(rest)) return 'Submit invoice'
  const job = rest.match(/^jobs\/([^/]+)$/)
  if (job) return `Job #${job[1]}`
  return null
}
