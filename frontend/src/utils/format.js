// Masks the local part of a VPA: "rahul.sharma@simbank" -> "ra******ma@simbank".
export function maskVpa(vpa) {
  if (!vpa) return '—'
  const [name, bank] = vpa.split('@')
  if (name.length <= 4) return `${name[0]}***@${bank}`
  return `${name.slice(0, 2)}${'*'.repeat(Math.min(name.length - 4, 6))}${name.slice(-2)}@${bank}`
}

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 })
const inrCompact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 })
export const formatINR = (n, compact = false) => (n == null ? '—' : (compact ? inrCompact : inr).format(n))
export const formatNum = (n) => (n == null ? '—' : new Intl.NumberFormat('en-IN').format(n))
export const formatPct = (x, d = 1) => (x == null ? '—' : `${(x * 100).toFixed(d)}%`)

export function formatDate(d, withTime = true) {
  if (!d) return '—'
  return new Date(d).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric',
    ...(withTime && { hour: '2-digit', minute: '2-digit' }),
  })
}

export function timeAgo(d) {
  const s = Math.round((Date.now() - new Date(d)) / 1000)
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.round(s / 60)}m ago`
  if (s < 86400) return `${Math.round(s / 3600)}h ago`
  return `${Math.round(s / 86400)}d ago`
}

export const RISK_COLORS = { LOW: '#10b981', MEDIUM: '#f59e0b', HIGH: '#f97316', CRITICAL: '#e11d48' }
export const FEATURE_LABELS = {
  log_amount: 'Amount (log)', hour_of_day: 'Hour of day', sender_prev_txn_count: 'Sender past txns',
  sender_prev_mean_amount_log: 'Sender usual amount', amount_to_sender_mean: 'Amount vs sender average',
  hours_since_sender_last_txn: 'Hours since sender last txn', is_new_receiver_for_sender: 'New receiver',
  receiver_prev_in_count: 'Receiver past incoming', receiver_prev_in_amount_log: 'Receiver past inflow',
  type_TRANSFER: 'Type: transfer', type_CASH_OUT: 'Type: cash-out', type_PAYMENT: 'Type: payment',
  type_CASH_IN: 'Type: cash-in', type_DEBIT: 'Type: debit',
}
export const featureLabel = (f) => FEATURE_LABELS[f] || f
