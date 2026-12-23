import { lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import AuthProvider from './lib/auth/AuthProvider.jsx'
import { AREA_PATHS } from './lib/roles.js'
import AppLayout from './components/layout/AppLayout.jsx'
import { RequireArea, RequireItem, SignedOutOnly } from './components/layout/guards.jsx'
import { NAV } from './components/layout/nav.js'
import Login from './pages/auth/Login.jsx'
import Register from './pages/auth/Register.jsx'
import NotBuilt from './pages/shared/NotBuilt.jsx'
import NotFound from './pages/shared/NotFound.jsx'

// Built pages, by area and nav.js path. Each loads on first visit, so one area's code never slows another.
// Any path not listed here shows <NotBuilt />.
const messages = lazy(() => import('./pages/shared/Messages.jsx'))
const myTickets = lazy(() => import('./pages/shared/MyTickets.jsx'))
const PAGES = {
  customer: {
    '': lazy(() => import('./pages/customer/Overview.jsx')),
    technicians: lazy(() => import('./pages/customer/SearchTechnicians.jsx')),
    companies: lazy(() => import('./pages/customer/Companies.jsx')),
    requests: lazy(() => import('./pages/customer/MyRequests.jsx')),
    assets: lazy(() => import('./pages/customer/AssetsFamily.jsx')),
    parts: lazy(() => import('./pages/shared/Parts.jsx')),
    orders: lazy(() => import('./pages/shared/MyOrders.jsx')),
    payments: lazy(() => import('./pages/shared/MyPayments.jsx')),
    messages,
    tickets: myTickets,
    points: lazy(() => import('./pages/shared/Points.jsx')),
    settings: lazy(() => import('./pages/shared/Settings.jsx')),
  },
  technician: {
    '': lazy(() => import('./pages/technician/Overview.jsx')),
    'open-requests': lazy(() => import('./pages/technician/OpenRequests.jsx')),
    jobs: lazy(() => import('./pages/technician/MyJobs.jsx')),
    availability: lazy(() => import('./pages/technician/Availability.jsx')),
    parts: lazy(() => import('./pages/shared/Parts.jsx')),
    orders: lazy(() => import('./pages/shared/MyOrders.jsx')),
    payments: lazy(() => import('./pages/shared/MyPayments.jsx')),
    messages,
    tickets: myTickets,
    points: lazy(() => import('./pages/shared/Points.jsx')),
    profile: lazy(() => import('./pages/technician/Profile.jsx')),
    settings: lazy(() => import('./pages/shared/Settings.jsx')),
  },
  company: {
    '': lazy(() => import('./pages/company/Overview.jsx')),
    inventory: lazy(() => import('./pages/company/Inventory.jsx')),
    orders: lazy(() => import('./pages/company/Orders.jsx')),
    sales: lazy(() => import('./pages/company/Sales.jsx')),
    technicians: lazy(() => import('./pages/company/Technicians.jsx')),
    requests: lazy(() => import('./pages/company/Requests.jsx')),
    reviews: lazy(() => import('./pages/company/Reviews.jsx')),
    messages,
    tickets: myTickets,
    points: lazy(() => import('./pages/shared/Points.jsx')),
    profile: lazy(() => import('./pages/company/Profile.jsx')),
    settings: lazy(() => import('./pages/shared/Settings.jsx')),
  },
  admin: {
    '': lazy(() => import('./pages/staff/Overview.jsx')),
    tickets: lazy(() => import('./pages/staff/Tickets.jsx')),
    requests: lazy(() => import('./pages/staff/Requests.jsx')),
    disputes: lazy(() => import('./pages/staff/Disputes.jsx')),
    payments: lazy(() => import('./pages/staff/Payments.jsx')),
    users: lazy(() => import('./pages/staff/Users.jsx')),
    admins: lazy(() => import('./pages/staff/Admins.jsx')),
    reports: lazy(() => import('./pages/staff/Reports.jsx')),
    catalog: lazy(() => import('./pages/staff/Catalog.jsx')),
    rules: lazy(() => import('./pages/staff/RuleBuilder.jsx')),
    messages,
    settings: lazy(() => import('./pages/shared/Settings.jsx')),
  },
}

// Pages under a sidebar page (a profile, a request, a checkout). The sidebar page stays highlighted.
// The leaderboard and challenges sit under Points and badges in every area that earns points (D-069).
const pointsViews = {
  'points/leaderboard': lazy(() => import('./pages/shared/Leaderboard.jsx')),
  'points/challenges': lazy(() => import('./pages/shared/Challenges.jsx')),
}
const SUBPAGES = {
  customer: {
    'technicians/:id': lazy(() => import('./pages/customer/TechnicianProfile.jsx')),
    'companies/:id': lazy(() => import('./pages/customer/CompanyProfile.jsx')),
    'requests/new': lazy(() => import('./pages/customer/NewRequest.jsx')),
    'requests/:id': lazy(() => import('./pages/customer/RequestDetail.jsx')),
    'requests/:id/pay': lazy(() => import('./pages/customer/Checkout.jsx')),
    'requests/:id/review': lazy(() => import('./pages/customer/WriteReview.jsx')),
    ...pointsViews,
  },
  technician: {
    'jobs/:id': lazy(() => import('./pages/technician/JobDetail.jsx')),
    'jobs/:id/invoice': lazy(() => import('./pages/technician/SubmitInvoice.jsx')),
    ...pointsViews,
  },
  company: pointsViews,
}

// One area per account type (lib/roles.js); each area's routes come from its sidebar (components/layout/nav.js).
export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<Navigate to="/register" replace />} /> {/* the sign-up story is the front page (D-077) */}
        <Route element={<SignedOutOnly />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
        </Route>

        {Object.entries(NAV).map(([area, items]) => {
          const home = AREA_PATHS[area]
          return (
            <Route key={area} path={home} element={<RequireArea area={area}><AppLayout area={area} /></RequireArea>}>
              {items.map((item) => {
                const Page = PAGES[area]?.[item.path] ?? NotBuilt
                const page = <RequireItem item={item} home={home}><Page /></RequireItem>
                return item.path ? <Route key={item.path} path={item.path} element={page} /> : <Route key="index" index element={page} />
              })}
              {Object.entries(SUBPAGES[area] ?? {}).map(([path, Page]) => <Route key={path} path={path} element={<Page />} />)}
              <Route path="*" element={<Navigate to={home} replace />} />
            </Route>
          )
        })}

        <Route path="*" element={<NotFound />} />
      </Routes>
    </AuthProvider>
  )
}
