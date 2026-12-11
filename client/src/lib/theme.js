import { useCallback, useSyncExternalStore } from 'react'

// The theme lives on <html data-theme> (set before first paint by index.html) and in localStorage.
const KEY = 'techsync-theme'
const root = () => document.documentElement

function subscribe(onChange) {
  const observer = new MutationObserver(onChange)
  observer.observe(root(), { attributes: true, attributeFilter: ['data-theme'] })
  return () => observer.disconnect()
}
const read = () => (root().dataset.theme === 'dark' ? 'dark' : 'light')

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, read, () => 'light')
  const setTheme = useCallback((next) => {
    root().dataset.theme = next
    try { localStorage.setItem(KEY, next) } catch { /* private mode: keep it for this visit only */ }
  }, [])
  const toggle = useCallback(() => setTheme(read() === 'dark' ? 'light' : 'dark'), [setTheme])
  return { theme, toggle, setTheme }
}

export const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
