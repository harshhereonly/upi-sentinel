import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { FolderPlus, X } from 'lucide-react'
import useApi from '../hooks/useApi'
import { useLiveRefresh } from '../context/SocketContext'
import { alertApi, caseApi, userApi } from '../api/endpoints'
import { errorMessage } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { Badge, Button, Card, DataState, Field, Input, Notice, PageHeader, Pagination, Select, Stat, Table, Textarea } from '../components/ui'
import Timeline from '../components/ui/Timeline'
import { formatDate, formatINR, maskVpa, timeAgo } from '../utils/format'

const NEXT = { OPEN: ['ACKNOWLEDGED', 'ESCALATED', 'RESOLVED', 'DISMISSED'], ACKNOWLEDGED: ['ESCALATED', 'RESOLVED', 'DISMISSED'], ESCALATED: ['RESOLVED', 'DISMISSED'], RESOLVED: [], DISMISSED: [] }

export default function Alerts() {
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const status = params.get('status') ?? 'OPEN,ACKNOWLEDGED,ESCALATED'
  const severity = params.get('severity') || ''
  const assignedTo = params.get('assignedTo') || ''
  const page = Number(params.get('page') || 1)
  const focus = params.get('focus')
  const [selected, setSelected] = useState([])
  const [caseForm, setCaseForm] = useState(null)
  const [msg, setMsg] = useState(null)

  const list = useApi(() => alertApi.list(Object.fromEntries(Object.entries({ status, severity, assignedTo, page, limit: 20 }).filter(([, v]) => v))), [status, severity, assignedTo, page])
  const users = useApi(() => userApi.assignable(), [])
  useLiveRefresh(['alert:new', 'alert:updated', 'case:updated'], () => list.reload({ silent: true }))
  const setParam = (k, v) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); if (k !== 'page' && k !== 'focus') p.delete('page'); setParams(p) }
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  const createCase = async () => {
    try {
      const r = await caseApi.create({ title: caseForm.title, alertIds: selected, priority: caseForm.priority, ...(caseForm.assignedTo && { assignedTo: caseForm.assignedTo }) })
      nav(`/cases/${r.data._id}`)
    } catch (err) { setMsg({ tone: 'error', text: errorMessage(err) }) }
  }

  return (
    <>
      <PageHeader title="Alerts" subtitle="Raised automatically for HIGH/CRITICAL transactions and for anything scored without the ML model."
        actions={selected.length > 0 && <Button onClick={() => setCaseForm({ title: '', priority: 'HIGH', assignedTo: '' })}><FolderPlus className="h-4 w-4" />Open case ({selected.length})</Button>} />
      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}

      {caseForm && (
        <Card className="mb-6" title={`New investigation case from ${selected.length} alert(s)`} action={<button onClick={() => setCaseForm(null)} className="text-slate-500 hover:text-slate-300"><X className="h-4 w-4" /></button>}>
          <div className="grid gap-3 md:grid-cols-4">
            <div className="md:col-span-2"><Field label="Title"><Input value={caseForm.title} onChange={(e) => setCaseForm({ ...caseForm, title: e.target.value })} placeholder="e.g. Suspected mule account" /></Field></div>
            <Field label="Priority"><Select value={caseForm.priority} onChange={(e) => setCaseForm({ ...caseForm, priority: e.target.value })} options={['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']} /></Field>
            <Field label="Assign to"><Select value={caseForm.assignedTo} onChange={(e) => setCaseForm({ ...caseForm, assignedTo: e.target.value })} placeholder="Unassigned" options={(users.data || []).map((u) => ({ value: u._id, label: u.name }))} /></Field>
          </div>
          <Button className="mt-4" disabled={caseForm.title.trim().length < 3} onClick={createCase}>Create case</Button>
        </Card>
      )}

      <div className="mb-4 flex flex-wrap gap-3">
        <Select className="w-56" value={status} onChange={(e) => setParam('status', e.target.value)} options={[
          { value: 'OPEN,ACKNOWLEDGED,ESCALATED', label: 'Active (open/ack/escalated)' }, { value: 'OPEN', label: 'Open' }, { value: 'ACKNOWLEDGED', label: 'Acknowledged' },
          { value: 'ESCALATED', label: 'Escalated' }, { value: 'RESOLVED,DISMISSED', label: 'Closed' }]} placeholder="All statuses" />
        <Select className="w-40" value={severity} onChange={(e) => setParam('severity', e.target.value)} placeholder="Any severity" options={['CRITICAL', 'HIGH', 'MEDIUM', { value: 'HIGH,CRITICAL', label: 'HIGH + CRITICAL' }]} />
        <Select className="w-40" value={assignedTo} onChange={(e) => setParam('assignedTo', e.target.value)} placeholder="Anyone" options={[{ value: 'me', label: 'Assigned to me' }, { value: 'unassigned', label: 'Unassigned' }]} />
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className={focus ? 'xl:col-span-3' : 'xl:col-span-5'} bodyClass="p-0">
          <DataState loading={list.loading} error={list.error} onRetry={list.reload} empty={!list.data?.length} emptyMessage="No alerts match">
            <Table rows={list.data || []} onRowClick={(a) => setParam('focus', a._id)} columns={[
              { key: 'sel', label: '', render: (a) => (!a.case ? <input type="checkbox" className="accent-sky-500" checked={selected.includes(a._id)} onClick={(e) => e.stopPropagation()} onChange={() => toggle(a._id)} /> : null) },
              { key: 'sev', label: 'Severity', render: (a) => <Badge kind="risk" value={a.severity} /> },
              { key: 'type', label: 'Type', render: (a) => <span className="text-xs">{a.type === 'HIGH_RISK' ? 'High risk' : 'ML unavailable'}</span> },
              { key: 'txn', label: 'Transaction', render: (a) => <span className="font-mono text-xs text-slate-400">{a.transaction?.txnRef}</span> },
              { key: 'amt', label: 'Amount', className: 'text-right tabular-nums', render: (a) => formatINR(a.transaction?.amountPaise / 100) },
              { key: 'status', label: 'Status', render: (a) => <Badge value={a.status} /> },
              { key: 'who', label: 'Assignee', render: (a) => <span className="text-xs text-slate-400">{a.assignedTo?.name || '—'}</span> },
              { key: 'case', label: 'Case', render: (a) => (a.case ? <span className="text-xs text-violet-300">linked</span> : null) },
              { key: 'age', label: 'Age', render: (a) => <span className="text-xs text-slate-500">{timeAgo(a.createdAt)}</span> },
            ]} />
            <Pagination meta={list.meta} onPage={(p) => setParam('page', String(p))} />
          </DataState>
        </Card>
        {focus && <AlertPanel key={focus} id={focus} users={users.data || []} onClose={() => setParam('focus', '')} onChanged={() => list.reload({ silent: true })} />}
      </div>
    </>
  )
}

function AlertPanel({ id, users, onClose, onChanged }) {
  const { user } = useAuth()
  const res = useApi(() => alertApi.get(id), [id])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  useEffect(() => setError(null), [id])
  const a = res.data
  const t = a?.transaction

  const patch = async (body) => {
    setBusy(true); setError(null)
    try { await alertApi.update(id, body); await res.reload({ silent: true }); onChanged(); setNote('') } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  const nextStates = a ? [...NEXT[a.status], ...(user.role === 'ADMIN' && ['RESOLVED', 'DISMISSED'].includes(a.status) ? ['OPEN'] : [])] : []

  return (
    <Card className="xl:col-span-2" title="Alert detail" action={<button onClick={onClose} className="text-slate-500 hover:text-slate-300" aria-label="Close"><X className="h-4 w-4" /></button>}>
      <DataState loading={res.loading} error={res.error} onRetry={res.reload}>
        {a && (
          <div className="space-y-5">
            {error && <Notice tone="error">{error}</Notice>}
            <div className="flex flex-wrap items-center gap-2"><Badge kind="risk" value={a.severity} /><Badge value={a.status} />{a.case && <Link to={`/cases/${a.case._id}`} className="text-xs text-violet-300 hover:underline">{a.case.caseRef}</Link>}</div>
            <dl className="grid grid-cols-2 gap-3">
              <Stat label="Transaction"><Link className="font-mono text-xs text-sky-400 hover:underline" to={`/transactions/${t._id}`}>{t.txnRef}</Link></Stat>
              <Stat label="Amount">{formatINR(t.amountPaise / 100)}</Stat>
              <Stat label="From → To"><span className="text-xs">{maskVpa(t.senderVpa)} → {maskVpa(t.receiverVpa)}</span></Stat>
              <Stat label="Risk score">{t.assessment?.riskScore?.toFixed(0)} ({t.assessment?.mlStatus})</Stat>
              <Stat label="Raised">{formatDate(a.createdAt)}</Stat>
            </dl>
            {t.assessment?.triggeredRules?.length > 0 && (
              <div><p className="mb-1 text-xs text-slate-500">Rules</p>{t.assessment.triggeredRules.map((r) => <p key={r.code} className="text-xs text-amber-300">• {r.reason}</p>)}</div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Status">
                <Select value="" disabled={busy || !nextStates.length} onChange={(e) => e.target.value && patch({ status: e.target.value })} placeholder={nextStates.length ? 'Change to…' : 'Final state'} options={nextStates} />
              </Field>
              <Field label="Assignee">
                <Select value={a.assignedTo?._id || ''} disabled={busy} onChange={(e) => patch({ assignedTo: e.target.value || null })} placeholder="Unassigned" options={users.map((u) => ({ value: u._id, label: u.name }))} />
              </Field>
            </div>
            <div>
              <Textarea placeholder="Add an investigation note…" value={note} onChange={(e) => setNote(e.target.value)} />
              <Button className="mt-2" variant="secondary" disabled={!note.trim()} loading={busy} onClick={() => patch({ note: note.trim() })}>Add note</Button>
            </div>
            <div><p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">History</p><Timeline notes={a.notes} history={a.history} /></div>
          </div>
        )}
      </DataState>
    </Card>
  )
}
