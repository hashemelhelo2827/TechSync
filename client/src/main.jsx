import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './styles/index.css'
import App from './App.jsx'
import { MOCKS_ON } from './lib/env.js'

// In development the fake API (src/mocks) answers until the real server is wired in (DECISIONS D-033).
// Checking import.meta.env.DEV here, not only MOCKS_ON, lets the build drop the fake API entirely.
async function startFakeApi() {
  if (!import.meta.env.DEV || !MOCKS_ON) return
  const { worker } = await import('./mocks/browser.js')
  await worker.start({ onUnhandledRequest: 'bypass', quiet: true })
}

startFakeApi().then(() => {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </StrictMode>,
  )
})
