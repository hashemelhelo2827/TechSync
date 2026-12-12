import { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'

// A modal dialog on the native <dialog>: the browser traps focus, Escape closes it, and focus returns
// to whatever opened it.
export default function Modal({ open, title, description, onClose, children, wide = false }) {
  const ref = useRef(null)
  const titleId = useId()
  const descId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onClose={onClose}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      className={`m-auto w-[calc(100%-2rem)] rounded-[24px] border-0 bg-card p-0 text-ink shadow-window backdrop:bg-ink/40 dark:ring-1 dark:ring-line ${wide ? 'max-w-2xl' : 'max-w-lg'}`}
    >
      {open && (
        <div className="p-7">
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
              {description && <p id={descId} className="mt-1 text-sm text-muted">{description}</p>}
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="-mt-1 -mr-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded-md text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-ink">
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  )
}
