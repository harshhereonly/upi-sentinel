import { Loader2, AlertTriangle, Inbox, ChevronLeft, ChevronRight } from 'lucide-react'

export const cx = (...c) => c.filter(Boolean).join(' ')

export function Card({ title, subtitle, action, children, className, bodyClass }) {
  return (
    <section className={cx('rounded-xl border border-slate-800 bg-slate-900/60', className)}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={cx('p-5', bodyClass)}>{children}</div>
    </section>
  )
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold text-white">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

const BTN = {
  primary: 'bg-sky-600 text-white hover:bg-sky-500 disabled:bg-sky-900 disabled:text-sky-300/50',
  secondary: 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700',
  danger: 'bg-rose-600 text-white hover:bg-rose-500',
  ghost: 'text-slate-300 hover:bg-slate-800',
}
export function Button({ variant = 'primary', loading, className, children, ...props }) {
  return (
    <button {...props} disabled={props.disabled || loading}
      className={cx('inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition disabled:cursor-not-allowed', BTN[variant], className)}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  )
}

const field = 'rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500'
export function Field({ label, hint, children }) {
  return (
    <label className="block">
      {label && <span className="mb-1 block text-xs font-medium text-slate-400">{label}</span>}
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}
// Full width unless the caller sets its own width (w-32, w-64, …).
const sized = (className) => cx(field, !/(^|\s)w-/.test(className || '') && 'w-full', className)
export const Input = ({ className, ...p }) => <input {...p} className={sized(className)} />
export const Textarea = ({ className, ...p }) => <textarea {...p} className={cx(sized(className), 'min-h-20')} />
export function Select({ options, className, placeholder, ...p }) {
  return (
    <select {...p} className={sized(className)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
  )
}

const RISK = {
  LOW: 'bg-emerald-500/10 text-emerald-400 ring-emerald-500/30',
  MEDIUM: 'bg-amber-500/10 text-amber-400 ring-amber-500/30',
  HIGH: 'bg-orange-500/10 text-orange-400 ring-orange-500/30',
  CRITICAL: 'bg-rose-500/15 text-rose-400 ring-rose-500/40',
}
const STATUS = {
  OPEN: 'bg-sky-500/10 text-sky-300 ring-sky-500/30', ACKNOWLEDGED: 'bg-violet-500/10 text-violet-300 ring-violet-500/30',
  ESCALATED: 'bg-orange-500/10 text-orange-300 ring-orange-500/30', RESOLVED: 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30',
  DISMISSED: 'bg-slate-500/10 text-slate-400 ring-slate-500/30', IN_PROGRESS: 'bg-violet-500/10 text-violet-300 ring-violet-500/30',
  PENDING_REVIEW: 'bg-amber-500/10 text-amber-300 ring-amber-500/30', CLOSED: 'bg-slate-500/10 text-slate-400 ring-slate-500/30',
  CONFIRMED_FRAUD: 'bg-rose-500/15 text-rose-300 ring-rose-500/40', LEGITIMATE: 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30',
  FALSE_POSITIVE: 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30', INCONCLUSIVE: 'bg-slate-500/10 text-slate-300 ring-slate-500/30',
  UNKNOWN: 'bg-slate-500/10 text-slate-400 ring-slate-500/30', UNAVAILABLE: 'bg-rose-500/10 text-rose-300 ring-rose-500/30',
  OK: 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30', ADMIN: 'bg-sky-500/10 text-sky-300 ring-sky-500/30',
  ANALYST: 'bg-slate-500/10 text-slate-300 ring-slate-500/30',
}
export function Badge({ value, kind = 'status', className }) {
  if (!value) return <span className="text-slate-600">—</span>
  const tone = (kind === 'risk' ? RISK : STATUS)[value] || STATUS.UNKNOWN
  return <span className={cx('inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset', tone, className)}>{value.replace(/_/g, ' ')}</span>
}

export function RiskScore({ score, level }) {
  if (score == null) return <span className="text-slate-600">—</span>
  const color = { LOW: 'bg-emerald-500', MEDIUM: 'bg-amber-500', HIGH: 'bg-orange-500', CRITICAL: 'bg-rose-500' }[level] || 'bg-slate-500'
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-800"><div className={cx('h-full', color)} style={{ width: `${Math.min(100, score)}%` }} /></div>
      <span className="w-9 text-xs tabular-nums text-slate-300">{score.toFixed(0)}</span>
    </div>
  )
}

export function KpiCard({ label, value, hint, icon: Icon, tone = 'sky' }) {
  const tones = { sky: 'text-sky-400 bg-sky-500/10', rose: 'text-rose-400 bg-rose-500/10', amber: 'text-amber-400 bg-amber-500/10', emerald: 'text-emerald-400 bg-emerald-500/10', violet: 'text-violet-400 bg-violet-500/10' }
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
        {Icon && <span className={cx('rounded-lg p-1.5', tones[tone])}><Icon className="h-4 w-4" /></span>}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-white">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

export const Spinner = ({ label = 'Loading…' }) => (
  <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />{label}</div>
)
export const ErrorState = ({ message, onRetry }) => (
  <div className="flex flex-col items-center gap-3 py-10 text-center">
    <AlertTriangle className="h-6 w-6 text-rose-400" />
    <p className="text-sm text-rose-300">{message}</p>
    {onRetry && <Button variant="secondary" onClick={() => onRetry()}>Retry</Button>}
  </div>
)
export const EmptyState = ({ message = 'Nothing here yet', children }) => (
  <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-slate-500"><Inbox className="h-6 w-6" />{message}{children}</div>
)

/** Wraps loading / error / empty handling for data blocks. */
export function DataState({ loading, error, onRetry, empty, emptyMessage, children }) {
  if (loading) return <Spinner />
  if (error) return <ErrorState message={error} onRetry={onRetry} />
  if (empty) return <EmptyState message={emptyMessage} />
  return children
}

export function Table({ columns, rows, onRowClick, rowKey = '_id' }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-800 text-xs uppercase tracking-wide text-slate-500">
            {columns.map((c) => <th key={c.key} className={cx('px-4 py-2.5 font-medium', c.className)}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/70">
          {rows.map((r) => (
            <tr key={r[rowKey]} onClick={onRowClick && (() => onRowClick(r))} className={cx('text-slate-300', onRowClick && 'cursor-pointer hover:bg-slate-800/40')}>
              {columns.map((c) => <td key={c.key} className={cx('px-4 py-2.5 align-middle', c.className)}>{c.render ? c.render(r) : r[c.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Pagination({ meta, onPage }) {
  if (!meta || meta.totalPages <= 1) return null
  return (
    <div className="flex items-center justify-between border-t border-slate-800 px-4 py-3 text-xs text-slate-400">
      <span>Page {meta.page} of {meta.totalPages} · {meta.total.toLocaleString('en-IN')} results</span>
      <div className="flex gap-1">
        <Button variant="ghost" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
        <Button variant="ghost" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}><ChevronRight className="h-4 w-4" /></Button>
      </div>
    </div>
  )
}

export function Notice({ tone = 'info', children }) {
  const t = { info: 'border-sky-500/30 bg-sky-500/5 text-sky-200', warn: 'border-amber-500/30 bg-amber-500/5 text-amber-200', error: 'border-rose-500/30 bg-rose-500/5 text-rose-200', ok: 'border-emerald-500/30 bg-emerald-500/5 text-emerald-200' }
  return <div className={cx('rounded-lg border px-4 py-3 text-sm', t[tone])}>{children}</div>
}

export function Stat({ label, children }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-200">{children}</dd>
    </div>
  )
}
