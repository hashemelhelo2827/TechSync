// A tile's title row: the title (and a count) on the left, small icon chips on the right ("Edit", "Clear",
// "Share" in the reference). Pass the chips as children; style them with `chip` from button.js.
export default function TileHeader({ id, title, count, note, children, className = '' }) {
  return (
    <div className={`flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-6 pt-5 pb-3 ${className}`}>
      <div className="min-w-0">
        <h3 id={id} className="flex items-center gap-2 text-[15px] font-semibold">
          {title}
          {count !== undefined && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent-soft px-1.5 text-[11px] font-semibold text-accent-text tabular-nums">{count}</span>}
        </h3>
        {note && <p className="mt-0.5 text-[13px] text-muted">{note}</p>}
      </div>
      {children && <div className="flex items-center gap-1">{children}</div>}
    </div>
  )
}
