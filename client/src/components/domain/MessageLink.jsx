import { MessageSquare } from 'lucide-react'
import { Link } from 'react-router'
import { button } from '../ui/button.js'
import { useAuth } from '../../lib/auth/context.js'
import { homeFor } from '../../lib/roles.js'
import { displayName } from '../../lib/staff.js'

// "Message" on a page that shows another person (DECISIONS D-072): opens Messages in the caller's area, at the open
// conversation with them if there is one, else a new one. The person rides in the link's state so the page can name
// them before the first message. `person` needs `user_id` and a name (first/last, or `company_name`).
export default function MessageLink({ person, className = button.small }) {
  const { user } = useAuth()
  if (!person || person.user_id === user?.user_id) return null
  return (
    <Link to={`${homeFor(user)}/messages?to=${person.user_id}`} state={{ person }} className={className} aria-label={`Message ${displayName(person)}`}>
      <MessageSquare aria-hidden="true" />Message
    </Link>
  )
}
