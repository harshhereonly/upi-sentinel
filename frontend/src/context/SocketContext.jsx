import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { useAuth } from './AuthContext'

const SocketContext = createContext({ connected: false, subscribe: () => () => {}, toasts: [], dismiss: () => {} })

/** One authenticated socket per signed-in session. Pages subscribe to events; new alerts also raise a toast. */
export function SocketProvider({ children }) {
  const { user } = useAuth()
  const [connected, setConnected] = useState(false)
  const [toasts, setToasts] = useState([])
  const socketRef = useRef(null)
  const listeners = useRef(new Map())

  useEffect(() => {
    if (!user) return undefined
    const socket = io(import.meta.env.VITE_API_BASE_URL || '/', { auth: { token: localStorage.getItem('token') }, transports: ['websocket', 'polling'] })
    socketRef.current = socket
    socket.on('connect', () => setConnected(true))
    socket.on('disconnect', () => setConnected(false))
    socket.on('connect_error', () => setConnected(false))
    for (const evt of ['transaction:new', 'alert:new', 'alert:updated', 'case:updated']) {
      socket.on(evt, (payload) => (listeners.current.get(evt) || new Set()).forEach((fn) => fn(payload)))
    }
    socket.on('alert:new', (a) => {
      const id = `${a._id}-${Date.now()}`
      setToasts((t) => [...t.slice(-3), { id, alert: a }])
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000)
    })
    return () => { socket.disconnect(); socketRef.current = null; setConnected(false) }
  }, [user])

  const subscribe = (evt, fn) => {
    if (!listeners.current.has(evt)) listeners.current.set(evt, new Set())
    listeners.current.get(evt).add(fn)
    return () => listeners.current.get(evt).delete(fn)
  }
  const dismiss = (id) => setToasts((t) => t.filter((x) => x.id !== id))

  return <SocketContext.Provider value={{ connected, subscribe, toasts, dismiss }}>{children}</SocketContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useSocket = () => useContext(SocketContext)

/**
 * Calls `onEvent` for each listed event, throttled so a burst of 100 simulated transactions
 * causes a handful of refreshes, not 100.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useLiveRefresh(events, onEvent, waitMs = 1500) {
  const { subscribe } = useSocket()
  const fnRef = useRef(onEvent)
  fnRef.current = onEvent
  useEffect(() => {
    let timer = null
    const fire = () => {
      if (timer) return
      timer = setTimeout(() => { timer = null; fnRef.current() }, waitMs)
    }
    const offs = events.map((e) => subscribe(e, fire))
    return () => { offs.forEach((off) => off()); clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events.join(','), waitMs])
}
