import logo from '../../assets/brand/techsync-logo.svg?raw'
import mark from '../../assets/brand/techsync-mark.svg?raw'

// Inlined so the SVG's currentColor follows the text colour (and so the theme).
// Safe: these are the project's own static brand files, never user input.
export default function Logo({ variant = 'full', className = '' }) {
  return (
    <span
      role="img"
      aria-label="TechSync"
      className={`inline-flex [&>svg]:h-full [&>svg]:w-auto ${className}`}
      dangerouslySetInnerHTML={{ __html: variant === 'mark' ? mark : logo }}
    />
  )
}
