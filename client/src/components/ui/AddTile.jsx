import { Link } from 'react-router'
import { Plus } from 'lucide-react'

// A dashed "add" tile with the plus in an accent square, after the reference's empty board slot.
// A link when `to` is given, a button otherwise.
export default function AddTile({ to, onClick, title, note, className = '' }) {
  const body = (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-accent text-accent-ink shadow-float transition-transform group-hover:scale-105">
        <Plus className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 text-left">
        <span className="block text-sm font-semibold">{title}</span>
        {note && <span className="block text-[13px] text-muted">{note}</span>}
      </span>
    </>
  )
  const cls = `group flex items-center gap-3.5 rounded-[20px] border-2 border-dashed border-accent/35 bg-accent-soft/40 px-5 py-4 hover:border-accent/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`
  return to ? <Link to={to} className={cls}>{body}</Link> : <button type="button" onClick={onClick} className={`${cls} cursor-pointer`}>{body}</button>
}
