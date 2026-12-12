import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import FrameArt from './FrameArt.jsx'
import { frame as frames } from './frame.js'

// A data table. columns: [{ key, header, cell(row), sort?(row), align?: 'right', className? }].
// A column with `sort` gets a header button; aria-sort tells screen readers the current order.
// frame: the long frame it is drawn in (frame.js, D-056), 'track' by default; null for a table inside another frame.
export default function Table({ columns, rows, rowKey, caption, empty = 'Nothing to show yet.', initialSort, frame = 'track', className = '' }) {
  const [sort, setSort] = useState(initialSort ?? null) // { key, dir: 'asc' | 'desc' }

  const sorted = useMemo(() => {
    const col = sort && columns.find((c) => c.key === sort.key)
    if (!col?.sort) return rows
    const dir = sort.dir === 'asc' ? 1 : -1
    return [...rows].sort((a, b) => {
      const x = col.sort(a)
      const y = col.sort(b)
      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir
    })
  }, [rows, columns, sort])

  const toggle = (key) => setSort((s) => (s?.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }))

  return (
    <div className={`${frame ? frames[frame] : ''} ${className}`}>
      {frame && <FrameArt kind={frame} />}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-b border-line">
              {columns.map((c) => {
                const active = sort?.key === c.key
                const right = c.align === 'right'
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={`h-11 px-5 text-xs font-medium whitespace-nowrap text-muted ${right ? 'text-right' : 'text-left'}`}
                  >
                    {c.sort ? (
                      <button
                        type="button"
                        onClick={() => toggle(c.key)}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-sm hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${active ? 'text-ink' : ''} ${right ? 'flex-row-reverse' : ''}`}
                      >
                        {c.header}
                        {active && (sort.dir === 'asc' ? <ArrowUp className="size-3.5" aria-hidden="true" /> : <ArrowDown className="size-3.5" aria-hidden="true" />)}
                      </button>
                    ) : c.header}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr><td colSpan={columns.length} className="px-5 py-12 text-center text-muted">{empty}</td></tr>
            ) : sorted.map((row) => (
              <tr key={rowKey(row)} className="border-b border-line last:border-b-0">
                {columns.map((c) => (
                  <td key={c.key} className={`px-5 py-3.5 align-middle ${c.align === 'right' ? 'text-right tabular-nums' : ''} ${c.className ?? ''}`}>
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
