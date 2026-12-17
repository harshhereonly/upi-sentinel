import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import {
  LayoutDashboard, Share2, ArrowLeftRight, ShieldAlert, Bell, FolderSearch, BrainCircuit, Users, Settings, PlayCircle, LogOut, Menu, X, Shield,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useSocket } from '../../context/SocketContext'
import Toasts from './Toasts'
import { cx } from '../ui'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/alerts', label: 'Alerts', icon: Bell },
  { to: '/cases', label: 'Investigations', icon: FolderSearch },
  { to: '/fraud-analysis', label: 'Fraud Analysis', icon: ShieldAlert },
  { to: '/network', label: 'Network Analysis', icon: Share2 },
  { to: '/models', label: 'Model Analytics', icon: BrainCircuit },
  { to: '/simulator', label: 'Simulator', icon: PlayCircle },
  { to: '/users', label: 'Users', icon: Users, admin: true },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export default function AppLayout() {
  const { user, logout, isAdmin } = useAuth()
  const [open, setOpen] = useState(false)
  const { connected } = useSocket()

  const nav = (
    <nav className="flex flex-col gap-0.5 px-3">
      {NAV.filter((n) => !n.admin || isAdmin).map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)}
          className={({ isActive }) => cx('flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition',
            isActive ? 'bg-sky-500/10 text-sky-300' : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200')}>
          <Icon className="h-4 w-4" />{label}
        </NavLink>
      ))}
    </nav>
  )

  const brand = (
    <div className="flex items-center gap-2.5 px-6 py-5">
      <div className="rounded-lg bg-sky-500/15 p-1.5"><Shield className="h-5 w-5 text-sky-400" /></div>
      <div>
        <p className="text-sm font-semibold tracking-tight text-white">UPI Sentinel</p>
        <p className="text-[10px] uppercase tracking-widest text-slate-500">Risk platform · demo</p>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-full">
      <aside className="hidden w-60 shrink-0 border-r border-slate-800 bg-slate-950 lg:flex lg:flex-col">
        {brand}{nav}
        <p className="mt-auto px-6 py-4 text-[11px] leading-relaxed text-slate-600">Simulated data only. Not connected to NPCI, banks or live UPI.</p>
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-slate-800 bg-slate-950">{brand}{nav}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-800 bg-slate-950/80 px-4 backdrop-blur lg:px-8">
          <button className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 lg:hidden" onClick={() => setOpen(!open)} aria-label="Toggle menu">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <div className="flex items-center gap-3">
            <span className="hidden rounded-md border border-amber-500/30 bg-amber-500/5 px-2 py-0.5 text-[11px] font-medium text-amber-300 sm:inline">SYNTHETIC DATA</span>
            <span className={cx('flex items-center gap-1.5 text-[11px]', connected ? 'text-emerald-400' : 'text-slate-500')} title={connected ? 'Receiving live updates' : 'Live updates disconnected'}>
              <span className={cx('h-2 w-2 rounded-full', connected ? 'animate-pulse bg-emerald-400' : 'bg-slate-600')} />{connected ? 'LIVE' : 'OFFLINE'}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm text-slate-200">{user?.name}</p>
              <p className="text-[11px] text-slate-500">{user?.role}</p>
            </div>
            <button onClick={logout} className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-200" title="Log out" aria-label="Log out">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 lg:p-8"><Outlet /></main>
        <Toasts />
      </div>
    </div>
  )
}
