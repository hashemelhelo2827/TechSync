// A ring with the figure in its middle, after the reference's "90%" cards. `value` of `max`; the label is
// what a screen reader hears, since the ring itself is drawn.
export default function ProgressRing({ value, max, label, size = 52, tone = 'accent', children }) {
  const r = 22
  const c = 2 * Math.PI * r
  const part = max ? Math.min(1, value / max) : 0
  const stroke = tone === 'brass' ? 'stroke-brass' : tone === 'good' ? 'stroke-good' : 'stroke-accent'
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg viewBox="0 0 52 52" className="absolute inset-0 size-full -rotate-90" aria-hidden="true">
        <circle cx="26" cy="26" r={r} fill="none" strokeWidth="4" className="stroke-line" />
        <circle cx="26" cy="26" r={r} fill="none" strokeWidth="4" strokeLinecap="round" className={stroke} strokeDasharray={`${part * c} ${c}`} />
      </svg>
      <span className="relative text-[12px] font-semibold tabular-nums" aria-hidden="true">{children ?? `${Math.round(part * 100)}%`}</span>
    </span>
  )
}
