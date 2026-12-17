import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../api/client'

/** Runs an async loader when deps change. Returns { data, error, loading, reload }. */
export default function useApi(loader, deps = []) {
  const [state, setState] = useState({ data: null, meta: null, error: null, loading: true })
  const seq = useRef(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(loader, deps)

  const reload = useCallback(async ({ silent = false } = {}) => {
    const id = ++seq.current
    if (!silent) setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const res = await run()
      if (id === seq.current) setState({ data: res.data, meta: res.meta ?? null, error: null, loading: false })
    } catch (err) {
      if (id === seq.current) setState((s) => ({ ...s, error: errorMessage(err), loading: false }))
    }
  }, [run])

  useEffect(() => { reload() }, [reload])
  return { ...state, reload }
}
