import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'

// Loads GET `path` and keeps the answer. `reload()` fetches again; `setData` applies a change the page
// already knows about (for example the row a PUT returned) without a second request.
// While reloading, `data` keeps the previous answer so the page never flashes empty.
export function useApi(path) {
  const [version, setVersion] = useState(0)
  const request = `${path}#${version}`
  // `done` names the request this answer belongs to; loading = the current request hasn't answered yet.
  const [state, setState] = useState({ data: null, error: null, done: null })

  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    api(path, { signal: controller.signal })
      .then((data) => setState({ data, error: null, done: request }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState((s) => ({ ...s, error, done: request }))
      })
    return () => controller.abort()
  }, [path, request])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const setData = useCallback((update) => setState((s) => ({ ...s, data: typeof update === 'function' ? update(s.data) : update })), [])
  const loading = Boolean(path) && state.done !== request
  return { data: state.data, error: loading ? null : state.error, loading, reload, setData }
}
