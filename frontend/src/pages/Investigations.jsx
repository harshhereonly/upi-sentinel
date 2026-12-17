import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import useApi from '../hooks/useApi'
import { useLiveRefresh } from '../context/SocketContext'
import { caseApi, userApi } from '../api/endpoints'
import { errorMessage } from '../api/client'
import { Badge, Button, Card, DataState, Field, Notice, PageHeader, Pagination, Select, Stat, Table, Textarea } from '../components/ui'
import Timeline from '../components/ui/Timeline'
import { formatDate, formatINR, maskVpa } from '../utils/format'

export function Investigations() {
  const nav = useNavigate()
  const [status, setStatus] = useState('OPEN,IN_PROGRESS,PENDING_REVIEW')
  const [page, setPage] = useState(1)
  const res = useApi(() => caseApi.list({ ...(status && { status }), page, limit: 20 }), [status, page])
  useLiveRefresh(['case:updated'], () => res.reload({ silent: true }))
  return (
    <>
      <PageHeader title="Investigation centre" subtitle="Cases group related alerts. Closing a case records the final disposition — the only source of confirmed fraud." />
      <div className="mb-4 flex gap-3">
        <Select className="w-64" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} placeholder="All cases" options={[
          { value: 'OPEN,IN_PROGRESS,PENDING_REVIEW', label: 'Active cases' }, { value: 'OPEN', label: 'Open' }, { value: 'IN_PROGRESS', label: 'In progress' },
          { value: 'PENDING_REVIEW', label: 'Pending review' }, { value: 'CLOSED', label: 'Closed' }]} />
        <p className="self-center text-xs text-slate-500">Create a case from the <Link to="/alerts" className="text-sky-400 hover:underline">Alerts</Link> page by selecting alerts.</p>
      </div>
      <Card bodyClass="p-0">
        <DataState loading={res.loading} error={res.error} onRetry={res.reload} empty={!res.data?.length} emptyMessage="No cases">
          <Table rows={res.data || []} onRowClick={(c) => nav(`/cases/${c._id}`)} columns={[
            { key: 'ref', label: 'Case', render: (c) => <span className="font-mono text-xs text-slate-400">{c.caseRef}</span> },
            { key: 'title', label: 'Title', render: (c) => <span className="text-slate-200">{c.title}</span> },
            { key: 'prio', label: 'Priority', render: (c) => <Badge kind="risk" value={c.priority} /> },
            { key: 'status', label: 'Status', render: (c) => <Badge value={c.status} /> },
            { key: 'n', label: 'Alerts', render: (c) => c.alerts.length },
            { key: 'who', label: 'Assignee', render: (c) => <span className="text-xs">{c.assignedTo?.name || '—'}</span> },
            { key: 'disp', label: 'Disposition', render: (c) => <Badge value={c.disposition} /> },
            { key: 'created', label: 'Opened', render: (c) => <span className="text-xs text-slate-500">{formatDate(c.createdAt)}</span> },
          ]} />
          <Pagination meta={res.meta} onPage={setPage} />
        </DataState>
      </Card>
    </>
  )
}

export function CaseDetail() {
  const { id } = useParams()
  const res = useApi(() => caseApi.get(id), [id])
  const users = useApi(() => userApi.assignable(), [])
  const [form, setForm] = useState({ note: '', findings: null, disposition: '' })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const c = res.data
  const closed = c?.status === 'CLOSED'

  const patch = async (body, okText) => {
    setBusy(true); setMsg(null)
    try { await caseApi.update(id, body); await res.reload({ silent: true }); setMsg({ tone: 'ok', text: okText }); setForm({ note: '', findings: null, disposition: '' }) } catch (err) { setMsg({ tone: 'error', text: errorMessage(err) }) } finally { setBusy(false) }
  }

  return (
    <>
      <Link to="/cases" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-slate-200"><ArrowLeft className="h-4 w-4" />Investigations</Link>
      <DataState loading={res.loading} error={res.error} onRetry={res.reload}>
        {c && (
          <>
            <PageHeader title={c.title} subtitle={`${c.caseRef} · opened by ${c.createdBy?.name} on ${formatDate(c.createdAt)}`}
              actions={<><Badge kind="risk" value={c.priority} /><Badge value={c.status} />{c.disposition && <Badge value={c.disposition} />}</>} />
            {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
            <div className="grid gap-6 xl:grid-cols-3">
              <div className="space-y-6 xl:col-span-2">
                <Card title="Linked transactions" bodyClass="p-0">
                  <Table rows={c.transactions} columns={[
                    { key: 'ref', label: 'Ref', render: (t) => <Link className="font-mono text-xs text-sky-400 hover:underline" to={`/transactions/${t._id}`}>{t.txnRef}</Link> },
                    { key: 'p', label: 'From → To', render: (t) => <span className="text-xs">{maskVpa(t.senderVpa)} → {maskVpa(t.receiverVpa)}</span> },
                    { key: 'a', label: 'Amount', className: 'text-right', render: (t) => formatINR(t.amountPaise / 100) },
                    { key: 'r', label: 'Risk', render: (t) => <Badge kind="risk" value={t.assessment?.riskLevel} /> },
                    { key: 'o', label: 'Label', render: (t) => <Badge value={t.label?.outcome} /> },
                    { key: 'w', label: 'When', render: (t) => <span className="text-xs">{formatDate(t.initiatedAt)}</span> },
                  ]} />
                </Card>
                <Card title="Findings">
                  {closed ? <p className="whitespace-pre-wrap text-sm text-slate-300">{c.findings || 'No findings recorded.'}</p> : (
                    <>
                      <Textarea rows={4} value={form.findings ?? c.findings ?? ''} onChange={(e) => setForm({ ...form, findings: e.target.value })} placeholder="Summarise what the investigation found…" />
                      <Button className="mt-2" variant="secondary" loading={busy} disabled={form.findings == null} onClick={() => patch({ findings: form.findings }, 'Findings saved')}>Save findings</Button>
                    </>
                  )}
                </Card>
                <Card title="Activity">
                  <Textarea placeholder="Add a note…" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                  <Button className="mb-5 mt-2" variant="secondary" disabled={!form.note.trim()} loading={busy} onClick={() => patch({ note: form.note.trim() }, 'Note added')}>Add note</Button>
                  <Timeline notes={c.notes} history={c.history} />
                </Card>
              </div>
              <div className="space-y-6">
                <Card title="Case">
                  <dl className="space-y-3">
                    <Stat label="Assignee">
                      {closed ? (c.assignedTo?.name || '—') : (
                        <Select value={c.assignedTo?._id || ''} onChange={(e) => patch({ assignedTo: e.target.value || null }, 'Assignee updated')} placeholder="Unassigned" options={(users.data || []).map((u) => ({ value: u._id, label: u.name }))} />
                      )}
                    </Stat>
                    <Stat label="Status">
                      {closed ? `Closed ${formatDate(c.closedAt)}` : (
                        <Select value={c.status} onChange={(e) => e.target.value !== 'CLOSED' && patch({ status: e.target.value }, 'Status updated')} options={['OPEN', 'IN_PROGRESS', 'PENDING_REVIEW']} />
                      )}
                    </Stat>
                    <Stat label="Alerts">{c.alerts.map((a) => <Link key={a._id} to={`/alerts?focus=${a._id}`} className="mr-2 inline-block"><Badge kind="risk" value={a.severity} /></Link>)}</Stat>
                  </dl>
                </Card>
                {!closed && (
                  <Card title="Close case" subtitle="Writes the outcome onto every linked transaction">
                    <Field label="Final disposition">
                      <Select value={form.disposition} onChange={(e) => setForm({ ...form, disposition: e.target.value })} placeholder="Choose…" options={[
                        { value: 'CONFIRMED_FRAUD', label: 'Confirmed fraud' }, { value: 'FALSE_POSITIVE', label: 'False positive (legitimate)' }, { value: 'INCONCLUSIVE', label: 'Inconclusive' }]} />
                    </Field>
                    <Button className="mt-3 w-full" variant={form.disposition === 'CONFIRMED_FRAUD' ? 'danger' : 'primary'} disabled={!form.disposition} loading={busy}
                      onClick={() => patch({ status: 'CLOSED', disposition: form.disposition }, 'Case closed')}>Close case</Button>
                  </Card>
                )}
              </div>
            </div>
          </>
        )}
      </DataState>
    </>
  )
}
