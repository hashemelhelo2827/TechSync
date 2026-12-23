import { useEffect, useId, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Lock } from 'lucide-react'
import BadgeMedal from '../../components/domain/BadgeMedal.jsx'
import { BADGE_ICONS } from '../../components/domain/badgeIcons.js'
import AddTile from '../../components/ui/AddTile.jsx'
import Field, { SelectField } from '../../components/ui/Field.jsx'
import FrameArt from '../../components/ui/FrameArt.jsx'
import Notice from '../../components/ui/Notice.jsx'
import { LoadError, Loading } from '../../components/ui/PageState.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import StatusBadge from '../../components/ui/StatusBadge.jsx'
import Table from '../../components/ui/Table.jsx'
import { button } from '../../components/ui/button.js'
import { frame } from '../../components/ui/frame.js'
import { api } from '../../lib/api.js'
import { date, dateShort, money, number, statusLabel } from '../../lib/format.js'
import { ACCOUNT_LABEL, audience, challengeGoal, metricLabel } from '../../lib/points.js'
import { badgeSchema, challengeSchema, rewardSchema } from '../../lib/validation/staff.js'
import { useApi } from '../../lib/useApi.js'

// The points rule builder (PLAN.md §5 item 8; DECISIONS D-070, D-075): staff add, change or retire the rewards
// points buy, the badges that give points and the challenges that give more, each with a preview before it is saved.
// CRUD /staff/rewards, /staff/badges and /staff/challenges (docs/api/CONTRACT.md "Staff: points rules"). The list
// sits on the track; the editor is a toolbox (a form, frame.js). ?tab= picks the list, ?item= the row open in the
// editor ('new' for a new one).

const TABS = [
  ['rewards', 'Rewards'],
  ['badges', 'Badges'],
  ['challenges', 'Challenges'],
  ['tiers', 'Tiers'],
  ['point-rules', 'Point rules'],
]
const WHERE = { services: 'Services (customers)', orders: 'Parts orders (customers & technicians)', payouts: 'Payouts (companies)' }
// how a reward of each kind reads to the account that holds it
const WORTH = { services: (m) => `${m} off a service`, orders: (m) => `${m} off a parts order`, payouts: (m) => `a ${m} payout bonus` }
const ROLES = ['customer', 'technician', 'company']
const RUNGS = ['Bronze', 'Silver', 'Gold', 'Royal']

const today = (plus = 0) => new Date(Date.now() + plus * 86_400_000).toISOString().slice(0, 10)

// Server field messages in place, anything else above the button (as Admins.jsx).
function serverErrors(error, setError, knownFields) {
  const fields = Object.entries(error.fields ?? {})
  if (!fields.length) return setError('root', { message: error.message })
  let matched = false
  fields.forEach(([name, message], i) => {
    if (knownFields && !knownFields.includes(name)) return
    setError(name, { message }, { shouldFocus: !matched && i === 0 })
    matched = true
  })
  if (!matched) setError('root', { message: error.message })
}

export default function RuleBuilder() {
  const [params, setParams] = useSearchParams()
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'rewards'
  const item = params.get('item')
  const [notice, setNotice] = useState('')
  const open = (id) => setParams((p) => {
    const next = new URLSearchParams(p)
    if (id === null) next.delete('item')
    else next.set('item', String(id))
    return next
  }, { replace: true })
  const pick = (k) => { setNotice(''); setParams(k === 'rewards' ? {} : { tab: k }, { replace: true }) }

  const props = { item, open, setNotice }
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[44rem] text-sm text-muted">Badges give points and challenges give more; points buy rewards, discounts used at checkout. A change applies from now on: points already given and rewards already bought stay as they are.</p>
        <Segmented label="Show" value={tab} onChange={pick} options={TABS.map(([value, label]) => ({ value, label }))} />
      </div>
      <Notice text={notice} />
      {tab === 'rewards' && <Rewards {...props} />}
      {tab === 'badges' && <Badges {...props} />}
      {tab === 'challenges' && <Challenges {...props} />}
      {tab === 'tiers' && <Tiers {...props} />}
      {tab === 'point-rules' && <PointRules {...props} />}
    </div>
  )
}

// The list on the left and the editor on the right (below on narrow screens).
function Split({ list, editor }) {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_26rem] xl:items-start">
      <div className="flex min-w-0 flex-col gap-4">{list}</div>
      <div className="xl:sticky xl:top-6">{editor}</div>
    </div>
  )
}

function Editor({ title, about, onSubmit, children, preview, errors, submitting, submitLabel, onClose, footer }) {
  const titleId = useId()
  const heading = useRef(null)
  // Opening a row moves focus to the editor, which also brings it into view where it sits below the list.
  useEffect(() => { heading.current?.focus() }, [])
  return (
    <form noValidate onSubmit={onSubmit} aria-labelledby={titleId} className={`${frame.toolbox} px-6 pt-6 pb-7`}>
      <FrameArt kind="toolbox" />
      <h2 id={titleId} ref={heading} tabIndex={-1} className="scroll-mt-4 text-lg font-semibold focus:outline-none">{title}</h2>
      {about && <p className="mt-1 text-sm text-muted">{about}</p>}
      {preview && <div className="my-5">{preview}</div>}
      <div className={preview ? '' : 'mt-5'}>{children}</div>
      {errors.root && <p role="alert" className="mb-3 text-sm text-danger">{errors.root.message}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={submitting} className={`${button.accent} flex-1`}>{submitting ? 'Saving…' : submitLabel}</button>
        <button type="button" onClick={onClose} className={button.secondary}>Close</button>
      </div>
      {footer}
    </form>
  )
}

// A field that can't change any more, shown as text with the reason.
function Fixed({ label, value, reason }) {
  return (
    <div className="mb-4">
      <p className="mb-1.5 text-[13px]">{label}</p>
      <p className="flex items-center gap-2 text-[15px] font-medium"><Lock className="size-3.5 shrink-0 text-muted" aria-hidden="true" />{value}</p>
      <p className="mt-1 text-xs text-muted">{reason}</p>
    </div>
  )
}

function Placeholder({ text }) {
  return (
    <div className="rounded-[20px] border-2 border-dashed border-line px-6 py-10 text-center text-sm text-muted">{text}</div>
  )
}

// Two-step delete under an editor: the first press asks, the second deletes.
function DeleteButton({ what, blocked, onDelete }) {
  const [asking, setAsking] = useState(false)
  const [state, setState] = useState({ busy: false, error: '' })
  if (blocked) return <p className="mt-4 text-xs text-muted">{blocked}</p>
  const go = async () => {
    setState({ busy: true, error: '' })
    try { await onDelete() } catch (error) { setState({ busy: false, error: error.message }) }
  }
  return (
    <div className="mt-4 border-t border-line pt-4">
      {asking ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-sm">Delete {what}? This can’t be undone.</p>
          <button type="button" onClick={go} disabled={state.busy} className={`${button.small} border-danger text-danger`}>{state.busy ? 'Deleting…' : 'Delete'}</button>
          <button type="button" onClick={() => setAsking(false)} className={button.small}>Keep</button>
        </div>
      ) : (
        <button type="button" onClick={() => setAsking(true)} className="inline-flex h-8 cursor-pointer items-center rounded-full px-2.5 text-[13px] font-medium text-danger hover:bg-select focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink">Delete {what}</button>
      )}
      {state.error && <p role="alert" className="mt-2 text-sm text-danger">{state.error}</p>}
    </div>
  )
}

// ---- Rewards ----

function Rewards({ item, open, setNotice }) {
  const res = useApi('/staff/rewards')
  if (res.error && !res.data) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data) return <Loading label="Loading rewards…" />
  const rewards = res.data.rewards
  const current = item === 'new' ? null : rewards.find((r) => String(r.reward_id) === item)

  const saved = (reward, isNew) => {
    res.setData((d) => ({ rewards: isNew ? [...d.rewards, reward] : d.rewards.map((r) => (r.reward_id === reward.reward_id ? reward : r)) }))
    setNotice(isNew ? `${reward.name} added. Accounts can get it now.` : `${reward.name} saved.`)
    if (isNew) open(reward.reward_id)
  }
  const removed = (reward) => {
    res.setData((d) => ({ rewards: d.rewards.filter((r) => r.reward_id !== reward.reward_id) }))
    setNotice(`${reward.name} deleted.`)
    open(null)
  }

  const columns = [
    {
      key: 'name', header: 'Reward', sort: (r) => r.name,
      cell: (r) => (
        <button type="button" onClick={() => open(r.reward_id)} aria-current={current?.reward_id === r.reward_id || undefined} className="text-left font-medium underline-offset-2 hover:underline aria-[current]:underline">
          {r.name}
        </button>
      ),
    },
    { key: 'where', header: 'Used on', sort: (r) => r.applies_to, cell: (r) => WHERE[r.applies_to] },
    { key: 'cost', header: 'Points', align: 'right', sort: (r) => r.point_cost, cell: (r) => <span className="font-semibold tabular-nums">{number(r.point_cost)}</span> },
    { key: 'off', header: 'Worth', align: 'right', sort: (r) => Number(r.discount_egp), cell: (r) => <span className="tabular-nums">{money(r.discount_egp)}</span> },
    { key: 'stock', header: 'Left', align: 'right', sort: (r) => r.stock, cell: (r) => <span className="tabular-nums">{number(r.stock)}</span> },
    { key: 'bought', header: 'Bought', align: 'right', sort: (r) => r.redeemed, cell: (r) => <span className="tabular-nums">{number(r.redeemed)}</span> },
  ]

  return (
    <Split
      list={(
        <>
          <AddTile onClick={() => open('new')} title="New reward" note="A discount on services or parts orders, bought with points." className="self-start" />
          <Table caption="Rewards" columns={columns} rows={rewards} rowKey={(r) => r.reward_id} initialSort={{ key: 'cost', dir: 'asc' }} />
        </>
      )}
      editor={item === 'new' || current
        ? <RewardEditor key={item} reward={current} onSaved={saved} onDeleted={removed} onClose={() => open(null)} />
        : <Placeholder text="Pick a reward to change it, or add a new one." />}
    />
  )
}

function RewardEditor({ reward, onSaved, onDeleted, onClose }) {
  const isNew = !reward
  const bought = Boolean(reward?.redeemed)
  const toForm = (r) => ({ name: r.name, point_cost: String(r.point_cost), discount_egp: String(r.discount_egp), applies_to: r.applies_to, stock: String(r.stock) })
  const defaults = reward ? toForm(reward) : { name: '', point_cost: '', discount_egp: '', applies_to: 'services', stock: '100' }
  const { register, handleSubmit, setError, control, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(rewardSchema), defaultValues: defaults })
  const err = (n) => errors[n]?.message
  const v = useWatch({ control })

  const onSubmit = async (values) => {
    try {
      const { reward: next } = await api(isNew ? '/staff/rewards' : `/staff/rewards/${reward.reward_id}`, { method: isNew ? 'POST' : 'PATCH', body: values })
      if (!isNew) reset(toForm(next))
      onSaved(next, isNew)
    } catch (error) { serverErrors(error, setError) }
  }
  const lockReason = `${number(reward?.redeemed ?? 0)} ${reward?.redeemed === 1 ? 'account has' : 'accounts have'} bought this reward, so its value and where it applies stay the same.`
  const cost = Number(v.point_cost)
  const off = Number(v.discount_egp)

  return (
    <Editor
      title={isNew ? 'New reward' : reward.name}
      about={isNew ? 'Accounts that can use it see it on their points page at once.' : `${number(reward.waiting)} bought and not used yet.`}
      onSubmit={handleSubmit(onSubmit)} errors={errors} submitting={isSubmitting} submitLabel={isNew ? 'Add reward' : 'Save reward'} onClose={onClose}
      preview={(
        <div className="rounded-[14px] bg-select px-4 py-3.5" aria-live="polite">
          <p className="text-[13px] text-muted">How accounts see it</p>
          <p className="mt-1 text-[15px] font-semibold">{v.name || 'Unnamed reward'}</p>
          <p className="text-[13px] text-muted">
            {cost > 0 ? `${number(cost)} points` : 'Set a cost'}{off > 0 ? ` for ${WORTH[v.applies_to](money(off))}` : ''}
            {cost > 0 && off > 0 ? `, ${money(off / cost)} a point` : ''}
          </p>
        </div>
      )}
      footer={!isNew && (
        <DeleteButton what={reward.name} blocked={bought ? 'People have bought this reward, so it can’t be deleted. Set what’s left to 0 to stop selling it.' : null}
          onDelete={async () => { await api(`/staff/rewards/${reward.reward_id}`, { method: 'DELETE' }); onDeleted(reward) }} />
      )}
    >
      <Field label="Name" error={err('name')} {...register('name')} />
      {bought ? <Fixed label="Used on" value={WHERE[reward.applies_to]} reason={lockReason} /> : (
        <SelectField label="Used on" options={Object.entries(WHERE).map(([value, label]) => ({ value, label }))} error={err('applies_to')} {...register('applies_to')} />
      )}
      <div className="grid grid-cols-2 gap-x-3">
        <Field label="Points it costs" type="number" inputMode="numeric" min="1" error={err('point_cost')} {...register('point_cost')} />
        {bought ? <Fixed label="Worth" value={money(reward.discount_egp)} reason="Fixed once bought." /> : (
          <Field label="Worth (EGP)" hint="Taken off a service or parts order, or added to a company's payout." type="number" inputMode="decimal" min="0" step="0.01" error={err('discount_egp')} {...register('discount_egp')} />
        )}
      </div>
      <Field label="How many are left" type="number" inputMode="numeric" min="0" hint="0 stops selling it; people keep the ones they bought." error={err('stock')} {...register('stock')} />
    </Editor>
  )
}

// ---- Badges ----

function Badges({ item, open, setNotice }) {
  const res = useApi('/staff/badges')
  if (res.error && !res.data) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data) return <Loading label="Loading badges…" />
  const { badges, metrics } = res.data
  const current = item === 'new' ? null : badges.find((b) => String(b.badge_id) === item)

  const saved = (badge, isNew) => {
    res.setData((d) => ({ ...d, badges: isNew ? [...d.badges, badge] : d.badges.map((b) => (b.badge_id === badge.badge_id ? badge : b)) }))
    setNotice(isNew ? `${badge.name} added. Accounts that already qualify get it the next time they open their points.` : `${badge.name} saved.`)
    if (isNew) open(badge.badge_id)
  }
  const removed = (badge) => {
    res.setData((d) => ({ ...d, badges: d.badges.filter((b) => b.badge_id !== badge.badge_id) }))
    setNotice(`${badge.name} deleted.`)
    open(null)
  }

  const shelf = (
    <>
      <AddTile onClick={() => open('new')} title="New badge" note="Pick what earns it, its rung and its points." className="self-start" />
      {ROLES.map((role) => (
        <BadgeShelf key={role} title={ACCOUNT_LABEL[role]} badges={badges.filter((b) => b.category === role)} selected={current?.badge_id} onOpen={open} />
      ))}
    </>
  )
  const editor = item === 'new' || current
    ? <BadgeEditor key={item} badge={current} badges={badges} metrics={metrics} onSaved={saved} onDeleted={removed} onClose={() => open(null)} />
    : <Placeholder text="Pick a badge to change it, or add a new one." />
  return <Split list={shelf} editor={editor} />
}

const RUNG_ORDER = Object.fromEntries(RUNGS.map((r, i) => [r, i]))

function BadgeShelf({ title, badges, selected, onOpen }) {
  const titleId = useId()
  const sorted = [...badges].sort((a, b) => RUNG_ORDER[a.tier_label] - RUNG_ORDER[b.tier_label] || a.points_value - b.points_value)
  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId} className="mb-2.5 text-[15px] font-semibold">{title} <span className="font-normal text-muted">{badges.length}</span></h2>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2.5">
        {sorted.map((b) => (
          <li key={b.badge_id}>
            <button
              type="button"
              onClick={() => onOpen(b.badge_id)}
              aria-current={selected === b.badge_id || undefined}
              className="flex h-full w-full cursor-pointer flex-col items-center gap-1.5 rounded-[16px] bg-card px-3 pt-3.5 pb-3 text-center shadow-tile hover:bg-select focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-[current]:ring-2 aria-[current]:ring-outline dark:shadow-none dark:ring-1 dark:ring-line"
            >
              <BadgeMedal badge={b} earned className="w-14" />
              <span className="text-[13px] leading-tight font-semibold">{b.name}</span>
              <span className="text-xs text-muted">{b.tier_label}, {number(b.points_value)} pts</span>
              <span className="text-xs text-muted">{b.holders ? `${number(b.holders)} ${b.holders === 1 ? 'holder' : 'holders'}` : 'Nobody yet'}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function BadgeEditor({ badge, badges, metrics, onSaved, onDeleted, onClose }) {
  const isNew = !badge
  const held = Boolean(badge?.holders)
  const taken = new Set(badges.filter((b) => b.badge_id !== badge?.badge_id).map((b) => b.icon_url))
  const freeIcons = BADGE_ICONS.filter((u) => !taken.has(u))
  const defaults = badge
    ? { name: badge.name, category: badge.category, tier_label: badge.tier_label, metric: badge.metric, threshold: String(badge.threshold), points_value: String(badge.points_value), criteria: badge.criteria ?? '', icon_url: badge.icon_url }
    : { name: '', category: 'customer', tier_label: 'Bronze', metric: '', threshold: '', points_value: '', criteria: '', icon_url: freeIcons[0] ?? '' }
  const { register, handleSubmit, setError, setValue, control, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(badgeSchema), defaultValues: defaults })
  const err = (n) => errors[n]?.message
  const v = useWatch({ control })
  const baseChoices = metrics.filter((m) => m.for.includes(v.category))
  const choices = badge && badge.category === v.category && !baseChoices.some((m) => m.metric === badge.metric)
    ? [...baseChoices, { metric: badge.metric, for: [badge.category] }]
    : baseChoices

  const onSubmit = async (values) => {
    try {
      const { badge: next } = await api(isNew ? '/staff/badges' : `/staff/badges/${badge.badge_id}`, { method: isNew ? 'POST' : 'PATCH', body: values })
      if (!isNew) reset({ ...values, threshold: String(next.threshold), points_value: String(next.points_value) })
      onSaved(next, isNew)
    } catch (error) { serverErrors(error, setError, held ? ['name', 'criteria', 'tier_label', 'points_value', 'icon_url'] : undefined) }
  }
  const lockReason = `${number(badge?.holders ?? 0)} ${badge?.holders === 1 ? 'account holds' : 'accounts hold'} this badge, so what earns it stays the same.`

  return (
    <Editor
      title={isNew ? 'New badge' : badge.name}
      about={isNew ? 'Accounts that already qualify get it the next time they open their points.' : 'Holders keep the points they got. New points apply to later awards.'}
      onSubmit={handleSubmit(onSubmit)} errors={errors} submitting={isSubmitting} submitLabel={isNew ? 'Add badge' : 'Save badge'} onClose={onClose}
      preview={(
        <div className="flex items-center gap-4 rounded-[14px] bg-select px-4 py-3.5" aria-live="polite">
          <BadgeMedal badge={{ tier_label: RUNGS.includes(v.tier_label) ? v.tier_label : 'Bronze', icon_url: v.icon_url }} earned className="w-[4.5rem] shrink-0" />
          <div className="min-w-0">
            <p className="text-[13px] text-muted">How {ACCOUNT_LABEL[v.category]?.toLowerCase() ?? 'accounts'} will see it</p>
            <p className="font-semibold">{v.name || 'Badge name'}</p>
            <p className="text-[13px] leading-snug text-muted">{v.criteria || 'What earns it.'}</p>
            <p className="mt-1 text-[13px] font-medium">Worth {number(Number(v.points_value) || 0)} points</p>
          </div>
        </div>
      )}
      footer={!isNew && (
        <DeleteButton
          what={badge.name}
          blocked={held && `${number(badge.holders)} ${badge.holders === 1 ? 'account holds' : 'accounts hold'} this badge, so it can’t be deleted.`}
          onDelete={async () => { await api(`/staff/badges/${badge.badge_id}`, { method: 'DELETE' }); onDeleted(badge) }}
        />
      )}
    >
      <Field label="Name" autoComplete="off" error={err('name')} {...register('name')} />
      <Field label="What earns it" autoComplete="off" placeholder="Complete 10 or more jobs." error={err('criteria')} {...register('criteria')} />
      {held ? (
        <Fixed label="Earned by" value={`${ACCOUNT_LABEL[badge.category]}: ${metricLabel(badge.metric)}, ${number(badge.threshold)}`} reason={lockReason} />
      ) : (
        <>
          <div className="grid gap-x-3 sm:grid-cols-2">
            <SelectField
              label="Who can earn it"
              options={ROLES.map((r) => ({ value: r, label: ACCOUNT_LABEL[r] }))}
              error={err('category')}
              {...register('category', {
                onChange: (e) => {
                  const nextCat = e.target.value
                  const ok = metrics.some((m) => m.metric === v.metric && m.for.includes(nextCat)) || (badge && badge.category === nextCat && badge.metric === v.metric)
                  if (!ok) setValue('metric', '')
                },
              })}
            />
            <SelectField label="Rung" options={RUNGS.map((r) => ({ value: r, label: r }))} error={err('tier_label')} {...register('tier_label')} />
          </div>
          <div className="grid gap-x-3 sm:grid-cols-[minmax(0,1fr)_7rem]">
            <SelectField label="What is counted" placeholder="Pick one" options={choices.map((m) => ({ value: m.metric, label: metricLabel(m.metric) }))} error={err('metric')} {...register('metric')} />
            <Field label="Target" type="number" inputMode="numeric" min="1" error={err('threshold')} {...register('threshold')} />
          </div>
        </>
      )}
      {held && <SelectField label="Rung" options={RUNGS.map((r) => ({ value: r, label: r }))} error={err('tier_label')} {...register('tier_label')} />}
      <Field label="Points" type="number" inputMode="numeric" min="0" error={err('points_value')} {...register('points_value')} />
      <IconPicker icons={freeIcons} tier={v.tier_label} error={err('icon_url')} register={register('icon_url')} />
    </Editor>
  )
}

// The icons no other badge uses, as small medals to pick from (badges.icon_url is unique).
function IconPicker({ icons, tier, error, register }) {
  const errorId = useId()
  return (
    <fieldset className="mb-5" aria-describedby={error ? errorId : undefined}>
      <legend className="mb-1.5 text-[13px]">Icon</legend>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5">
        {icons.map((url) => (
          <label key={url} className="relative cursor-pointer">
            <input type="radio" value={url} className="peer sr-only" {...register} />
            <span className="sr-only">{url.split('/').pop().replace('.svg', '').replaceAll('-', ' ')}</span>
            <span className="block rounded-[10px] p-1 ring-1 ring-line peer-checked:bg-select peer-checked:ring-2 peer-checked:ring-outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-accent hover:bg-select">
              <BadgeMedal badge={{ tier_label: RUNGS.includes(tier) ? tier : 'Bronze', icon_url: url }} earned />
            </span>
          </label>
        ))}
      </div>
      {error && <p id={errorId} className="mt-1.5 text-xs text-danger">{error}</p>}
    </fieldset>
  )
}

// ---- Challenges ----

const STATE_TONE = { running: 'progress', upcoming: 'neutral', ended: 'good' }

function Challenges({ item, open, setNotice }) {
  const res = useApi('/staff/challenges')
  if (res.error && !res.data) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data) return <Loading label="Loading challenges…" />
  const { challenges, metrics } = res.data
  const current = item === 'new' ? null : challenges.find((c) => String(c.challenge_id) === item)

  const saved = (challenge, isNew) => {
    res.setData((d) => ({ ...d, challenges: isNew ? [challenge, ...d.challenges] : d.challenges.map((c) => (c.challenge_id === challenge.challenge_id ? challenge : c)) }))
    setNotice(isNew ? `${challenge.title} added. It shows on the Challenges page of every account it’s open to.` : `${challenge.title} saved.`)
    if (isNew) open(challenge.challenge_id)
  }
  const removed = (challenge) => {
    res.setData((d) => ({ ...d, challenges: d.challenges.filter((c) => c.challenge_id !== challenge.challenge_id) }))
    setNotice(`${challenge.title} deleted.`)
    open(null)
  }

  const columns = [
    {
      key: 'title', header: 'Challenge', sort: (c) => c.title,
      cell: (c) => (
        <div>
          <button type="button" onClick={() => open(c.challenge_id)} aria-current={current?.challenge_id === c.challenge_id || undefined} className="text-left font-medium underline-offset-2 hover:underline aria-[current]:underline">{c.title}</button>
          <p className="text-xs text-muted">{challengeGoal(c)}, for {audience(c.open_to)}</p>
        </div>
      ),
    },
    { key: 'dates', header: 'Runs', sort: (c) => c.starts_at, cell: (c) => <span className="whitespace-nowrap">{dateShort(c.starts_at)} to {dateShort(c.ends_at)}</span> },
    { key: 'state', header: 'State', sort: (c) => c.state, cell: (c) => <StatusBadge tone={STATE_TONE[c.state]} label={statusLabel(c.state)} /> },
    { key: 'joined', header: 'Joined', align: 'right', sort: (c) => c.joined, cell: (c) => <span className="whitespace-nowrap tabular-nums">{number(c.joined)}{c.completed ? <span className="text-muted">, {number(c.completed)} done</span> : null}</span> },
    { key: 'reward', header: 'Reward', align: 'right', sort: (c) => c.reward_points, cell: (c) => <span className="tabular-nums font-semibold">+{number(c.reward_points)}</span> },
  ]

  const list = (
    <>
      <AddTile onClick={() => open('new')} title="New challenge" note="A goal with a deadline and a reward." className="self-start" />
      <Table caption="Challenges" columns={columns} rows={challenges} rowKey={(c) => c.challenge_id} empty="No challenges yet." />
    </>
  )
  const editor = item === 'new' || current
    ? <ChallengeEditor key={item} challenge={current} metrics={metrics} onSaved={saved} onDeleted={removed} onClose={() => open(null)} />
    : <Placeholder text="Pick a challenge to change it, or add a new one." />
  return <Split list={list} editor={editor} />
}

function ChallengeEditor({ challenge, metrics, onSaved, onDeleted, onClose }) {
  const isNew = !challenge
  const joined = challenge?.joined ?? 0
  const defaults = challenge
    ? { title: challenge.title, metric: challenge.metric, target_value: String(challenge.target_value), reward_points: String(challenge.reward_points), starts_at: challenge.starts_at.slice(0, 10), ends_at: challenge.ends_at.slice(0, 10) }
    : { title: '', metric: '', target_value: '', reward_points: '', starts_at: today(), ends_at: today(29) }
  const { register, handleSubmit, setError, control, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(challengeSchema), defaultValues: defaults })
  const err = (n) => errors[n]?.message
  const v = useWatch({ control })
  const metric = metrics.find((m) => m.metric === v.metric)
  const target = Number(v.target_value)

  const onSubmit = async (values) => {
    try {
      const { challenge: next } = await api(isNew ? '/staff/challenges' : `/staff/challenges/${challenge.challenge_id}`, { method: isNew ? 'POST' : 'PATCH', body: values })
      if (!isNew) reset({ ...values, ends_at: next.ends_at.slice(0, 10) })
      onSaved(next, isNew)
    } catch (error) { serverErrors(error, setError) }
  }
  const lockReason = `${number(joined)} ${joined === 1 ? 'account has' : 'accounts have'} joined, so the goal and the first day stay the same.`

  return (
    <Editor
      title={isNew ? 'New challenge' : challenge.title}
      about={isNew ? 'Accounts join it from their Challenges page. Reaching the target pays the reward once.' : 'Anyone who already finished keeps the reward they got.'}
      onSubmit={handleSubmit(onSubmit)} errors={errors} submitting={isSubmitting} submitLabel={isNew ? 'Add challenge' : 'Save challenge'} onClose={onClose}
      preview={(
        <div className="rounded-[14px] bg-select px-4 py-3.5" aria-live="polite">
          <p className="text-[13px] text-muted">{metric ? `Open to ${audience(metric.for)}` : 'Pick what is counted to see who can join'}</p>
          <p className="mt-0.5 font-semibold">{v.title || 'Challenge title'}</p>
          <p className="text-[13px] leading-snug">
            {metric && Number.isInteger(target) && target > 0 ? challengeGoal({ metric: v.metric, target_value: target }) : 'The goal'}
            {/^\d{4}-\d{2}-\d{2}$/.test(v.starts_at ?? '') && /^\d{4}-\d{2}-\d{2}$/.test(v.ends_at ?? '')
              ? ` between ${date(`${v.starts_at}T00:00:00Z`)} and ${date(`${v.ends_at}T00:00:00Z`)}`
              : ''}
            {Number(v.reward_points) > 0 ? ` to earn ${number(Number(v.reward_points))} points.` : '.'}
          </p>
        </div>
      )}
      footer={!isNew && (
        <DeleteButton
          what={challenge.title}
          blocked={joined > 0 && `${number(joined)} ${joined === 1 ? 'account has' : 'accounts have'} joined, so it can’t be deleted. Move its last day to end it early.`}
          onDelete={async () => { await api(`/staff/challenges/${challenge.challenge_id}`, { method: 'DELETE' }); onDeleted(challenge) }}
        />
      )}
    >
      <Field label="Title" autoComplete="off" error={err('title')} {...register('title')} />
      {joined > 0 ? (
        <Fixed label="Goal" value={`${challengeGoal(challenge)}, from ${date(challenge.starts_at)}`} reason={lockReason} />
      ) : (
        <>
          <div className="grid gap-x-3 sm:grid-cols-[minmax(0,1fr)_7rem]">
            <SelectField label="What is counted" placeholder="Pick one" options={metrics.map((m) => ({ value: m.metric, label: metricLabel(m.metric) }))} error={err('metric')} {...register('metric')} />
            <Field label="Target" type="number" inputMode="numeric" min="1" error={err('target_value')} {...register('target_value')} />
          </div>
          <Field label="First day" type="date" error={err('starts_at')} {...register('starts_at')} />
        </>
      )}
      <Field label="Last day" type="date" error={err('ends_at')} {...register('ends_at')} />
      <Field label="Reward points" type="number" inputMode="numeric" min="1" error={err('reward_points')} {...register('reward_points')} />
    </Editor>
  )
}

// --- tiers (report §3.12 row 32, D-113) -------------------------------------

function Tiers({ item, open, setNotice }) {
  const res = useApi('/staff/tiers')
  if (res.error && !res.data) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data) return <Loading label="Loading tiers…" />

  const tiers = res.data.tiers
  const current = item === 'new' ? null : tiers.find((t) => t.tier_name === item)

  const columns = [
    {
      key: 'tier_name',
      header: 'Tier',
      sort: (t) => t.tier_name,
      cell: (t) => (
        <button
          type="button"
          onClick={() => { setNotice(''); open(t.tier_name) }}
          aria-current={current?.tier_name === t.tier_name || undefined}
          className="cursor-pointer text-left font-medium underline-offset-2 hover:underline aria-[current]:underline"
        >
          {t.tier_name}
        </button>
      ),
    },
    {
      key: 'min_lifetime_points',
      header: 'Minimum lifetime points',
      align: 'right',
      sort: (t) => t.min_lifetime_points,
      cell: (t) => <span className="font-semibold tabular-nums">{number(t.min_lifetime_points)}</span>,
    },
  ]

  return (
    <Split
      list={(
        <>
          <AddTile onClick={() => { setNotice(''); open('new') }} title="New tier" note="Define a new standing rung and its minimum lifetime points." className="self-start" />
          <Table
            caption="Standing tiers"
            columns={columns}
            rows={tiers}
            rowKey={(t) => t.tier_name}
            initialSort={{ key: 'min_lifetime_points', dir: 'asc' }}
            empty="No tiers yet."
          />
        </>
      )}
      editor={item === 'new' || current ? (
        <TierEditor
          key={item}
          tier={current}
          onClose={() => open(null)}
          onSaved={(next, isNew) => {
            res.setData((d) => ({ tiers: isNew ? [...d.tiers, next] : d.tiers.map((t) => (t.tier_name === item ? next : t)) }))
            setNotice(isNew ? `Added tier ${next.tier_name}.` : `Saved tier ${next.tier_name}.`)
            res.reload()
            open(next.tier_name)
          }}
          onDeleted={(gone) => {
            res.setData((d) => ({ tiers: d.tiers.filter((t) => t.tier_name !== gone.tier_name) }))
            setNotice(`Removed tier ${gone.tier_name}.`)
            res.reload()
            open(null)
          }}
        />
      ) : <Placeholder text="Pick a tier to edit its name or threshold, or add a new tier." />}
    />
  )
}

function TierEditor({ tier, onClose, onSaved, onDeleted }) {
  const isNew = !tier
  const defaults = tier
    ? { tier_name: tier.tier_name, min_lifetime_points: String(tier.min_lifetime_points) }
    : { tier_name: '', min_lifetime_points: '' }
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ defaultValues: defaults })
  const err = (n) => errors[n]?.message

  const onSubmit = async (values) => {
    try {
      const path = isNew ? '/staff/tiers' : `/staff/tiers/${encodeURIComponent(tier.tier_name)}`
      const { tier: next } = await api(path, {
        method: isNew ? 'POST' : 'PATCH',
        body: { tier_name: values.tier_name, min_lifetime_points: values.min_lifetime_points === '' ? '' : Number(values.min_lifetime_points) },
      })
      onSaved(next, isNew)
    } catch (error) { serverErrors(error, setError) }
  }

  return (
    <Editor
      title={isNew ? 'New tier' : tier.tier_name}
      about="Tiers show standing based on lifetime points earned."
      onSubmit={handleSubmit(onSubmit)} errors={errors} submitting={isSubmitting} submitLabel={isNew ? 'Add tier' : 'Save tier'} onClose={onClose}
      footer={!isNew && (
        <DeleteButton
          what={tier.tier_name}
          onDelete={async () => { await api(`/staff/tiers/${encodeURIComponent(tier.tier_name)}`, { method: 'DELETE' }); onDeleted(tier) }}
        />
      )}
    >
      <Field label="Tier name" autoComplete="off" error={err('tier_name')} {...register('tier_name')} />
      <Field label="Minimum lifetime points" type="number" inputMode="numeric" min="0" error={err('min_lifetime_points')} {...register('min_lifetime_points')} />
    </Editor>
  )
}

// --- point_rules (report §3.12 row 30, D-113) -------------------------------

const RULE_ROLES = [
  { value: '', label: 'All account types' },
  { value: 'customer', label: 'Customer' },
  { value: 'technician', label: 'Technician' },
  { value: 'company', label: 'Company' },
  { value: 'staff', label: 'Staff' },
]

function PointRules({ item, open, setNotice }) {
  const res = useApi('/staff/point-rules')
  if (res.error && !res.data) return <LoadError error={res.error} onRetry={res.reload} />
  if (!res.data) return <Loading label="Loading point rules…" />

  const rules = res.data.rules
  const current = item === 'new' ? null : rules.find((r) => String(r.rule_id) === item)

  const columns = [
    {
      key: 'action',
      header: 'Action',
      sort: (r) => r.action,
      cell: (r) => (
        <button
          type="button"
          onClick={() => { setNotice(''); open(r.rule_id) }}
          aria-current={current?.rule_id === r.rule_id || undefined}
          className="cursor-pointer text-left font-medium underline-offset-2 hover:underline aria-[current]:underline"
        >
          {r.action}
        </button>
      ),
    },
    { key: 'base_points', header: 'Points', align: 'right', sort: (r) => r.base_points, cell: (r) => <span className="font-semibold tabular-nums">{number(r.base_points)}</span> },
    { key: 'daily_cap', header: 'Daily cap', align: 'right', cell: (r) => (r.daily_cap == null ? '—' : number(r.daily_cap)) },
    { key: 'applies_to_role', header: 'Role', cell: (r) => (r.applies_to_role ? ACCOUNT_LABEL[r.applies_to_role] ?? r.applies_to_role : 'All') },
    { key: 'is_penalty', header: 'Kind', cell: (r) => (r.is_penalty ? 'Penalty' : 'Award') },
  ]

  return (
    <Split
      list={(
        <>
          <AddTile onClick={() => { setNotice(''); open('new') }} title="New point rule" note="Configure a per-action point award or penalty." className="self-start" />
          <Table
            caption="Point rules"
            columns={columns}
            rows={rules}
            rowKey={(r) => r.rule_id}
            initialSort={{ key: 'action', dir: 'asc' }}
            empty="No per-action point rules yet. Add one above."
          />
        </>
      )}
      editor={item === 'new' || current ? (
        <PointRuleEditor
          key={item}
          rule={current}
          onClose={() => open(null)}
          onSaved={(next, isNew) => {
            res.setData((d) => ({ rules: isNew ? [...d.rules, next] : d.rules.map((r) => (r.rule_id === next.rule_id ? next : r)) }))
            setNotice(isNew ? `Added rule ${next.action}.` : `Saved rule ${next.action}.`)
            res.reload()
            open(next.rule_id)
          }}
          onDeleted={(gone) => {
            res.setData((d) => ({ rules: d.rules.filter((r) => r.rule_id !== gone.rule_id) }))
            setNotice(`Removed rule ${gone.action}.`)
            res.reload()
            open(null)
          }}
        />
      ) : <Placeholder text="Pick a point rule to edit or remove it, or add a new one." />}
    />
  )
}

function PointRuleEditor({ rule, onClose, onSaved, onDeleted }) {
  const isNew = !rule
  const defaults = rule
    ? {
        action: rule.action,
        base_points: String(rule.base_points),
        daily_cap: rule.daily_cap == null ? '' : String(rule.daily_cap),
        applies_to_role: rule.applies_to_role ?? '',
        is_penalty: Boolean(rule.is_penalty),
      }
    : { action: '', base_points: '', daily_cap: '', applies_to_role: '', is_penalty: false }
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ defaultValues: defaults })
  const err = (n) => errors[n]?.message

  const onSubmit = async (values) => {
    try {
      const { rule: next } = await api(isNew ? '/staff/point-rules' : `/staff/point-rules/${rule.rule_id}`, {
        method: isNew ? 'POST' : 'PATCH',
        body: {
          action: values.action,
          base_points: values.base_points === '' ? '' : Number(values.base_points),
          daily_cap: values.daily_cap === '' ? null : Number(values.daily_cap),
          applies_to_role: values.applies_to_role || null,
          is_penalty: Boolean(values.is_penalty),
        },
      })
      onSaved(next, isNew)
    } catch (error) { serverErrors(error, setError) }
  }

  return (
    <Editor
      title={isNew ? 'New point rule' : rule.action}
      about="Configure an action, its base points, optional daily cap, and role scope."
      onSubmit={handleSubmit(onSubmit)} errors={errors} submitting={isSubmitting} submitLabel={isNew ? 'Add rule' : 'Save rule'} onClose={onClose}
      footer={!isNew && (
        <DeleteButton
          what={rule.action}
          onDelete={async () => { await api(`/staff/point-rules/${rule.rule_id}`, { method: 'DELETE' }); onDeleted(rule) }}
        />
      )}
    >
      <Field label="Action" autoComplete="off" error={err('action')} {...register('action')} />
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Field label="Base points" type="number" inputMode="numeric" error={err('base_points')} {...register('base_points')} />
        <Field label="Daily cap (optional)" type="number" inputMode="numeric" min="0" error={err('daily_cap')} {...register('daily_cap')} />
      </div>
      <SelectField label="Applies to" options={RULE_ROLES} error={err('applies_to_role')} {...register('applies_to_role')} />
      <label className="mb-4 flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-ink" {...register('is_penalty')} />
        <span>Penalty rule (deducts points)</span>
      </label>
    </Editor>
  )
}
