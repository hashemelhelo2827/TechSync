import { Link } from 'react-router'
import GlyphField from '../../components/domain/GlyphField.jsx'
import Logo from '../../components/ui/Logo.jsx'

export default function NotFound() {
  return (
    <>
      <GlyphField fixed />
      <main className="relative grid min-h-svh place-items-center p-6 text-center">
        <div className="flex flex-col items-center gap-4 rounded-[10px] bg-bg/80 p-6" data-keepout>
          <Logo variant="mark" className="h-12" />
          <h1 className="text-xl font-semibold">This page doesn't exist</h1>
          <p className="text-sm text-muted">Check the address, or go back to sign in.</p>
          <Link to="/login" className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-card">Go to sign in</Link>
        </div>
      </main>
    </>
  )
}
