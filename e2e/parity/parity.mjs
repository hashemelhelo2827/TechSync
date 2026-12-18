// Contract parity (D-102): run the same requests against the fake API (MSW, in-process) and the real server,
// then compare the status code, the JSON shape, the error fields and the message of every response. The server
// copies the fake API's rules and messages, so any difference is a bug on one side or a documented exception.
//
//   npm run e2e:parity [-- --verbose]        # needs the API running (E2E_API_URL, default :4000)
//
// The scenario creates its own accounts on both sides (scenarios.mjs). Staff sign in as the demo admin when the
// demo seed is loaded, else as a staff account made with sp_create_admin. It adds rows to the database it talks to.
import { createRequire } from 'node:module'
import { settings } from '../lib/browser.mjs'
import { groups } from './scenarios.mjs'

const verbose = process.argv.includes('--verbose')
const { root, api: serverUrl, password: demoPassword } = settings()
const clientDir = new URL('client/', root)
const { server: mockServer } = await import(new URL('src/mocks/node.js', clientDir).href)

const MOCK = 'http://mock.local'
const rootRequire = createRequire(new URL('package.json', root))
const pg = rootRequire('pg')
const bcrypt = rootRequire('bcryptjs')
const env = process.env
const db = new pg.Pool({ host: env.PGHOST, port: env.PGPORT, user: env.PGUSER, password: env.PGPASSWORD, database: env.PGDATABASE })

// Differences that are by design, by step label (each is a DECISIONS row).
const EXPECTED = {
  'points cust': 'D-094: the server grants a badge at the domain event, so this read reports none earned now',
  // D-106: for the same reason the customer's newest notification is a badge on the fake API (granted at the points
  // read) and a job event on the server, and a payload's keys depend on its kind. The kinds are compared exactly
  // by the "notification kinds" steps.
  ...Object.fromEntries(['notifications cust', 'notifications cust again', 'notification mark', 'notifications after']
    .map((label) => [label, 'D-106: the newest notification differs in kind (D-094 timing), so its payload keys differ'])),
}

const ADMIN = 'nour.hassan@techsync.test'
const staffFor = {
  m: async () => ({ email: ADMIN, password: 'anything1' }),
  s: async (tag) => {
    if (demoPassword && (await db.query('SELECT 1 FROM users WHERE email = $1', [ADMIN])).rows.length) return { email: ADMIN, password: demoPassword }
    const email = `staff.${tag}@x.test`
    await db.query('SELECT sp_create_admin($1, $2, $3, $4, $5, $6, NULL)',
      [email, `03${String(Date.now()).slice(-8)}`, await bcrypt.hash('password123', 10), 'Staff', tag, 'morning'])
    return { email, password: 'password123' }
  },
}
const run = Date.now().toString(36)

function side(base, name) {
  const log = []
  async function call(label, method, p, token, body) {
    const headers = { Accept: 'application/json' }
    if (token) headers.Authorization = `Bearer ${token}`
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const res = await fetch(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    const data = res.status === 204 ? null : await res.json().catch(() => '<<not json>>')
    log.push({ label, method, path: p, status: res.status, data })
    return { status: res.status, data }
  }
  // A value both sides must agree on exactly (shapes alone can't show that the same rows were written).
  const note = (label, value) => log.push({ label, method: 'NOTE', path: '', status: 200, data: null, value })
  return { name, call, note, log, tag: `${name}${run}`, staff: () => staffFor[name](`${name}${run}`) }
}

async function scenario(s) {
  const ctx = {}
  for (const [name, group] of groups) {
    try { await group(s, ctx) } catch (error) { s.log.push({ label: `!! ${name} threw`, status: 0, data: String(error.stack) }) }
  }
}

mockServer.listen({ onUnhandledRequest: 'bypass' })
const mock = side(MOCK, 'm')
await scenario(mock)
mockServer.close()
const real = side(serverUrl, 's')
await scenario(real)

const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)
function diff(a, b, at, out) {
  const ka = kind(a), kb = kind(b)
  if (ka === 'null' || kb === 'null') return
  if (ka !== kb) { out.push(`${at}: mock ${ka} vs server ${kb}`); return }
  if (ka === 'array') {
    if (a.length && b.length) diff(a[0], b[0], `${at}[]`, out)
    else if ((a.length === 0) !== (b.length === 0)) out.push(`${at}: mock ${a.length} items vs server ${b.length}`)
    return
  }
  if (ka !== 'object') return
  for (const k of Object.keys(a)) if (!(k in b)) out.push(`${at}.${k}: missing on server (mock ${kind(a[k])})`)
  for (const k of Object.keys(b)) if (!(k in a)) out.push(`${at}.${k}: extra on server (${kind(b[k])})`)
  for (const k of Object.keys(a)) if (k in b) diff(a[k], b[k], `${at}.${k}`, out)
}

let problems = 0
for (let i = 0; i < Math.max(mock.log.length, real.log.length); i++) {
  const m = mock.log[i], r = real.log[i]
  if (verbose) console.log(String(m?.label).padEnd(34), m?.status, r?.status)
  const out = []
  if (!m || !r || m.label !== r.label) {
    console.log('STEP MISMATCH', m?.label, '|', r?.label, '\n', m?.data?.slice?.(0, 400), '\n', r?.data?.slice?.(0, 400))
    problems++
    continue
  }
  if (m.status !== r.status) out.push(`status: mock ${m.status} vs server ${r.status}`)
  if (m.value !== r.value) out.push(`value: mock "${m.value}" vs server "${r.value}"`)
  if (m.status < 300 && r.status < 300) diff(m.data, r.data, '', out)
  else if (m.status >= 400 && r.status >= 400) {
    const mf = Object.keys(m.data?.error?.fields ?? {}).sort().join(','), rf = Object.keys(r.data?.error?.fields ?? {}).sort().join(',')
    if (mf !== rf) out.push(`error.fields: mock [${mf}] vs server [${rf}]`)
    const same = (msg, tag) => msg?.replaceAll(tag, '<run>')
    if (same(m.data?.error?.message, `m${run}`) !== same(r.data?.error?.message, `s${run}`)) out.push(`message: mock "${m.data?.error?.message}" vs server "${r.data?.error?.message}"`)
  }
  if (out.length && EXPECTED[m.label]) {
    console.log(`\n## ${m.label} (expected: ${EXPECTED[m.label]})`)
    for (const line of out) console.log('   ' + line)
  } else if (out.length) {
    problems += out.length
    console.log(`\n## ${m.label}  ${m.method} ${m.path.replace(/\d+/g, ':n')}`)
    for (const line of out) console.log('   ' + line)
    if (m.status !== r.status) {
      console.log('   mock  :', JSON.stringify(m.data)?.slice(0, 300))
      console.log('   server:', JSON.stringify(r.data)?.slice(0, 300))
    }
  }
}
console.log(`\n${mock.log.length} steps, ${problems} differences`)
await db.end()
process.exit(problems ? 1 : 0)
