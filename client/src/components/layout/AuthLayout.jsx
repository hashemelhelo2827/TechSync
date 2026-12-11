import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import Logo from '../ui/Logo.jsx'
import ThemeSwitch from '../ui/ThemeSwitch.jsx'
import GlyphField from '../domain/GlyphField.jsx'

// Shell for the signed-out pages: animated background, fixed header (logo left; nav and theme switch right).
export default function AuthLayout({ nav, children }) {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <div className="relative min-h-svh overflow-x-clip">
      <GlyphField />
      <header
        className={`fixed inset-x-0 top-0 z-20 flex items-center justify-between border-b px-5 py-4 transition-colors sm:px-8 sm:py-5 ${
          scrolled ? 'border-line bg-bg' : 'border-transparent'
        }`}
      >
        <Link to="/login" aria-label="TechSync home" className="text-ink">
          <Logo className="h-7 sm:h-[30px]" />
        </Link>
        <nav className="flex items-center gap-4 sm:gap-5">
          {nav}
          <ThemeSwitch />
        </nav>
      </header>
      {children}
    </div>
  )
}
