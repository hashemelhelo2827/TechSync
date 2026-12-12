import Logo from './Logo.jsx'

// Full-screen wait while the saved session is checked: the nut turns, unless motion is reduced.
export default function Loader({ label = 'Loading TechSync' }) {
  return (
    <div className="grid min-h-svh place-items-center" role="status">
      <Logo variant="mark" className="h-10 text-muted motion-safe:animate-[spin_1.4s_linear_infinite]" />
      <span className="sr-only">{label}</span>
    </div>
  )
}
