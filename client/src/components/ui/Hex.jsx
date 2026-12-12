// A person's initials (lib/format.js initialsOf) in the TechSync hex nut: the account chip, technician cards, bids.
// `tone="accent"` fills it in machinist blue, for the person a page is about or the bid that stands out.
export default function Hex({ initials, tone = 'ink', className = '' }) {
  const fill = tone === 'accent' ? 'bg-accent text-accent-ink' : 'bg-ink text-card'
  return (
    <span className={`hex grid shrink-0 place-items-center font-display font-bold ${fill} ${className}`} aria-hidden="true">
      {initials}
    </span>
  )
}
