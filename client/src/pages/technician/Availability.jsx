import { useState } from 'react'
import { Link } from 'react-router'
import { ChevronLeft, ChevronRight, Coffee, X } from 'lucide-react'
import Field, { SelectField } from '../../components/ui/Field.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import TileHeader from '../../components/ui/TileHeader.jsx'
import { button } from '../../components/ui/button.js'
import { api } from '../../lib/api.js'
import { fullName } from '../../lib/format.js'
import { slotTime } from '../../lib/jobs.js'
import { useApi } from '../../lib/useApi.js'
import FrameArt from '../../components/ui/FrameArt.jsx'
import { frame } from '../../components/ui/frame.js'

// Technician functionality 3 (report §2.3): the times customers can book, and time off. A week board of
// slots (free, booked, time off) and a form to add one. GET/POST/DELETE /technicians/me/slots
// (sp_set_availability). Booked is never stored: a slot is booked when a request holds it (D-007).

const TIMES = Array.from({ length: 33 }, (_, i) => {
  const h = 6 + Math.floor(i / 2)
  const m = i % 2 ? '30' : '00'
  return { value: `${String(h).padStart(2, '0')}:${m}`, label: `${String(h).padStart(2, '0')}:${m}` }
})

const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const sameDay = (iso, d) => startOfDay(iso).getTime() === d.getTime()
const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short' })
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
const clock = (iso) => time.format(new Date(iso))
const monthDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })

export default function Availability() {
  const { data, error, loading, reload, setData } = useApi('/technicians/me/slots')
  const [week, setWeek] = useState(0)
  const [notice, setNotice] = useState({ text: '', failed: false })
  const [busy, setBusy] = useState(null)

  const [today] = useState(() => startOfDay(new Date()))
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, week * 7 + i))

  if (error && !data) return <LoadError error={error} onRetry={reload} />
  if (loading && !data) return <Loading label="Loading your times…" />

  const slots = data.slots
  const free = slots.filter((s) => !s.is_blocked && !s.request).length
  const booked = slots.filter((s) => s.request).length

  const added = (slot) => {
    setData((d) => ({ slots: [...d.slots, slot].sort((a, b) => a.start_time.localeCompare(b.start_time)) }))
    setNotice({ text: slot.is_blocked ? 'Time off added. Customers can’t book it.' : 'Time added. Customers can book it now.', failed: false })
    const offset = Math.floor((startOfDay(slot.start_time) - today) / (7 * 86400_000))
    setWeek(Math.max(0, offset))
  }

  const remove = async (slot) => {
    setBusy(slot.slot_id)
    try {
      await api(`/technicians/me/slots/${slot.slot_id}`, { method: 'DELETE' })
      setData((d) => ({ slots: d.slots.filter((s) => s.slot_id !== slot.slot_id) }))
      setNotice({ text: `Removed ${weekday.format(new Date(slot.start_time))} ${slotTime(slot)}.`, failed: false })
    } catch (e) {
      setNotice({ text: e.message, failed: true })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start">
      <section aria-labelledby="week-title" className={frame.track}>
        <FrameArt kind="track" />
        <TileHeader id="week-title" title={`${monthDay.format(days[0])} to ${monthDay.format(days[6])}`} note={`${free} free and ${booked} booked from today on`}>
          <button type="button" onClick={() => setWeek((w) => w - 1)} disabled={week === 0} className={`${button.chip} disabled:opacity-40`} aria-label="Earlier week">
            <ChevronLeft aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setWeek(0)} className={button.chip}>This week</button>
          <button type="button" onClick={() => setWeek((w) => w + 1)} className={button.chip} aria-label="Later week">
            <ChevronRight aria-hidden="true" />
          </button>
        </TileHeader>
        <Notice {...notice} className="px-6 pb-2" />
        <ol className="grid grid-cols-1 gap-2 px-4 pb-5 sm:grid-cols-2 lg:grid-cols-7">
          {days.map((d) => {
            const list = slots.filter((s) => sameDay(s.start_time, d))
            const isToday = d.getTime() === today.getTime()
            return (
              <li key={d.toISOString()} className="flex min-h-40 flex-col gap-2 rounded-[16px] bg-panel-solid p-2.5">
                <h3 className="flex items-center gap-2 px-1 pt-0.5">
                  <span className="text-[11px] font-medium text-muted">{weekday.format(d)}</span>
                  <span className={`grid size-7 place-items-center rounded-full text-[13px] font-semibold tabular-nums ${isToday ? 'bg-accent text-accent-ink' : ''}`}>{d.getDate()}</span>
                  {isToday && <span className="sr-only">(today)</span>}
                </h3>
                {list.length === 0 && <p className="px-1 text-xs text-muted">Nothing set</p>}
                <ul className="flex flex-col gap-1.5">
                  {list.map((s) => <SlotChip key={s.slot_id} slot={s} busy={busy === s.slot_id} onRemove={() => remove(s)} />)}
                </ul>
              </li>
            )
          })}
        </ol>
      </section>

      <AddSlot today={today} onAdded={added} />
    </div>
  )
}

function SlotChip({ slot: s, busy, onRemove }) {
  const label = `${weekday.format(new Date(s.start_time))} ${slotTime(s)}`
  if (s.request) {
    return (
      <li>
        <Link to={`/technician/jobs/${s.request.service_request_id}`} className="block rounded-[12px] bg-accent px-2.5 py-2 text-accent-ink shadow-float hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          <span className="block text-[13px] font-semibold tabular-nums">{clock(s.start_time)}</span>
          <span className="block text-[11px] tabular-nums opacity-85">until {clock(s.end_time)}</span>
          <span className="mt-1 block truncate text-[11px] font-medium">{s.request.service}</span>
          <span className="block truncate text-[11px] opacity-85">{fullName(s.request.customer)}</span>
          <span className="sr-only">Booked: open job {s.request.service_request_id}</span>
        </Link>
      </li>
    )
  }
  return (
    <li className={`relative rounded-[12px] px-2.5 py-2 ${s.is_blocked ? 'bg-brass-soft text-brass' : 'bg-card ring-1 ring-accent/25'}`}>
      <span className="block min-w-0 pr-5">
        <span className="block text-[13px] font-semibold tabular-nums">{clock(s.start_time)}</span>
        <span className="block text-[11px] text-muted tabular-nums">until {clock(s.end_time)}</span>
        <span className="mt-1 flex items-center gap-1 text-[11px] font-medium">
          {s.is_blocked ? <><Coffee className="size-3" aria-hidden="true" />Time off</> : 'Free'}
        </span>
      </span>
      <button type="button" disabled={busy} onClick={onRemove} className="absolute top-1.5 right-1.5 grid size-6 cursor-pointer place-items-center rounded-full text-muted hover:bg-select hover:text-ink focus-visible:outline-2 focus-visible:outline-ink" aria-label={`Remove ${label}`}>
        <X className="size-3.5" aria-hidden="true" />
      </button>
    </li>
  )
}

function AddSlot({ today, onAdded }) {
  const [form, setForm] = useState({ date: isoDate(addDays(today, 1)), from: '10:00', to: '12:00', off: false })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    const errs = {}
    if (!form.date) errs.start_time = 'Choose a day.'
    else if (form.to <= form.from) errs.end_time = 'It has to end after it starts.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      const { slot } = await api('/technicians/me/slots', {
        method: 'POST',
        body: { start_time: new Date(`${form.date}T${form.from}`).toISOString(), end_time: new Date(`${form.date}T${form.to}`).toISOString(), is_blocked: form.off },
      })
      onAdded(slot)
    } catch (err) {
      setErrors(Object.keys(err.fields ?? {}).length ? err.fields : { root: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate aria-labelledby="add-title" className={`${frame.tower} p-6`}>
      <FrameArt kind="tower" />
      <h2 id="add-title" className="text-[15px] font-semibold">Add a time</h2>
      <p className="mt-1 mb-5 text-[13px] text-muted">Customers book free times from your profile. Time off blocks a stretch so nobody can.</p>
      <Field label="Day" type="date" min={isoDate(today)} value={form.date} onChange={set('date')} error={errors.start_time} />
      <div className="grid grid-cols-2 gap-x-3">
        <SelectField label="From" options={TIMES} value={form.from} onChange={set('from')} />
        <SelectField label="To" options={TIMES} value={form.to} onChange={set('to')} error={errors.end_time} />
      </div>
      <label className="mb-5 flex cursor-pointer items-center justify-between gap-3 rounded-[14px] bg-brass-soft px-4 py-3 text-sm">
        <span className="flex items-center gap-2"><Coffee className="size-4 text-brass" aria-hidden="true" />Time off</span>
        <input type="checkbox" checked={form.off} onChange={set('off')} className="size-4 accent-[var(--brass)]" />
      </label>
      {errors.root && <p role="alert" className="mb-4 text-sm text-danger">{errors.root}</p>}
      <button type="submit" disabled={busy} className={`${button.accent} w-full rounded-full`}>{busy ? 'Adding…' : form.off ? 'Add time off' : 'Add free time'}</button>
    </form>
  )
}
