import { Moon, Sun } from 'lucide-react'
import { useTheme } from '../../lib/theme.js'

// Light / Dark as two pills (the app's top bar). The sign-in pages keep the compact ThemeSwitch.
export default function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const option = (value, label, Icon) => (
    <button
      type="button"
      aria-pressed={theme === value}
      onClick={() => setTheme(value)}
      className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
        theme === value ? 'bg-accent text-accent-ink' : 'text-muted hover:text-ink'
      }`}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
    </button>
  )
  return (
    <div role="group" aria-label="Theme" className="inline-flex items-center gap-0.5 rounded-full bg-card p-1 shadow-tile dark:shadow-none dark:ring-1 dark:ring-line">
      {option('light', 'Light', Sun)}
      {option('dark', 'Dark', Moon)}
    </div>
  )
}
