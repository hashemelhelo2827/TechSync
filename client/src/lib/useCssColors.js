import { useMemo } from 'react'
import { useTheme } from './theme.js'

// Chart libraries draw SVG attributes, which can't read CSS variables, so read the theme's colours
// as values and re-read them whenever the theme changes.
export function useCssColors(names) {
  const { theme } = useTheme()
  const key = names.join(',')
  return useMemo(() => {
    const style = getComputedStyle(document.documentElement)
    return Object.fromEntries(key.split(',').map((n) => [n, style.getPropertyValue(`--${n}`).trim() || 'currentColor']))
    // theme is the trigger: the variables' values change with it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, theme])
}
