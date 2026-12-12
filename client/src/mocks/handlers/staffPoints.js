import { delay, http, HttpResponse } from 'msw'
import { nextId, save } from '../db.js'
import { BADGE_METRICS } from '../badges.js'
import { METRICS as CHALLENGE_METRICS } from '../challenges.js'
import { blank, clean, fail } from './http.js'
import { staffMe } from './staff.js'

// Fake staff endpoints for the points rule builder (PLAN.md §4 "Staff", §5 item 8; DECISIONS D-070):
// point rules (read and change only), badges and challenges (full CRUD). Shapes: docs/api/CONTRACT.md
// "Staff: points rules". Every change applies from now on: the ledger and user_badges keep what they gave.
// Must come before pointHandlers: `*/challenges` would also match `/staff/challenges`.

const DAY = 86_400_000
const ROLES = ['customer', 'technician', 'company']
const TIERS = ['Bronze', 'Silver', 'Gold', 'Royal']
const MAX_POINTS = 10_000

const int = (v) => (typeof v === 'number' ? v : blank(v) ? NaN : Number(v))
const whole = (v, min, max) => Number.isInteger(v) && v >= min && v <= max

// How a rule was used in the last 30 days, so staff can see what a change would do.
function usage(t, rule) {
  const from = new Date(Date.now() - 30 * DAY).toISOString()
  const rows = t.points_ledger.filter((l) => l.rule_id === rule.rule_id && l.created_at >= from)
  return { entries_30d: rows.length, users_30d: new Set(rows.map((l) => l.user_id)).size, points_30d: rows.reduce((s, l) => s + l.delta, 0) }
}

const badgeView = (t, b) => ({ ...b, holders: t.user_badges.filter((ub) => ub.badge_id === b.badge_id).length })

function challengeView(t, c) {
  const now = new Date().toISOString()
  const entries = t.user_challenges.filter((uc) => uc.challenge_id === c.challenge_id)
  return {
    ...c,
    state: now < c.starts_at ? 'upcoming' : now > c.ends_at ? 'ended' : 'running',
    joined: entries.length,
    completed: entries.filter((uc) => uc.completed_at).length,
    open_to: CHALLENGE_METRICS[c.metric]?.for ?? [],
  }
}

const badgeMetrics = () => Object.entries(BADGE_METRICS).map(([metric, roles]) => ({ metric, for: roles }))
const challengeMetrics = () => Object.entries(CHALLENGE_METRICS).map(([metric, m]) => ({ metric, for: m.for }))

// Checks a badge body against the table's rules (report §3.12 row 28). `locked` names fields that may no longer
// change because someone holds the badge. Returns { fields } or { values }.
function checkBadge(t, body, current) {
  const fields = {}
  const v = {
    name: clean(body.name), criteria: clean(body.criteria), category: body.category, tier_label: body.tier_label,
    metric: body.metric, threshold: int(body.threshold), points_value: int(body.points_value), icon_url: clean(body.icon_url),
  }
  if (!v.name) fields.name = 'Give the badge a name.'
  else if (v.name.length > 60) fields.name = 'Keep the name to 60 characters.'
  else if (t.badges.some((b) => b.name.toLowerCase() === v.name.toLowerCase() && b.badge_id !== current?.badge_id)) fields.name = 'Another badge already has this name.'
  if (!v.criteria) fields.criteria = 'Say what earns the badge.'
  if (!ROLES.includes(v.category)) fields.category = 'Pick who can earn it.'
  if (!TIERS.includes(v.tier_label)) fields.tier_label = 'Pick a rung.'
  if (!BADGE_METRICS[v.metric]) fields.metric = 'Pick what is counted.'
  else if (ROLES.includes(v.category) && !BADGE_METRICS[v.metric].includes(v.category)) fields.metric = 'This count doesn’t apply to that account type.'
  if (!whole(v.threshold, 1, 100_000)) fields.threshold = 'Enter a whole number from 1 to 100,000.'
  else if (['on_time_percent'].includes(v.metric) && v.threshold > 100) fields.threshold = 'A percentage goes up to 100.'
  else if (v.metric === 'verified' && v.threshold !== 1) fields.threshold = 'Verified badges need a target of 1.'
  if (!whole(v.points_value, 0, MAX_POINTS)) fields.points_value = 'Enter whole points from 0 to 10,000.'
  if (!v.icon_url || !/^\/badges\/[a-z0-9-]+\.svg$/.test(v.icon_url)) fields.icon_url = 'Pick an icon.'
  else if (t.badges.some((b) => b.icon_url === v.icon_url && b.badge_id !== current?.badge_id)) fields.icon_url = 'Another badge uses this icon.'
  if (current && t.user_badges.some((ub) => ub.badge_id === current.badge_id)) {
    for (const k of ['category', 'metric', 'threshold']) {
      if (v[k] !== current[k]) fields[k] = 'Someone already holds this badge, so what earns it can’t change.'
    }
  }
  return Object.keys(fields).length ? { fields } : { values: v }
}

// The form sends days (YYYY-MM-DD): a challenge runs from the start of its first day to the end of its last.
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '')
const dayStart = (d) => (isDay(d) ? `${d}T00:00:00.000Z` : null)
const dayEnd = (d) => (isDay(d) ? `${d}T23:59:59.999Z` : null)

function checkChallenge(t, body, current) {
  const fields = {}
  const joined = current && t.user_challenges.some((uc) => uc.challenge_id === current.challenge_id)
  const v = {
    title: clean(body.title), metric: body.metric, target_value: int(body.target_value), reward_points: int(body.reward_points),
    starts_at: dayStart(body.starts_at), ends_at: dayEnd(body.ends_at),
  }
  if (!v.title) fields.title = 'Give the challenge a title.'
  else if (v.title.length > 60) fields.title = 'Keep the title to 60 characters.'
  if (!CHALLENGE_METRICS[v.metric]) fields.metric = 'Pick what is counted.'
  if (!whole(v.target_value, 1, 10_000)) fields.target_value = 'Enter a whole number from 1 to 10,000.'
  if (!whole(v.reward_points, 1, MAX_POINTS)) fields.reward_points = 'Enter whole points from 1 to 10,000.'
  if (!v.starts_at) fields.starts_at = 'Pick the first day.'
  if (!v.ends_at) fields.ends_at = 'Pick the last day.'
  else if (v.starts_at && v.ends_at < v.starts_at) fields.ends_at = 'The last day can’t come before the first.'
  if (joined) {
    // people are working towards it: the goal and the start stay as they joined it
    for (const k of ['metric', 'target_value', 'starts_at']) {
      if (v[k] !== current[k]) fields[k] = 'People have joined, so this can’t change.'
    }
  }
  return Object.keys(fields).length ? { fields } : { values: v }
}

const invalid = (fields) => fail(422, 'Check the highlighted fields.', fields)

export const staffPointHandlers = [
  http.get('*/staff/point-rules', async ({ request }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    return HttpResponse.json({ rules: t.point_rules.map((r) => ({ ...r, usage: usage(t, r) })) })
  }),

  // The server fires rules by action name, so a rule can't be added, removed or renamed: only its numbers and who
  // it applies to change. A penalty stays a penalty.
  http.patch('*/staff/point-rules/:id', async ({ request, params }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    const rule = t.point_rules.find((r) => r.rule_id === Number(params.id))
    if (!rule) return fail(404, 'There is no rule with that number.')
    const body = await request.json()
    const fields = {}
    const base = int(body.base_points)
    const cap = blank(body.daily_cap) ? null : int(body.daily_cap)
    const role = blank(body.applies_to_role) ? null : body.applies_to_role
    if (!whole(base, 1, MAX_POINTS)) fields.base_points = 'Enter whole points from 1 to 10,000.'
    if (cap !== null && !whole(cap, 1, 100)) fields.daily_cap = 'Enter a whole number from 1 to 100, or leave it empty for no limit.'
    if (role !== null && !ROLES.includes(role)) fields.applies_to_role = 'Pick an account type.'
    if (Object.keys(fields).length) return invalid(fields)
    Object.assign(rule, { base_points: base, daily_cap: cap, applies_to_role: role })
    save()
    return HttpResponse.json({ rule: { ...rule, usage: usage(t, rule) } })
  }),

  http.get('*/staff/badges', async ({ request }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    return HttpResponse.json({ badges: t.badges.map((b) => badgeView(t, b)), metrics: badgeMetrics() })
  }),

  // A new badge is checked for everyone the next time their points are read (handlers/points.js earner()).
  http.post('*/staff/badges', async ({ request }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    const { fields, values } = checkBadge(t, await request.json())
    if (fields) return invalid(fields)
    const badge = { badge_id: nextId(t.badges, 'badge_id'), ...values, prerequisite_badge_id: null }
    t.badges.push(badge)
    save()
    return HttpResponse.json({ badge: badgeView(t, badge) }, { status: 201 })
  }),

  // Holders keep the points they got (user_badges.points_awarded); a new points_value applies to later awards.
  http.patch('*/staff/badges/:id', async ({ request, params }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    const badge = t.badges.find((b) => b.badge_id === Number(params.id))
    if (!badge) return fail(404, 'There is no badge with that number.')
    const { fields, values } = checkBadge(t, await request.json(), badge)
    if (fields) return invalid(fields)
    Object.assign(badge, values)
    save()
    return HttpResponse.json({ badge: badgeView(t, badge) })
  }),

  http.delete('*/staff/badges/:id', async ({ request, params }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    const badge = t.badges.find((b) => b.badge_id === Number(params.id))
    if (!badge) return fail(404, 'There is no badge with that number.')
    const holders = t.user_badges.filter((ub) => ub.badge_id === badge.badge_id).length
    if (holders) return fail(409, `${holders} ${holders === 1 ? 'account holds' : 'accounts hold'} this badge, so it can’t be deleted.`)
    t.badges.splice(t.badges.indexOf(badge), 1)
    save()
    return new HttpResponse(null, { status: 204 })
  }),

  http.get('*/staff/challenges', async ({ request }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    return HttpResponse.json({
      challenges: [...t.challenges].sort((a, b) => b.starts_at.localeCompare(a.starts_at)).map((c) => challengeView(t, c)),
      metrics: challengeMetrics(),
    })
  }),

  http.post('*/staff/challenges', async ({ request }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    const { fields, values } = checkChallenge(t, await request.json())
    if (fields) return invalid(fields)
    const challenge = { challenge_id: nextId(t.challenges, 'challenge_id'), ...values }
    t.challenges.push(challenge)
    save()
    return HttpResponse.json({ challenge: challengeView(t, challenge) }, { status: 201 })
  }),

  // Once anyone has joined, only the title, the last day and the reward can change.
  http.patch('*/staff/challenges/:id', async ({ request, params }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    const challenge = t.challenges.find((c) => c.challenge_id === Number(params.id))
    if (!challenge) return fail(404, 'There is no challenge with that number.')
    const { fields, values } = checkChallenge(t, await request.json(), challenge)
    if (fields) return invalid(fields)
    Object.assign(challenge, values)
    save()
    return HttpResponse.json({ challenge: challengeView(t, challenge) })
  }),

  http.delete('*/staff/challenges/:id', async ({ request, params }) => {
    await delay()
    const { t, error } = staffMe(request)
    if (error) return error
    const challenge = t.challenges.find((c) => c.challenge_id === Number(params.id))
    if (!challenge) return fail(404, 'There is no challenge with that number.')
    const joined = t.user_challenges.filter((uc) => uc.challenge_id === challenge.challenge_id).length
    if (joined) return fail(409, `${joined} ${joined === 1 ? 'account has' : 'accounts have'} joined this challenge, so it can’t be deleted.`)
    t.challenges.splice(t.challenges.indexOf(challenge), 1)
    save()
    return new HttpResponse(null, { status: 204 })
  }),
]
