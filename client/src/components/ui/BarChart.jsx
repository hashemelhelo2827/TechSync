import { Bar, BarChart as Chart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { axisTicks } from '../../lib/format.js'
import { useCssColors } from '../../lib/useCssColors.js'

// One series as bars, drawn to the dataviz mark specs: <= 24px thick, 4px rounded data end and square at
// the baseline, hairline grid (columns only), recessive axes, no legend (one series: the card title names it).
// layout "columns" puts categories along the bottom (months) with a value axis; "bars" lists them down
// the side (parts) and prints each value at its bar's end instead of a value axis.
export default function BarChart({ data, category, value, formatValue, formatLabel = formatValue, formatCategory = (v) => v, layout = 'columns', height = 260, valueName }) {
  const c = useCssColors(['series-1', 'grid', 'muted', 'ink', 'card', 'line'])
  const columns = layout === 'columns'
  const axisText = { fill: c.muted, fontSize: 12 }
  const { ticks, format: formatTick } = axisTicks(Math.max(...data.map((d) => d[value])))

  const tip = ({ active, payload }) => {
    if (!active || !payload?.length) return null
    const row = payload[0].payload
    return (
      <div className="rounded-md border border-line bg-card px-3 py-2 text-xs shadow-sm">
        <p className="text-sm font-semibold text-ink">{formatValue(row[value])}</p>
        <p className="text-muted">{formatCategory(row[category])}{valueName ? `, ${valueName}` : ''}</p>
      </div>
    )
  }

  return (
    <div style={{ height }} className="text-xs">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
        <Chart data={data} layout={columns ? 'horizontal' : 'vertical'} margin={{ top: 4, right: columns ? 8 : 96, bottom: 0, left: columns ? 0 : 8 }} barCategoryGap="30%">
          {columns && <CartesianGrid stroke={c.grid} vertical={false} />}
          {columns ? (
            <>
              <XAxis dataKey={category} tickFormatter={formatCategory} tick={axisText} tickLine={false} axisLine={{ stroke: c.line }} />
              <YAxis ticks={ticks} domain={[0, ticks.at(-1)]} tickFormatter={formatTick} tick={axisText} tickLine={false} axisLine={false} width={56} />
            </>
          ) : (
            <>
              <XAxis type="number" domain={[0, 'dataMax']} hide />
              <YAxis type="category" dataKey={category} tickFormatter={formatCategory} tick={{ ...axisText, fill: c.ink }} tickLine={false} axisLine={{ stroke: c.line }} width={170} />
            </>
          )}
          <Tooltip content={tip} cursor={{ fill: c.line, opacity: 0.35 }} isAnimationActive={false} />
          <Bar dataKey={value} fill={c['series-1']} maxBarSize={24} radius={columns ? [4, 4, 0, 0] : [0, 4, 4, 0]} isAnimationActive={false}>
            {!columns && <LabelList dataKey={value} position="right" formatter={formatLabel} fill={c.ink} fontSize={12} offset={8} />}
          </Bar>
        </Chart>
      </ResponsiveContainer>
    </div>
  )
}
