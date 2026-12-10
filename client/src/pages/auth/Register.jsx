import { Link } from 'react-router'
import Logo from '../../components/ui/Logo.jsx'

// Placeholder: the approved prototype (story + two-step sign-up) is ported here next.
export default function Register() {
  return (
    <main className="grid min-h-svh place-items-center p-6">
      <div className="flex flex-col items-center gap-6">
        <Logo className="h-14" />
        <h1 className="font-display text-3xl font-extrabold">What is TechSync?</h1>
        <p className="text-sm text-muted">
          Already have an account? <Link to="/login" className="text-ink underline">Sign in</Link>
        </p>
      </div>
    </main>
  )
}
