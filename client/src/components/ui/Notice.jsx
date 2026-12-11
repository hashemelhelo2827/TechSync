// The result of the last action ("Bid sent.", or why it failed), read out by screen readers.
// Rendered even when empty, so the live region exists before the message arrives.
export default function Notice({ text, failed = false, className = '' }) {
  return <p role="status" className={`text-sm empty:hidden ${failed ? 'text-danger' : 'text-muted'} ${className}`}>{text}</p>
}
