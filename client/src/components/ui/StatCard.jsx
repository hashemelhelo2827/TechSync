// One figure with its label (dataviz stat tile): label, value, and an optional note under it.
// `attention` marks a figure that needs action (low stock, waiting requests) with a word, not just colour.
export default function StatCard({ label, value, note, attention }) {
  return (
    <div className="rounded-[20px] bg-card shadow-tile dark:shadow-none dark:ring-1 dark:ring-line p-5">
      <p className="text-[13px] text-muted">{label}</p>
      <p className="mt-2 text-[28px] leading-none font-semibold tracking-tight">{value}</p>
      {(note || attention) && (
        <p className="mt-2.5 flex items-center gap-1.5 text-xs text-muted">
          {attention && <span className="size-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />}
          {attention ?? note}
        </p>
      )}
    </div>
  )
}
