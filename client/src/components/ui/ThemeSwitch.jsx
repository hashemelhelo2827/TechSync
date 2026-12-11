import { Moon, Sun } from 'lucide-react'
import { useTheme } from '../../lib/theme.js'

// After shadcn/ui's Switch: a button with role="switch" and aria-checked.
export default function ThemeSwitch() {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  return (
    <button type="button" role="switch" aria-checked={dark} aria-label="Dark mode" onClick={toggle} className="theme-switch">
      <span className="thumb">
        <Sun className="sun" aria-hidden="true" />
        <Moon className="moon" aria-hidden="true" />
      </span>
    </button>
  )
}
