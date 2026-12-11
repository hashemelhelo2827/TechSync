import { useId } from 'react'

// Label + input + optional hint + validation message, wired for screen readers.
// Pass react-hook-form's register(...) result straight through: <Field label="Email" {...register('email')} />
export default function Field({ label, hint, error, className = '', id, ref, ...input }) {
  const auto = useId()
  const fieldId = id ?? auto
  const hintId = hint ? `${fieldId}-hint` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  return (
    <div className={`mb-4 ${className}`}>
      <label htmlFor={fieldId} className="mb-1.5 block text-[13px]">{label}</label>
      <input
        id={fieldId}
        ref={ref}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
        className={`h-10 w-full rounded-md border bg-transparent px-3 text-[15px] placeholder:text-muted/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
          error ? 'border-danger' : 'border-line'
        }`}
        {...input}
      />
      {hint && <p id={hintId} className="mt-1.5 text-xs text-muted">{hint}</p>}
      {error && <p id={errorId} className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  )
}

// The same, for a <select>. options: [{ value, label }]; `placeholder` adds an empty first choice.
export function SelectField({ label, hint, error, className = '', id, ref, options, placeholder, ...select }) {
  const auto = useId()
  const fieldId = id ?? auto
  const hintId = hint ? `${fieldId}-hint` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  return (
    <div className={`mb-4 ${className}`}>
      <label htmlFor={fieldId} className="mb-1.5 block text-[13px]">{label}</label>
      <select
        id={fieldId}
        ref={ref}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
        className={`h-10 w-full rounded-md border bg-card px-3 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
          error ? 'border-danger' : 'border-line'
        }`}
        {...select}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {hint && <p id={hintId} className="mt-1.5 text-xs text-muted">{hint}</p>}
      {error && <p id={errorId} className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  )
}
