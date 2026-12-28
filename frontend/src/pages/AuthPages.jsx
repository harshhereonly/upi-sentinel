import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Shield } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useServerStatus } from '../context/ServerStatusContext'
import { errorMessage } from '../api/client'
import { Button, Field, Input, Notice } from '../components/ui'

const HIGHLIGHTS = [
  ['Hybrid risk score', 'Six behavioural rules, a machine-learning model and an anomaly detector combined into one 0–100 score.'],
  ['Reasons, not just scores', 'Every payment shows which rules fired and which inputs moved the model.'],
  ['Predicted is not confirmed', 'Only an analyst closing a case can mark a payment as fraud.'],
  ['Safe when the model is down', 'Payments are scored by rules and held for review, never silently passed.'],
]

function Intro() {
  return (
    <section className="order-2 max-w-xl lg:order-1">
      <h2 className="text-2xl font-semibold leading-snug text-white lg:text-3xl">Spot risky payments, see why, and investigate them.</h2>
      <p className="mt-3 text-sm leading-relaxed text-slate-400">A portfolio project that scores simulated UPI-style payments for fraud risk. All data is synthetic, and it is not connected to NPCI, any bank or live UPI.</p>
      <img src="/preview-dashboard.png" width="1440" height="900" alt="Risk dashboard with totals, activity and open alerts" className="mt-6 h-auto w-full rounded-xl border border-slate-800" />
      <dl className="mt-6 grid gap-4 sm:grid-cols-2">
        {HIGHLIGHTS.map(([t, d]) => <div key={t}><dt className="text-sm font-medium text-slate-200">{t}</dt><dd className="mt-1 text-xs leading-relaxed text-slate-500">{d}</dd></div>)}
      </dl>
    </section>
  )
}

function ServerStatus() {
  const { ready, seconds } = useServerStatus()
  if (ready || seconds < 2) return null
  return (
    <div role="status" className="mb-4 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
      <span className="mt-1.5 h-2 w-2 shrink-0 animate-pulse rounded-full bg-amber-400" />
      <div><p className="text-amber-200">Waking up the demo server… {seconds}s</p><p className="mt-0.5 text-xs text-slate-400">It sleeps when nobody is visiting and can take a couple of minutes. You can fill in the form now.</p></div>
    </div>
  )
}

function Submit({ busy, children }) {
  const { ready } = useServerStatus()
  return <Button type="submit" className="w-full" loading={busy} disabled={busy || !ready}>{ready ? children : 'Waiting for the server…'}</Button>
}

function Shell({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-full items-center justify-center gap-10 bg-[radial-gradient(ellipse_at_top,_#0c4a6e33,_transparent_60%)] p-6 lg:grid-cols-[minmax(0,36rem)_24rem] lg:gap-16">
      <Intro />
      <div className="order-1 mx-auto w-full max-w-sm lg:order-2">
        <div className="mb-6 flex items-center gap-2.5">
          <div className="rounded-lg bg-sky-500/15 p-2"><Shield className="h-6 w-6 text-sky-400" /></div>
          <div>
            <p className="font-semibold text-white">UPI Sentinel</p>
            <p className="text-xs text-slate-500">Transaction risk &amp; fraud detection · demo</p>
          </div>
        </div>
        <ServerStatus />
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-2xl">
          <h1 className="text-lg font-semibold text-white">{title}</h1>
          <p className="mb-5 mt-1 text-sm text-slate-400">{subtitle}</p>
          {children}
        </div>
        <p className="mt-4 text-center text-sm text-slate-500">{footer}</p>
        <p className="mt-6 text-center text-[11px] text-slate-600">Simulated environment. Never enter real UPI PINs, OTPs or bank credentials.</p>
      </div>
    </div>
  )
}

export function Login() {
  const { user, login } = useAuth()
  const nav = useNavigate()
  const from = useLocation().state?.from?.pathname || '/'
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  if (user) return <Navigate to={from} replace />

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await login(form); nav(from, { replace: true }) } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <Shell title="Sign in" subtitle="Analyst and admin access" footer={<>No account? <Link className="text-sky-400 hover:underline" to="/register">Register as analyst</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="Email"><Input type="email" autoComplete="username" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Password"><Input type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <Submit busy={busy}>Sign in</Submit>
      </form>
    </Shell>
  )
}

export function Register() {
  const { user, register } = useAuth()
  const nav = useNavigate()
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  if (user) return <Navigate to="/" replace />

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await register(form); nav('/', { replace: true }) } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  return (
    <Shell title="Create analyst account" subtitle="New accounts get the ANALYST role. Admins are assigned by an existing admin."
      footer={<>Already registered? <Link className="text-sky-400 hover:underline" to="/login">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="Full name"><Input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Email"><Input type="email" autoComplete="username" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Password" hint="At least 10 characters, with a letter and a digit.">
          <Input type="password" autoComplete="new-password" required minLength={10} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <Submit busy={busy}>Create account</Submit>
      </form>
    </Shell>
  )
}
