import { fullName } from './format.js'

// Shared by the staff pages (DECISIONS D-063).

// A company account by its company name, everyone else by their name (a technician's row also carries the
// name of the company they work for, which is not their name).
export const displayName = (p) => {
  if (!p) return ''
  if (p.user_type && p.user_type !== 'company') return fullName(p)
  return p.company_name ?? fullName(p)
}

export const TYPE_LABEL = { customer: 'Customer', technician: 'Technician', company: 'Company', staff: 'Staff' }

// Disputes still waiting for a decision (report §3.12.2 disputes.status).
export const undecided = (d) => d.status === 'open' || d.status === 'investigating'
// Tickets nobody has finished (report §3.12.2 support_tickets.status).
export const unfinished = (t) => t.status === 'open' || t.status === 'in_progress'
// Service requests still in the job loop (report §3.12.2 service_requests.status).
export const inLoop = (r) => ['open', 'assigned', 'in_progress'].includes(r.status)
// A request whose dispute is still waiting for a decision.
export const disputed = (r) => Boolean(r.dispute) && undecided(r.dispute)
