import { Link } from 'react-router-dom'
import { BellRing, X } from 'lucide-react'
import { useSocket } from '../../context/SocketContext'
import { Badge } from '../ui'

export default function Toasts() {
  const { toasts, dismiss } = useSocket()
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2">
      {toasts.map(({ id, alert }) => (
        <div key={id} className="pointer-events-auto flex items-start gap-3 rounded-xl border border-slate-700 bg-slate-900/95 p-3 shadow-2xl backdrop-blur">
          <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-orange-400" />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-slate-100">{alert.type === 'MODEL_UNAVAILABLE' ? 'Transaction scored without ML' : 'New high-risk transaction'}</p>
            <div className="mt-1 flex items-center gap-2"><Badge kind="risk" value={alert.severity} /><Link to={`/alerts?focus=${alert._id}`} onClick={() => dismiss(id)} className="text-xs text-sky-400 hover:underline">Review</Link></div>
          </div>
          <button onClick={() => dismiss(id)} className="text-slate-500 hover:text-slate-300" aria-label="Dismiss"><X className="h-4 w-4" /></button>
        </div>
      ))}
    </div>
  )
}
