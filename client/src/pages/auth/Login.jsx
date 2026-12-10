import { Link } from 'react-router'
import Logo from '../../components/ui/Logo.jsx'

// Placeholder: the approved prototype (intro video + sign-in form) is ported here next.
export default function Login() {
  return (
    <main className="grid min-h-svh place-items-center p-6">
      <div className="flex flex-col items-center gap-6">
        <Logo className="h-14" />
        <h1 className="text-xl font-semibold">Sign in</h1>
        <p className="text-sm text-muted">
          New to TechSync? <Link to="/register" className="text-ink underline">Create an account</Link>
        </p>
      </div>
    </main>
  )
}
