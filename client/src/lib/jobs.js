import { fullName, money } from './format.js'

// Rules and wording the job-loop pages share (customer and technician). Statuses: report §3.12.2.

export const PRIORITIES = [
  { value: 'low', label: 'Low: whenever suits' },
  { value: 'normal', label: 'Normal: this week' },
  { value: 'urgent', label: 'Urgent: as soon as possible' },
]

// "Dokki, Giza". The street shows only once the technician is on the job.
export const where = (r) => [r.location_district ?? r.location_city, r.location_governorate].filter(Boolean).join(', ')
// Each part once: "12 Mossadak St, Dokki, Giza", not "…, Giza, Giza" when the city is the governorate.
export const fullAddress = (r) => [...new Set([r.location_street, r.location_district, r.location_city, r.location_governorate].filter(Boolean))].join(', ')

// 90 -> "1 h 30 min"
export function duration(minutes) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ') || '0 min'
}

const dayTime = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const timeOnly = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
const dayOnly = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

export const when = (iso) => dayTime.format(new Date(iso))
export const day = (iso) => dayOnly.format(new Date(iso))
export const slotTime = (slot) => `${timeOnly.format(new Date(slot.start_time))}–${timeOnly.format(new Date(slot.end_time))}`
export const slotLabel = (slot) => `${day(slot.start_time)}, ${slotTime(slot)}`

export const bidPrice = (bid) => (bid.bid_type === 'hourly' ? `${money(bid.proposed_price)} (hourly estimate)` : money(bid.proposed_price))

// What the customer should do next on a request, or null when it's in someone else's hands.
export function customerNext(r) {
  if (r.status === 'open' && r.request_type === 'posted') return r.bid_count ? { key: 'choose', label: `Choose from ${r.bid_count} ${r.bid_count === 1 ? 'bid' : 'bids'}` } : null
  if (r.status === 'assigned' && !r.payment_status) return { key: 'pay', label: 'Pay into escrow' }
  if (r.status === 'completed' && !r.reviewed) return { key: 'review', label: `Review ${r.technician?.first_name ?? 'the technician'}` }
  return null
}

// What the technician should do next on a job.
export function technicianNext(r) {
  if (r.status === 'open' && r.request_type === 'direct') return { key: 'answer', label: 'Accept or decline' }
  if (r.status === 'assigned') return r.payment_status === 'held' ? { key: 'start', label: 'Start the job' } : null
  if (r.status === 'in_progress') return r.has_invoice ? { key: 'complete', label: 'Mark completed' } : { key: 'invoice', label: 'Submit invoice' }
  return null
}

// A request's waiting state in plain words, for lists. `viewer` is 'customer', 'technician' or 'staff'.
export function waitingFor(r, viewer) {
  if (r.status === 'open') {
    if (r.request_type === 'direct') return viewer === 'technician' ? 'Booked with you' : `Waiting for ${r.technician?.first_name} to accept`
    return r.bid_count ? `${r.bid_count} ${r.bid_count === 1 ? 'bid' : 'bids'} so far` : 'Waiting for bids'
  }
  if (r.status === 'assigned') {
    if (r.payment_status === 'held') return 'Paid, waiting to start'
    if (r.payment_status === 'pending') return 'Payment waiting for staff approval'
    return viewer === 'customer' ? 'Waiting for your payment' : 'Waiting for the customer to pay'
  }
  if (r.status === 'in_progress') return r.has_invoice ? 'Invoiced' : 'Work under way'
  if (r.status === 'completed') return r.payment_status === 'released' ? 'Payment released' : 'Done'
  return r.payment_status === 'refunded' ? 'Payment refunded' : 'Cancelled'
}

export const technicianLine = (r) => (r.technician ? `${fullName(r.technician)}${r.accepted_price ? `, ${money(r.accepted_price)}` : ''}` : 'No technician yet')

// The job loop as steps (components/domain/JobTrack.jsx): each with its time once it happened. Built from the
// request's status events plus its payment, invoice and review. A cancelled request ends at "Cancelled".
export function trackSteps(r) {
  const at = (status) => r.events.find((e) => e.status === status)
  const out = []
  const opened = at('open')
  out.push({
    key: 'open',
    title: r.request_type === 'direct' ? 'Booked directly' : 'Posted for bids',
    detail: r.request_type === 'direct' && r.slot ? slotLabel(r.slot) : r.budget ? `Budget ${money(r.budget)}` : 'No budget given',
    time: opened?.happened_at,
  })
  const assigned = at('assigned')
  out.push({
    key: 'assigned',
    title: r.request_type === 'direct' ? 'Booking accepted' : 'Bid accepted',
    detail: r.technician && assigned ? `${fullName(r.technician)} for ${money(r.accepted_price)}` : null,
    time: assigned?.happened_at,
  })
  if (r.payment?.status === 'pending') {
    out.push({
      key: 'paid',
      title: 'Payment pending approval',
      detail: `${money(r.payment.amount)} by ${r.payment.method}, waiting for staff approval`,
      time: null,
    })
  } else {
    out.push({
      key: 'paid',
      title: 'Paid into escrow',
      detail: r.payment ? `${money(r.payment.amount)} by ${r.payment.method}, held until the job is done` : 'TechSync holds the money until the job is done',
      time: r.payment?.created_at,
    })
  }
  out.push({ key: 'in_progress', title: 'Work started', time: at('in_progress')?.happened_at })
  out.push({ key: 'invoice', title: 'Invoice submitted', detail: r.invoice ? money(r.invoice.amount) : null, time: r.invoice?.submitted_at })
  out.push({
    key: 'completed',
    title: 'Completed',
    detail: r.payment?.status === 'released' ? 'Payment released to the technician' : null,
    time: at('completed')?.happened_at,
  })
  out.push({ key: 'review', title: 'Reviewed', detail: r.review ? `${r.review.rating} out of 5` : null, time: r.review?.review_date })

  const cancelled = at('cancelled')
  if (cancelled) {
    const done = out.filter((s) => s.time)
    return [...done, {
      key: 'cancelled', title: 'Cancelled', time: cancelled.happened_at, stop: true,
      detail: [cancelled.actor && `by ${fullName(cancelled.actor)}`, r.payment_status === 'refunded' && 'payment refunded'].filter(Boolean).join(', '),
    }]
  }
  return out
}

// How far along a request is: steps done out of all steps (the progress ring and bars).
export function trackProgress(r) {
  const list = trackSteps(r)
  return { done: list.filter((s) => s.time && !s.stop).length, total: list.length }
}

// The same, from a list row (RequestSummary has no events): posted, assigned, paid, started, invoiced,
// completed, reviewed. A cancelled request has no progress to show, so it returns null.
export function rowProgress(r) {
  if (r.status === 'cancelled') return null
  const done = [
    true,
    ['assigned', 'in_progress', 'completed'].includes(r.status),
    ['held', 'released'].includes(r.payment_status),
    ['in_progress', 'completed'].includes(r.status),
    r.has_invoice,
    r.status === 'completed',
    r.reviewed,
  ].filter(Boolean).length
  return { done, total: 7 }
}
