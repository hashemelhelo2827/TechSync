// A soft coloured label (a category, a skill, "Urgent"), after the reference's pastel pills. The word carries
// the meaning; the tint only groups. For a status column value use StatusBadge instead.
const TONES = {
  accent: 'bg-accent-soft text-accent-text',
  brass: 'bg-brass-soft text-brass',
  good: 'bg-good/12 text-[#087a1a] dark:text-[#5fd47a]',
  critical: 'bg-critical/12 text-[#b42318] dark:text-[#ff8a80]',
  neutral: 'bg-select text-ink',
}

export default function Tag({ tone = 'neutral', className = '', children }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap ${TONES[tone]} ${className}`}>{children}</span>
}
