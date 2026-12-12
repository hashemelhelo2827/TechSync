import { useId } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { axisTicks } from '../../lib/format.js'
import { useCssColors } from '../../lib/useCssColors.js'
import { gearPath } from '../../lib/shapes.js'

// A line chart whose points are cogs with their value inside, after the reference's "cog-node" chart (D-050).
// Still one series in --series-1 (D-036): the cogs are the markers, not extra colour. Use inside a ChartCard,
// which gives the table view. `formatNode` must stay short (about five characters) to fit inside a cog.
const GEAR = gearPath(0, 0, 21, 17, 10)

export default function CogLineChart({ data, category, value, formatValue, formatNode, formatCategory = (v) => v, height = 300 }) {
  const c = useCssColors(['series-1', 'grid', 'muted', 'ink', 'card', 'line'])
  const areaId = `cog-area-${useId().replace(/[^a-z0-9]/gi, '')}`
  const axisText = { fill: c.muted, fontSize: 12 }
  const { ticks, format: formatTick } = axisTicks(Math.max(...data.map((d) => d[value])))

  const node = ({ cx, cy, index, payload }) => (
    <g key={payload[category]} transform={`translate(${cx} ${cy})`}>
      <path d={GEAR} className={`cog-node-gear${index % 2 ? ' is-reverse' : ''}`} style={{ '--i': index }} fill={c.card} stroke={c['series-1']} strokeWidth="2.5" strokeLinejoin="round" />
      <circle r="13.5" fill="none" stroke={c['series-1']} strokeOpacity="0.35" />
      <text textAnchor="middle" dominantBaseline="central" fontSize="10.5" fontWeight="700" fill={c.ink}>{formatNode(payload[value])}</text>
    </g>
  )

  const tip = ({ active, payload }) => {
    if (!active || !payload?.length) return null
    const row = payload[0].payload
    return (
      <div className="rounded-md border border-line bg-card px-3 py-2 text-xs shadow-sm">
        <p className="text-sm font-semibold text-ink">{formatValue(row[value])}</p>
        <p className="text-muted">{formatCategory(row[category])}</p>
      </div>
    )
  }

  return (
    <div style={{ height }} className="text-xs">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
        <ComposedChart data={data} margin={{ top: 28, right: 28, bottom: 4, left: 0 }}>
          <defs>
            <linearGradient id={areaId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={c['series-1']} stopOpacity="0.22" />
              <stop offset="100%" stopColor={c['series-1']} stopOpacity="0" />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={c.grid} vertical={false} />
          <XAxis dataKey={category} tickFormatter={formatCategory} tick={axisText} tickLine={false} axisLine={{ stroke: c.line }} padding={{ left: 28, right: 8 }} />
          <YAxis ticks={ticks} domain={[0, ticks.at(-1)]} tickFormatter={formatTick} tick={axisText} tickLine={false} axisLine={false} width={56} />
          <Tooltip content={tip} cursor={{ stroke: c.line }} isAnimationActive={false} />
          <Area type="monotone" dataKey={value} stroke="none" fill={`url(#${areaId})`} isAnimationActive={false} />
          <Line type="monotone" dataKey={value} stroke={c['series-1']} strokeWidth={2.5} dot={node} activeDot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
