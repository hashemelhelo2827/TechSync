// Display formats. Money is Egyptian pounds (PLAN.md W10); dates are day month year.

const egp = new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP', maximumFractionDigits: 2 })
const egpWhole = new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP', maximumFractionDigits: 0 })
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const plain = new Intl.NumberFormat('en')

export const money = (v) => egp.format(Number(v))
export const moneyWhole = (v) => egpWhole.format(Number(v))
// Clean axis ticks from 0 up past `max`, in steps of 1, 2, 2.5 or 5 x 10^n, and one label style per axis:
// in full while the top tick is under 10,000 (0 / 2,000 / 4,000), compact once it reaches it (0 / 10K / 20K).
export function axisTicks(max, count = 4) {
  if (!(max > 0)) return { ticks: [0, 1], format: (v) => plain.format(v) }
  const raw = max / count
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw)
  const top = Math.ceil(max / step) * step
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step)
  return { ticks, format: (v) => (top >= 10000 ? compact.format(v) : plain.format(v)) }
}
export const number = (v) => plain.format(Number(v))
// Short figures for tight spots (a cog on a chart): 22,530 -> "22.5K".
export const numberCompact = (v) => compact.format(Number(v))

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const dayShort = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const monthYear = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const monthOnly = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })

export const date = (iso) => day.format(new Date(iso))
// Same year as today: "9 Dec". Otherwise "9 Dec 2025".
export const dateShort = (iso) => {
  const d = new Date(iso)
  return d.getFullYear() === new Date().getFullYear() ? dayShort.format(d) : day.format(d)
}
// "2026-07" -> "Jul 2026" / "Jul"
export const month = (ym) => monthYear.format(new Date(`${ym}-01T00:00:00Z`))
export const monthShort = (ym) => monthOnly.format(new Date(`${ym}-01T00:00:00Z`))

export const fullName = (p) => (p ? `${p.first_name} ${p.last_name}` : '')
// "Mariam El-Sayed" -> "ME"
export const initialsOf = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('')

// "in_progress" -> "In progress" (status values, report §3.12.2)
export const statusLabel = (value) => value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ')
// "14:05"
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
export const time = (iso) => clock.format(new Date(iso))
// A day heading in a conversation: "Today", "Yesterday", else "9 Dec" (dateShort).
export const dayLabel = (iso) => {
  const d = new Date(iso)
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((start(new Date()) - start(d)) / 86_400_000)
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : dateShort(iso)
}
