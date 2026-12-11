import { trackSteps, when } from '../../lib/jobs.js'

// Customer functionality 6 / Technician functionality 6: where a request is in the job loop, step by
// step. Built from the request's status events (request_events) plus its payment and invoice, so a step
// shows when it happened and who took it. Hex markers echo the TechSync nut: filled = done,
// ringed = the step that's next, outlined = later.

export default function JobTrack({ request, className = '' }) {
  const list = trackSteps(request)
  const next = list.findIndex((s) => !s.time)
  return (
    <ol className={`flex flex-col ${className}`} aria-label="Progress">
      {list.map((s, i) => {
        const done = Boolean(s.time)
        const current = i === next
        return (
          <li key={s.key} className="relative flex gap-3.5 pb-5 last:pb-0">
            {i < list.length - 1 && (
              <span className={`absolute top-6 bottom-0 left-[11px] w-0.5 ${done && list[i + 1].time ? 'bg-accent' : 'bg-line'}`} aria-hidden="true" />
            )}
            <span
              className={`hex relative mt-0.5 grid size-6 shrink-0 place-items-center ${s.stop ? 'bg-critical' : done || current ? 'bg-accent' : 'bg-line'}`}
              aria-hidden="true"
            >
              {!done && <span className="hex size-[18px] bg-card" />}
              {!done && current && <span className="hex absolute size-2.5 bg-accent" />}
            </span>
            <div className="min-w-0">
              <p className={`text-sm ${done || current ? 'font-semibold' : 'text-muted'}`}>
                {s.title}
                <span className="sr-only">{done ? ', done' : current ? ', next' : ', not yet'}</span>
              </p>
              {s.time && <p className="text-[13px] text-muted">{when(s.time)}</p>}
              {s.detail && (done || current) && <p className="text-[13px] text-muted">{s.detail}</p>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
