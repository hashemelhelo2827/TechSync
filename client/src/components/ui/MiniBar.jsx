// A thin progress bar with its percentage, after the reference's task rows. Decorative next to a figure that
// already says the same, so it is hidden from screen readers unless `label` is given.
export default function MiniBar({ value, max, label, className = '' }) {
  const pct = max ? Math.round(Math.min(1, value / max) * 100) : 0
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <span className="w-9 text-right text-xs font-semibold tabular-nums">{pct}%</span>
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-accent-soft">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
      </span>
    </span>
  )
}
