import { AREA_PATHS } from './roles.js'

// What each notification kind says, and where it leads (D-106; kinds: report §3.12.2 notifications.kind,
// payloads: docs/api/CONTRACT.md "Notifications"). `area` is the signed-in area (lib/roles.js areaOf).
export function describe(n, area) {
  const home = AREA_PATHS[area]
  const p = n.payload ?? {}
  const request = p.service_request_id
  const job = area === 'technician' ? `${home}/jobs/${request}` : `${home}/requests/${request}`
  switch (n.kind) {
    case 'bid_received':
      return { text: `A technician bid on your request #${request}.`, to: job }
    case 'bid_accepted':
      return { text: `Your bid on request #${request} was accepted.`, to: job }
    case 'booking_received':
      return {
        text: area === 'company'
          ? `New service booking #${request} was assigned to your team.`
          : `New booking #${request} is waiting for your confirmation.`,
        to: area === 'company' ? '/company/requests' : job,
      }
    case 'booking_accepted':
      return { text: `Your booking #${request} was accepted.`, to: job }
    case 'booking_declined':
      return { text: `Your booking #${request} was turned down. You can book another technician.`, to: job }
    case 'booking_reassigned':
      return {
        text: area === 'company'
          ? `Service request #${request} was automatically reassigned to another technician in your team.`
          : `Service request #${request} was automatically assigned to you by your company.`,
        to: area === 'company' ? '/company/requests' : job,
      }
    case 'job_completed':
      return { text: `Request #${request} is complete. You can review the technician.`, to: job }
    case 'payment_submitted':
      return { text: `New transfer payment #${p.payment_id} is waiting for approval.`, to: '/staff/payments' }
    case 'payment_approved':
      return {
        text: `Your payment #${p.payment_id} was verified and held in escrow.`,
        to: p.service_request_id ? job : `${home}/orders`,
      }
    case 'payment_rejected':
      return {
        text: p.service_request_id
          ? `Your payment #${p.payment_id} was rejected. Check the reference number and try again.`
          : `Your payment #${p.payment_id} was rejected and order #${p.order_id} was cancelled. Place a new order with a valid reference number.`,
        to: p.service_request_id ? job : `${home}/orders`,
      }
    case 'payment_released':
      return { text: `The payment for job #${request} was released to you.`, to: job }
    case 'order_placed':
      return { text: `New order #${p.order_id} to fulfil.`, to: `${home}/orders` }
    case 'order_shipped':
      return { text: `Order #${p.order_id} has been shipped.`, to: `${home}/orders` }
    case 'order_delivered':
      return { text: `Order #${p.order_id} has been delivered.`, to: `${home}/orders` }
    case 'order_cancelled':
      return { text: `Order #${p.order_id} was cancelled.`, to: `${home}/orders` }
    case 'company_request_accepted':
      return { text: `${p.company_name ?? 'The company'} accepted your request to join.`, to: '/technician/profile' }
    case 'company_request_declined':
      return { text: `${p.company_name ?? 'The company'} declined your request to join.`, to: '/technician/profile' }
    case 'removed_from_company':
      return { text: `You were removed from ${p.company_name ?? 'your company'} and are now working as a freelancer.`, to: '/technician/profile' }
    case 'dispute_opened':
      return { text: `New dispute #${p.dispute_id} opened.`, to: '/staff/disputes' }
    case 'dispute_updated':
      return { text: `Your dispute #${p.dispute_id} was updated to ${p.status ?? 'a new status'}.`, to: `${home}/payments` }
    case 'ticket_updated':
    case 'ticket_escalated':
      return { text: `Your support ticket #${p.ticket_id} was updated.`, to: `${home}/tickets` }
    case 'ticket_submitted':
      return {
        text: `New support ticket #${p.ticket_id}: ${p.subject ?? 'Needs review'}.`,
        to: `/staff/tickets?ticket=${p.ticket_id}`,
      }
    case 'technician_left_company':
      return {
        text: `${p.technician_name ?? 'A technician'} left your company and is now a freelancer.`,
        to: '/company/technicians',
      }
    case 'technician_join_requested':
      return {
        text: `${p.technician_name ?? 'A technician'} requested to join your company.`,
        to: '/company/technicians',
      }
    case 'badge_earned':
      return { text: `You earned the ${p.name} badge.`, to: `${home}/points` }
    case 'challenge_completed':
      return { text: `You finished the challenge "${p.title}".`, to: `${home}/points/challenges` }
    case 'tier_changed':
      return { text: `You reached the ${p.tier_name} tier.`, to: `${home}/points` }
    default:
      return { text: 'Something changed on your account.', to: home }
  }
}
