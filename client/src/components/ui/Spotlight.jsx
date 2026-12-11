// The one loud card on a page: what to do next (pay, review, start the job). Blue-to-brass gradient with a
// drawn hex-nut cluster, after the reference's "Go premium" card. Keep it to one per page.
export default function Spotlight({ title, children, action, className = '' }) {
  return (
    <section aria-label={title} className={`spotlight relative isolate flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-[22px] p-6 shadow-float ${className}`}>
      <svg viewBox="0 0 120 100" className="pointer-events-none absolute -top-4 right-28 -z-10 h-28 opacity-25" aria-hidden="true">
        {[[30, 30, 22], [68, 52, 16], [92, 24, 10]].map(([x, y, r]) => (
          <g key={x} transform={`translate(${x} ${y})`} fill="none" stroke="currentColor" strokeWidth="2.5">
            <polygon points={[0, 60, 120, 180, 240, 300].map((a) => `${r * Math.cos((a * Math.PI) / 180)},${r * Math.sin((a * Math.PI) / 180)}`).join(' ')} />
            <circle r={r * 0.45} />
          </g>
        ))}
      </svg>
      <div className="max-w-prose min-w-0 flex-1">
        <p className="text-[17px] font-semibold tracking-tight">{title}</p>
        {children && <div className="mt-1 text-sm text-white/85">{children}</div>}
      </div>
      {action}
    </section>
  )
}

