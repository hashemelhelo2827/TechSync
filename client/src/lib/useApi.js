import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'

const basePath = (p) => (p ? p.split('?')[0] : p)

// Loads GET `path` and keeps the answer. `reload()` fetches again; `setData` applies a change the page
// already knows about (for example the row a PUT returned) without a second request.
// While reloading or changing query params on the same resource, `data` keeps the previous answer so the
// page never flashes empty; navigating to a different resource path resets `data`.
export function useApi(path) {
  const [version, setVersion] = useState(0)
  const request = `${path}#${version}`
  // `done` names the request this answer belongs to; loading = the current request hasn't answered yet.
  const [state, setState] = useState({ data: null, error: null, done: null, path })

  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    api(path, { signal: controller.signal })
      .then((data) => setState({ data, error: null, done: request, path }))
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setState((s) => ({
            data: basePath(s.path) === basePath(path) ? s.data : null,
            error,
            done: request,
            path,
          }))
        }
      })
    return () => controller.abort()
  }, [path, request])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const setData = useCallback((update) => setState((s) => ({ ...s, data: typeof update === 'function' ? update(s.data) : update })), [])
  const samePath = state.path === path
  const sameBase = Boolean(path) && basePath(state.path) === basePath(path)
  const loading = Boolean(path) && state.done !== request
  return { data: sameBase ? state.data : null, error: loading || !samePath ? null : state.error, loading, reload, setData }
}
