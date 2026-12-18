// A headless Edge or Chrome driven over the Chrome DevTools Protocol, with the few page helpers the e2e scripts
// need. No dependency: Node's own fetch and WebSocket (Node 22+). Set BROWSER to the browser's path if it is not
// in the default place.

import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const CANDIDATES = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/microsoft-edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean)

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Runs inside the page: find controls the way a person (or Testing Library) names them.
const IN_PAGE = String.raw`
window.__e2e = {
  name(el) { return (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim() },
  // a dialog-scoped lookup finds nothing until the dialog is open
  scope(inDialog) { return inDialog ? document.querySelector('dialog[open], [role=dialog]') : document },
  find(selector, pattern, inDialog) {
    const re = new RegExp(pattern)
    const root = this.scope(inDialog)
    return root ? [...root.querySelectorAll(selector)].find((el) => re.test(this.name(el))) : undefined
  },
  control(pattern, inDialog) {
    const re = new RegExp(pattern)
    const root = this.scope(inDialog)
    if (!root) return null
    const byAria = [...root.querySelectorAll('input,select,textarea')].find((el) => re.test(el.getAttribute('aria-label') || ''))
    if (byAria) return byAria
    const label = [...root.querySelectorAll('label')].find((l) => re.test(l.textContent.replace(/\s+/g, ' ').trim()))
    if (!label) return null
    return label.htmlFor ? document.getElementById(label.htmlFor) : label.querySelector('input,select,textarea')
  },
  set(el, value) {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  },
}`

export async function launch() {
  const exe = CANDIDATES.find((p) => existsSync(p))
  if (!exe) throw new Error('No Edge or Chrome found. Set BROWSER to its path.')
  const profile = mkdtempSync(path.join(tmpdir(), 'techsync-e2e-'))
  const port = 9300 + Math.floor(Math.random() * 500)
  const proc = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=1400,1000', 'about:blank'], { stdio: 'ignore' })

  let page
  for (let i = 0; i < 75 && !page; i++) {
    try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page') } catch { /* not up yet */ }
    if (!page) await sleep(200)
  }
  if (!page) throw new Error(`${exe} did not open a debugging port`)

  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject) })
  let seq = 0
  const pending = new Map()
  const events = []
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data)
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } else events.push(m)
  })
  const cdp = (method, params = {}) => new Promise((resolve) => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })) })
  await cdp('Runtime.enable')
  await cdp('Network.enable')
  await cdp('Page.enable')
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: IN_PAGE })

  const evaluate = async (expression) => {
    const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text)
    return r.result?.result?.value
  }

  // Waits until `check` (page JS returning truthy) holds, or fails with `what`.
  const until = async (check, what, ms = 10_000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (await evaluate(check)) return
      await sleep(150)
    }
    const text = await evaluate("document.body.innerText.replace(/\\s+/g, ' ').slice(0, 400)")
    throw new Error(`Timed out waiting for ${what}. The page shows: ${text}`)
  }
  const js = (v) => JSON.stringify(v)

  return {
    cdp, // raw DevTools calls (docs/schema/build/build.mjs prints the schema report with Page.printToPDF)
    events,
    evaluate,
    until,
    async goto(url) {
      await cdp('Page.navigate', { url })
      await until("document.readyState === 'complete' && !!document.querySelector('#root > *')", `${url} to load`)
    },
    path: () => evaluate('location.pathname'),
    waitText: (pattern, ms) => until(`new RegExp(${js(pattern)}).test(document.body.innerText)`, `text /${pattern}/`, ms),
    async click(selector, pattern, { inDialog = false } = {}) {
      await until(`!!__e2e.find(${js(selector)}, ${js(pattern)}, ${inDialog})`, `${selector} /${pattern}/`)
      await evaluate(`__e2e.find(${js(selector)}, ${js(pattern)}, ${inDialog}).click()`)
    },
    async fill(label, value, { inDialog = false } = {}) {
      await until(`!!__e2e.control(${js(label)}, ${inDialog})`, `the field /${label}/`)
      await evaluate(`__e2e.set(__e2e.control(${js(label)}, ${inDialog}), ${js(String(value))})`)
    },
    async choose(label, optionPattern) {
      await until(`!!__e2e.control(${js(label)}) && [...__e2e.control(${js(label)}).options].some((o) => new RegExp(${js(optionPattern)}).test(o.text))`, `an option /${optionPattern}/ in /${label}/`)
      await evaluate(`(() => { const s = __e2e.control(${js(label)}); __e2e.set(s, [...s.options].find((o) => new RegExp(${js(optionPattern)}).test(o.text)).value) })()`)
    },
    async check(label) {
      await until(`!!__e2e.control(${js(label)})`, `the choice /${label}/`)
      await evaluate(`__e2e.control(${js(label)}).click()`)
    },
    async close() {
      await cdp('Browser.close').catch(() => {})
      ws.close()
      proc.kill()
      try { rmSync(profile, { recursive: true, force: true }) } catch { /* the browser may still hold it */ }
    },
  }
}

/** Reads the repository's .env into process.env (existing variables win) and returns the e2e settings. */
export function settings() {
  const root = new URL('../../', import.meta.url)
  const envFile = new URL('.env', root)
  if (existsSync(envFile)) process.loadEnvFile(envFile)
  return {
    root,
    app: (process.env.E2E_APP_URL ?? 'http://localhost:5173').replace(/\/$/, ''),
    api: (process.env.E2E_API_URL ?? `http://localhost:${process.env.PORT ?? 4000}`).replace(/\/$/, ''),
    password: process.env.DEMO_PASSWORD,
  }
}

/** Signs a demo account in over the API and returns its token. */
export async function tokenFor(api, email, password) {
  const res = await fetch(`${api}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })
  const body = await res.json()
  if (!body.token) throw new Error(`${email} could not sign in at ${api}: ${JSON.stringify(body)}`)
  return body.token
}
