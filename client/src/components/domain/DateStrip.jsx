import { useId } from 'react'

// A week of days with the chosen one circled, after the reference's calendar strip. `days` is
// [{ key, weekday, date, count }]; a day with nothing on it can't be picked. A radio group underneath,
// so the arrow keys move between days.
export default function DateStrip({ label, days, value, onChange }) {
  const name = useId()
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{label}</legend>
      <div className="grid grid-cols-7 gap-1">
        {days.map((d) => (
          <div key={d.key} className="relative">
            <input
              type="radio"
              id={`${name}-${d.key}`}
              name={name}
              value={d.key}
              checked={value === d.key}
              disabled={!d.count}
              onChange={() => onChange(d.key)}
              className="peer sr-only"
            />
            <label
              htmlFor={`${name}-${d.key}`}
              className="flex cursor-pointer flex-col items-center gap-1.5 rounded-[14px] py-2 text-muted peer-checked:text-ink peer-disabled:cursor-not-allowed peer-disabled:opacity-40 peer-focus-visible:outline-2 peer-focus-visible:outline-accent hover:bg-select peer-disabled:hover:bg-transparent peer-checked:[&_.day]:bg-accent peer-checked:[&_.day]:text-accent-ink peer-checked:[&_.day]:shadow-float"
            >
              <span className="text-[11px] font-medium">{d.weekday}</span>
              <span className="day grid size-9 place-items-center rounded-full text-sm font-semibold text-ink tabular-nums">{d.date}</span>
              <span className={`size-1 rounded-full ${d.count ? 'bg-brass' : 'bg-transparent'}`} aria-hidden="true" />
              <span className="sr-only">{d.count ? `, ${d.count} free ${d.count === 1 ? 'time' : 'times'}` : ', nothing free'}</span>
            </label>
          </div>
        ))}
      </div>
    </fieldset>
  )
}
