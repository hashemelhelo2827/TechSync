import { useId } from 'react'
import { Award } from 'lucide-react'
import { ICONS } from './badgeIcons.js'

// One badge as a hex medallion, the TechSync nut stood on its point (Reference/Badges Concepts.jpeg; DECISIONS
// D-068). The metal is the badge's rung (badges.tier_label): bronze, silver, gold, or royal violet with a gold
// crown. An unearned badge is drawn without colour (`.medal.is-locked`, styles/index.css). The icon comes from
// the file name in badges.icon_url; the client draws it, so no image file is needed.

const slugOf = (url) => url.split('/').pop().replace(/\.svg$/, '')

// A pointy-top hexagon centred on (cx, cy) with circumradius r.
const hex = (cx, cy, r) => Array.from({ length: 6 }, (_, i) => {
  const a = (Math.PI / 3) * i - Math.PI / 2
  return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`
}).join(' ')

// `icon` overrides the badge's own icon (the leaderboard's rank medals).
export default function BadgeMedal({ badge, earned, icon, className = '' }) {
  const id = useId()
  const Icon = icon ?? ICONS[slugOf(badge.icon_url ?? '')] ?? Award
  const royal = badge.tier_label === 'Royal'
  return (
    <svg viewBox="0 0 120 136" data-tier={badge.tier_label} className={`medal ${earned ? '' : 'is-locked'} ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-metal`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--metal-hi)" />
          <stop offset="1" stopColor="var(--metal-lo)" />
        </linearGradient>
        <linearGradient id={`${id}-face`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="var(--metal-lo)" />
          <stop offset="1" stopColor="var(--metal-hi)" />
        </linearGradient>
      </defs>
      {royal && (
        // the crown over the royal rung
        <path d="M38 30 L44 10 L54 22 L60 6 L66 22 L76 10 L82 30 Z" fill="var(--crown)" stroke="var(--metal-edge)" strokeWidth="2.5" strokeLinejoin="round" />
      )}
      <polygon points={hex(60, 76, 54)} fill={`url(#${id}-metal)`} stroke="var(--metal-edge)" strokeWidth="3" strokeLinejoin="round" />
      <polygon points={hex(60, 76, 41)} fill={`url(#${id}-face)`} stroke="var(--metal-edge)" strokeWidth="1.5" strokeLinejoin="round" opacity="0.95" />
      <Icon x="38" y="54" width="44" height="44" color="var(--metal-ink)" strokeWidth={1.75} />
    </svg>
  )
}
