import { useState } from 'react'
import { useAuth } from '../../lib/auth/context.js'
import { resetDb } from '../../mocks/db.js'
import { DEMO_ACCOUNTS } from '../../mocks/seed.js'

// Shown under the sign-in form while the fake API is on (DECISIONS D-033): one click signs in as a
// sample account of each type. The fake API accepts any password for these accounts.
export default function DemoAccounts() {
  const { login } = useAuth()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [reset, setReset] = useState(false)

  const signInAs = async (email) => {
    setBusy(email)
    setError('')
    try {
      await login({ email, password: 'sample' })
    } catch (e) {
      setError(e.message || 'Could not sign in with that sample account.')
    } finally {
      setBusy('')
    }
  }

  return (
    <section aria-labelledby="demo-title" className="rounded-[10px] border border-dashed border-line bg-card/80 p-5 text-sm">
      <h2 id="demo-title" className="font-semibold">Try a sample account</h2>
      <p className="mt-1 text-[13px] text-muted">The server isn't connected yet, so TechSync runs on sample data in development.</p>
      <ul className="mt-3 grid gap-1.5">
        {DEMO_ACCOUNTS.map(({ area, email, name }) => (
          <li key={email}>
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => signInAs(email)}
              className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-md border border-line px-3 py-2 text-left hover:border-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-wait disabled:opacity-60"
            >
              <span className="font-semibold">Sign in as {area.toLowerCase()}</span>
              <span className="truncate text-[13px] text-muted">{busy === email ? 'Signing in…' : name}</span>
            </button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
      <button
        type="button"
        onClick={() => { resetDb(); setReset(true) }}
        className="mt-3 cursor-pointer text-[13px] text-muted underline hover:text-ink"
      >
        Reset sample data
      </button>
      {reset && <p role="status" className="mt-1 text-[13px] text-muted">Sample data is back to its starting state.</p>}
    </section>
  )
}
