import { useEffect, useState } from 'react'
import api from './api/client'

// Phase 2 placeholder screen: proves frontend → backend → MongoDB wiring. Replaced in Phase 6.
export default function App() {
  const [health, setHealth] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    api.get('/health')
      .then((res) => setHealth(res.data.data))
      .catch((err) => setError(err.response?.data?.data?.db ?? err.message))
  }, [])

  return (
    <main className="flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-xl">
        <h1 className="text-2xl font-semibold text-white">UPI Sentinel</h1>
        <p className="mt-1 text-sm text-slate-400">Simulated transaction risk platform · environment check</p>
        <div className="mt-6 rounded-lg bg-slate-950 p-4 text-sm">
          {health && <p className="text-emerald-400">Backend OK · DB {health.db}</p>}
          {error && <p className="text-rose-400">Backend unreachable: {error}</p>}
          {!health && !error && <p className="text-slate-500">Checking…</p>}
        </div>
      </div>
    </main>
  )
}
