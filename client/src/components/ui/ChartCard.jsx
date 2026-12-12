import { useId, useState } from 'react'
import FrameArt from './FrameArt.jsx'
import Table from './Table.jsx'
import { frame } from './frame.js'

// A chart with its title, an optional caveat, and a table view of the same numbers, so no value is
// only reachable by hovering (dataviz: tooltips enhance, they never gate).
export default function ChartCard({ title, caveat, table, children }) {
  const [asTable, setAsTable] = useState(false)
  const titleId = useId()
  return (
    <section aria-labelledby={titleId} className={`${frame.rack} p-6`}>
      <FrameArt kind="rack" />
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 id={titleId} className="text-[15px] font-semibold">{title}</h2>
          {caveat && <p className="mt-0.5 text-xs text-muted">{caveat}</p>}
        </div>
        {table && (
          <button
            type="button"
            aria-pressed={asTable}
            onClick={() => setAsTable((v) => !v)}
            className="h-8 shrink-0 cursor-pointer rounded-md border border-line px-2.5 text-xs font-medium text-ink hover:border-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {asTable ? 'Show chart' : 'Show table'}
          </button>
        )}
      </div>
      {asTable && table ? <Table caption={title} frame={null} {...table} /> : children}
    </section>
  )
}
