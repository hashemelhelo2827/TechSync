// Geometry for the shape containers and cog-node chart (components/ui/Shapes.jsx, CogLineChart.jsx; D-050).

const pt = (cx, cy, r, a) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`

// A spur gear: `teeth` flat-topped teeth between radius `root` and `outer`.
export function gearPath(cx, cy, outer, root, teeth) {
  const step = (Math.PI * 2) / teeth
  let d = ''
  for (let i = 0; i < teeth; i++) {
    const a = i * step - Math.PI / 2
    d += `${i ? 'A' + ` ${root} ${root} 0 0 1 ` : 'M '}${pt(cx, cy, root, a - step * 0.26)} `
    d += `L ${pt(cx, cy, outer, a - step * 0.16)} L ${pt(cx, cy, outer, a + step * 0.16)} L ${pt(cx, cy, root, a + step * 0.26)} `
  }
  return `${d}A ${root} ${root} 0 0 1 ${pt(cx, cy, root, -Math.PI / 2 - step * 0.26)} Z`
}

// The twelve-point socket inside a ring spanner.
export const starPath = (cx, cy, outer, inner, points = 12) =>
  Array.from({ length: points * 2 }, (_, i) => `${i ? 'L' : 'M'} ${pt(cx, cy, i % 2 ? inner : outer, (i * Math.PI) / points - Math.PI / 2)}`).join(' ') + ' Z'
