import { Star } from 'lucide-react'

// An average rating (technicians.rating_cache) as "★ 4.5", or a plain note when nobody has rated yet.
export default function Rating({ value, empty = 'No reviews yet' }) {
  if (value == null) return <span className="text-muted">{empty}</span>
  return (
    <span className="inline-flex items-center gap-1">
      <Star className="size-3.5 fill-current" aria-hidden="true" />
      {Number(value).toFixed(1)}<span className="sr-only"> out of 5</span>
    </span>
  )
}
