// A read-only walk of the client against the real server (D-102): each demo account opens its area and follows
// every link in it, two levels deep. A page fails when it shows "This page couldn't load.", logs an error, throws,
// or gets a 4xx/5xx from the API. Nothing is submitted, so the database is left as it was.
//
//   npm run e2e:walk        # same setup as npm run e2e (money-spine.mjs)

import { launch, settings, sleep, tokenFor } from './lib/browser.mjs'

const { app, api, password } = settings()
if (!password) {
  console.error('[walk] DEMO_PASSWORD is not set (.env): the demo accounts sign in with it.')
  process.exit(1)
}

const ACCOUNTS = [
  ['customer', '/customer', 'mariam.elsayed@techsync.test'],
  ['technician', '/technician', 'ahmed.mostafa@techsync.test'],
  ['company', '/company', 'hany@deltaautocare.test'],
  ['staff', '/staff', 'nour.hassan@techsync.test'],
]
const MAX_PAGES = 45
// Forms that write are the money spine's job, not the walk's.
const SKIP = /\/(pay|review|invoice|new)$|item=new/

const browser = await launch()
const problems = []
let pages = 0
let calls = 0

try {
  for (const [area, home, email] of ACCOUNTS) {
    const token = await tokenFor(api, email, password)
    await browser.goto(`${app}/login`)
    await browser.evaluate(`localStorage.setItem('techsync-token', ${JSON.stringify(token)})`)
    const queue = [[home, 0]]
    const seen = new Set()
    while (queue.length && seen.size < MAX_PAGES) {
      const [p, depth] = queue.shift()
      if (seen.has(p)) continue
      seen.add(p)
      browser.events.length = 0
      await browser.goto(app + p)
      // let the page's requests finish
      await browser.until("!document.querySelector('[aria-busy=\"true\"]')", `${p} to finish loading`).catch(() => {})
      await sleep(600)
      pages++

      const info = await browser.evaluate(`({
        at: location.pathname,
        alerts: [...document.querySelectorAll('[role=alert]')].map((a) => a.textContent.trim()).filter(Boolean),
        links: [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => h.startsWith('/')),
      })`)
      const bad = []
      if (!info.at.startsWith(p.split('?')[0])) bad.push(`sent to ${info.at}`)
      for (const a of info.alerts) if (/couldn.t load|went wrong/i.test(a)) bad.push(`alert: ${a.slice(0, 160)}`)
      for (const e of browser.events) {
        if (e.method === 'Runtime.exceptionThrown') bad.push(`exception: ${(e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text).slice(0, 200)}`)
        if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') bad.push(`console.error: ${e.params.args.map((x) => x.value ?? x.description).join(' ').slice(0, 200)}`)
        if (e.method === 'Network.responseReceived' && e.params.response.url.startsWith(api)) {
          calls++
          if (e.params.response.status >= 400) bad.push(`${e.params.response.status} ${e.params.response.url.slice(api.length)}`)
        }
      }
      if (bad.length) problems.push(`${area} ${p}\n    ${[...new Set(bad)].join('\n    ')}`)
      if (depth < 2) {
        for (const link of info.links) {
          const to = link.split('#')[0]
          if (to.startsWith(home) && !seen.has(to) && !SKIP.test(to)) queue.push([to, depth + 1])
        }
      }
    }
    console.log(`[walk] ${area.padEnd(10)} ${seen.size} pages`)
  }
  if (calls === 0) problems.push('no request reached the API: is the client running with VITE_API_MOCKS=off and VITE_API_URL set?')
  console.log(`[walk] ${pages} pages, ${calls} API responses, ${problems.length} with problems`)
  if (problems.length) {
    console.log(problems.join('\n'))
    process.exitCode = 1
  }
} finally {
  await browser.close()
}
