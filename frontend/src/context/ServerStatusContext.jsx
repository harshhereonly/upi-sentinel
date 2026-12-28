import { createContext, useContext, useEffect, useState } from 'react'
import api from '../api/client'

const ServerStatusContext = createContext({ ready: true, seconds: 0 })

/** Free hosting puts the backend to sleep. Ask for /health on load (which also wakes it) and keep asking until it answers. */
export function ServerStatusProvider({ children }) {
  const [ready, setReady] = useState(false)
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    if (ready) return undefined
    let stopped = false
    let retry
    const started = Date.now()
    const clock = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000)
    const check = async () => {
      try {
        const res = await api.get('/health', { timeout: 20000 })
        // While waking, a host may answer with its own HTML page, so check that the reply is really ours.
        if (res.data?.success === true) { if (!stopped) setReady(true); return }
      } catch { /* still starting */ }
      if (!stopped) retry = setTimeout(check, 3000)
    }
    check()
    return () => { stopped = true; clearInterval(clock); clearTimeout(retry) }
  }, [ready])

  return <ServerStatusContext.Provider value={{ ready, seconds }}>{children}</ServerStatusContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useServerStatus = () => useContext(ServerStatusContext)
