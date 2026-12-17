import { formatDate } from '../../utils/format'

/** Notes + history merged into one chronological audit trail. */
export default function Timeline({ notes = [], history = [] }) {
  const items = [
    ...notes.map((n) => ({ at: n.createdAt, who: n.author?.name, text: n.text, note: true })),
    ...history.filter((h) => h.action !== 'NOTE_ADDED').map((h) => ({
      at: h.at, who: h.by?.name || 'system',
      text: `${h.action.replace(/_/g, ' ').toLowerCase()}${h.from != null && typeof h.from === 'string' ? ` from ${h.from}` : ''}${h.to != null && typeof h.to === 'string' && h.to.length < 30 ? ` → ${h.to}` : ''}`,
    })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at))
  if (!items.length) return <p className="text-sm text-slate-500">No activity yet.</p>
  return (
    <ol className="space-y-3">
      {items.map((i, idx) => (
        <li key={idx} className="flex gap-3">
          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i.note ? 'bg-sky-400' : 'bg-slate-600'}`} />
          <div>
            <p className={`text-sm ${i.note ? 'text-slate-200' : 'text-slate-400'}`}>{i.text}</p>
            <p className="text-xs text-slate-600">{i.who} · {formatDate(i.at)}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}
