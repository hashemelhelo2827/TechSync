// The money spine, end to end (PLAN.md §10.3 "End-to-end", §9 `e2e/`): request → bid → accept → escrow →
// complete → review, clicked through the real client against the real server on the demo seed. Mariam (customer)
// and Ahmed (technician) are the demo accounts; the script signs each in by putting a token where the client keeps
// it, then uses only the pages. At the end it reads the request back from the API to check what the database holds.
//
//   npm run db:reset                                  # demo seed, DEMO_PASSWORD from .env
//   npm run dev                                       # the API (port 4000)
//   VITE_API_MOCKS=off VITE_API_URL=http://localhost:4000 npm --prefix client run dev
//   npm run e2e                                       # E2E_APP_URL / E2E_API_URL to point elsewhere
//
// It adds one request to the database, as a person using the demo would; `db:reset` puts the demo back.

import { launch, settings, tokenFor } from './lib/browser.mjs'

const { app, api, password } = settings()
if (!password) {
  console.error('[e2e] DEMO_PASSWORD is not set (.env): the demo accounts sign in with it.')
  process.exit(1)
}

const CUSTOMER = 'mariam.elsayed@techsync.test'
const TECHNICIAN = 'ahmed.mostafa@techsync.test'
const PRICE = 450
const STREET = `${Date.now() % 100} Spine St`

const steps = []
const step = async (name, fn) => {
  const started = Date.now()
  await fn()
  steps.push(name)
  console.log(`[e2e] ok    ${name} (${Date.now() - started} ms)`)
}

const browser = await launch()
const tokens = { customer: await tokenFor(api, CUSTOMER, password), technician: await tokenFor(api, TECHNICIAN, password) }
const as = async (who, path) => {
  await browser.goto(`${app}/login`)
  await browser.evaluate(`localStorage.setItem('techsync-token', ${JSON.stringify(tokens[who])})`)
  await browser.goto(app + path)
}
let id

try {
  await step('the customer posts a request', async () => {
    await as('customer', '/customer/requests/new')
    await browser.choose('^Service', '^Leak repair')
    await browser.choose('^Governorate', '^Giza$')
    await browser.fill('^Street and building', STREET)
    await browser.click('button', '^Post request$')
    await browser.waitText('Posted\\. Technicians can bid on it now\\.')
    id = Number((await browser.path()).match(/\/customer\/requests\/(\d+)/)[1])
  })

  await step(`the technician bids EGP ${PRICE} on request ${id}`, async () => {
    await as('technician', '/technician/open-requests')
    await browser.click('button', `^Place a bid on request ${id},`)
    await browser.fill('^Price in EGP', PRICE, { inDialog: true })
    await browser.fill('^Time needed \\(minutes\\)', 60, { inDialog: true })
    await browser.click('button', '^Send bid$', { inDialog: true })
    await browser.waitText(`Bid sent: EGP\\s${PRICE}\\.00`)
  })

  await step('the customer accepts the bid and pays into escrow', async () => {
    await as('customer', `/customer/requests/${id}`)
    await browser.click('button', "^Accept Ahmed Mostafa's bid$")
    await browser.click('button', '^Accept bid$', { inDialog: true })
    await browser.waitText("You accepted Ahmed Mostafa's bid")
    await browser.click('a', '^Pay into escrow$')
    await browser.check('Mobile wallet')
    await browser.click('button', `^Pay EGP\\s${PRICE}\\.00$`)
    await browser.waitText(`EGP\\s${PRICE}\\.00 is held in escrow until the job is completed\\.`)
  })

  await step('the technician starts, invoices and completes the job', async () => {
    await as('technician', `/technician/jobs/${id}`)
    await browser.click('button', '^Start the job$')
    await browser.waitText('Job started\\.')
    await browser.click('a', '^Submit invoice$')
    await browser.click('button', `^Submit invoice for EGP\\s${PRICE}\\.00$`)
    await browser.waitText(`Invoice sent for EGP\\s${PRICE}\\.00`)
    await browser.click('button', '^Mark completed$')
    await browser.click('button', '^Mark completed$', { inDialog: true })
    await browser.waitText(`Job completed\\. EGP\\s${PRICE}\\.00 is released to you\\.`)
  })

  await step('the customer reviews the technician', async () => {
    await as('customer', `/customer/requests/${id}/review`)
    await browser.check('^4 out of 5, Good$')
    await browser.fill('What should other customers know', 'Fixed the leak on the first visit.')
    await browser.click('button', '^Post review$')
    await browser.waitText('Your review of Ahmed is on their profile')
  })

  await step('the database holds the finished job', async () => {
    const res = await fetch(`${api}/requests/${id}`, { headers: { Authorization: `Bearer ${tokens.customer}` } })
    const { request } = await res.json()
    const problems = []
    if (request.status !== 'completed') problems.push(`status ${request.status}`)
    if (request.payment?.status !== 'released' || Number(request.payment?.amount) !== PRICE) problems.push(`payment ${JSON.stringify(request.payment)}`)
    if (Number(request.accepted_price) !== PRICE) problems.push(`accepted_price ${request.accepted_price}`)
    const events = request.events.map((e) => e.status).join(' → ')
    if (events !== 'open → assigned → in_progress → completed') problems.push(`events ${events}`)
    if (!(request.reviews ?? [request.review]).some((r) => r?.rating === 4)) problems.push(`review ${JSON.stringify(request.reviews ?? request.review)}`)
    if (problems.length) throw new Error(`request ${id}: ${problems.join('; ')}`)
  })
  console.log(`[e2e] money spine passed: ${steps.length} steps, request ${id}`)
} catch (error) {
  console.error(`[e2e] FAIL  after ${steps.length} steps: ${error.message}`)
  process.exitCode = 1
} finally {
  await browser.close()
}
