import { useId } from 'react'

// A row of mutually exclusive choices (radio buttons), e.g. a status filter.
// options: [{ value, label, count? }]
export default function Segmented({ label, options, value, onChange }) {
  const name = useId()
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{label}</legend>
      <div className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-full bg-card p-1 shadow-tile dark:shadow-none dark:ring-1 dark:ring-line">
        {options.map((o) => (
          <div key={o.value} className="relative shrink-0">
            <input
              type="radio"
              id={`${name}-${o.value}`}
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="peer sr-only"
            />
            <label
              htmlFor={`${name}-${o.value}`}
              className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[13px] whitespace-nowrap text-muted hover:text-ink peer-checked:bg-accent peer-checked:font-semibold peer-checked:text-accent-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-ink"
            >
              {o.label}
              {o.count !== undefined && <span className="tabular-nums opacity-70">{o.count}</span>}
            </label>
          </div>
        ))}
      </div>
    </fieldset>
  )
}
