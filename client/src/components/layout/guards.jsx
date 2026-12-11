import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '../../lib/auth/context.js'
import { areaOf, homeFor } from '../../lib/roles.js'
import Loader from '../ui/Loader.jsx'

// An area (/customer, /company, …) is for its own account type only. Signed-out visitors go to sign in
// and come back afterwards; a signed-in user in the wrong area is sent to their own.
export function RequireArea({ area, children }) {
  const { status, user } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <Loader />
  if (status === 'signed-out') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }
  if (areaOf(user) !== area) return <Navigate to={homeFor(user)} replace />
  return children
}

// A page the account can't use (nav.js `show`), e.g. Inventory for a company that doesn't sell parts.
export function RequireItem({ item, home, children }) {
  const { user } = useAuth()
  if (item.show && !item.show(user)) return <Navigate to={home} replace />
  return children
}

// Sign in and sign up are for signed-out visitors. Signing in lands here too: this sends the user
// back to the page they were stopped at, or to their area's overview.
export function SignedOutOnly() {
  const { status, user } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <Loader />
  if (status === 'signed-in') {
    const home = homeFor(user)
    const from = location.state?.from
    return <Navigate to={from?.startsWith(home) ? from : home} replace />
  }
  return <Outlet />
}
