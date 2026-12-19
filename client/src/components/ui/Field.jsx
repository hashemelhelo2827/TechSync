import { useId, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

// Label + input + optional hint + validation message, wired for screen readers.
// Pass react-hook-form's register(...) result straight through: <Field label="Email" {...register('email')} />
// Password fields automatically include a click-to-toggle eye button to reveal/hide the text (D-120).
export default function Field({ label, hint, error, className = '', id, ref, type, ...input }) {
  const auto = useId()
  const fieldId = id ?? auto
  const hintId = hint ? `${fieldId}-hint` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  const isPassword = type === 'password'
  const [revealed, setRevealed] = useState(false)
  const resolvedType = isPassword ? (revealed ? 'text' : 'password') : type

  return (
    <div className={`mb-4 ${className}`}>
      <label htmlFor={fieldId} className="mb-1.5 block text-[13px]">{label}</label>
      <div className="relative">
        <input
          id={fieldId}
          ref={ref}
          type={resolvedType}
          aria-invalid={error ? true : undefined}
          aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
          className={`h-10 w-full rounded-md border bg-card px-3 text-[15px] placeholder:text-muted/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
            isPassword ? 'pr-10' : ''
          } ${error ? 'border-danger' : 'border-line'}`}
          {...input}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            aria-label={revealed ? 'Hide password' : 'Show password'}
            aria-pressed={revealed}
            className="absolute inset-y-0 right-0 grid w-10 cursor-pointer place-items-center rounded-r-md text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink"
          >
            {revealed ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
          </button>
        )}
      </div>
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
