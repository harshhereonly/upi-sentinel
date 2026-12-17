import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Search, RotateCcw } from 'lucide-react'
import useApi from '../hooks/useApi'
import { useLiveRefresh } from '../context/SocketContext'
import { txnApi } from '../api/endpoints'
import { Badge, Button, Card, DataState, Input, PageHeader, Pagination, RiskScore, Select, Table } from '../components/ui'
import { formatDate, formatINR, maskVpa } from '../utils/format'

const FILTER_KEYS = ['q', 'riskLevel', 'type', 'mlStatus', 'outcome', 'from', 'to', 'minAmount', 'maxAmount', 'sort', 'page']

export default function Transactions() {
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const query = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) || '']))
  const [draft, setDraft] = useState(query)

  const apiParams = Object.fromEntries(Object.entries({ ...query, limit: 20, sort: query.sort || '-initiatedAt', page: query.page || 1 })
    .filter(([, v]) => v !== '')
    .map(([k, v]) => [k, k === 'from' || k === 'to' ? new Date(v).toISOString() : v]))
  const res = useApi(() => txnApi.list(apiParams), [params.toString()])

  // Only the first page of the default sort auto-refreshes, so a list being read never jumps.
  useLiveRefresh(['transaction:new'], () => { if (!query.page || query.page === '1') res.reload({ silent: true }) })
  const apply = (next) => setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v !== '' && v != null)))
  const set = (k) => (e) => setDraft({ ...draft, [k]: e.target.value })

  return (
    <>
      <PageHeader title="Transaction monitoring" subtitle="Search, filter and inspect every assessed transaction. VPAs are masked." />
      <Card className="mb-6">
        <form className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8" onSubmit={(e) => { e.preventDefault(); apply({ ...draft, page: '' }) }}>
          <div className="col-span-2"><Input placeholder="Txn ref or VPA prefix" value={draft.q} onChange={set('q')} /></div>
          <Select value={draft.riskLevel} onChange={set('riskLevel')} placeholder="Any risk" options={['LOW', 'MEDIUM', 'HIGH', 'CRITICAL', { value: 'HIGH,CRITICAL', label: 'Flagged (H+C)' }]} />
          <Select value={draft.type} onChange={set('type')} placeholder="Any type" options={['P2P', 'P2M', 'CASH_OUT', 'CASH_IN']} />
          <Select value={draft.outcome} onChange={set('outcome')} placeholder="Any outcome" options={['UNKNOWN', 'CONFIRMED_FRAUD', 'LEGITIMATE']} />
          <Select value={draft.mlStatus} onChange={set('mlStatus')} placeholder="Any ML status" options={['OK', 'UNAVAILABLE']} />
          <Input type="number" min="0" placeholder="Min ₹" value={draft.minAmount} onChange={set('minAmount')} />
          <Input type="number" min="0" placeholder="Max ₹" value={draft.maxAmount} onChange={set('maxAmount')} />
          <Input type="datetime-local" value={draft.from} onChange={set('from')} title="From" />
          <Input type="datetime-local" value={draft.to} onChange={set('to')} title="To" />
          <Select value={draft.sort} onChange={set('sort')} options={[
            { value: '-initiatedAt', label: 'Newest first' }, { value: 'initiatedAt', label: 'Oldest first' },
            { value: '-riskScore', label: 'Highest risk' }, { value: '-amount', label: 'Largest amount' }, { value: 'amount', label: 'Smallest amount' }]} />
          <div className="col-span-2 flex gap-2">
            <Button type="submit" className="flex-1"><Search className="h-4 w-4" />Apply</Button>
            <Button type="button" variant="secondary" onClick={() => { setDraft(Object.fromEntries(FILTER_KEYS.map((k) => [k, '']))); setParams({}) }}><RotateCcw className="h-4 w-4" /></Button>
          </div>
        </form>
      </Card>

      <Card bodyClass="p-0">
        <DataState loading={res.loading} error={res.error} onRetry={res.reload} empty={!res.data?.length} emptyMessage="No transactions match these filters">
          <Table rows={res.data || []} onRowClick={(t) => nav(`/transactions/${t._id}`)} columns={[
            { key: 'ref', label: 'Reference', render: (t) => <span className="font-mono text-xs text-slate-400">{t.txnRef}</span> },
            { key: 'time', label: 'Initiated (IST)', render: (t) => <span className="text-xs">{formatDate(t.initiatedAt)}</span> },
            { key: 'from', label: 'Sender', render: (t) => <span className="text-xs">{maskVpa(t.senderVpa)}</span> },
            { key: 'to', label: 'Receiver', render: (t) => <span className="text-xs">{maskVpa(t.receiverVpa)}</span> },
            { key: 'type', label: 'Type', render: (t) => <span className="text-xs text-slate-400">{t.type}</span> },
            { key: 'amount', label: 'Amount', className: 'text-right tabular-nums', render: (t) => formatINR(t.amount) },
            { key: 'score', label: 'Risk score', render: (t) => <RiskScore score={t.assessment?.riskScore} level={t.assessment?.riskLevel} /> },
            { key: 'level', label: 'Level', render: (t) => <Badge kind="risk" value={t.assessment?.riskLevel} /> },
            { key: 'ml', label: 'ML', render: (t) => <Badge value={t.assessment?.mlStatus} /> },
            { key: 'outcome', label: 'Outcome', render: (t) => (t.label?.outcome && t.label.outcome !== 'UNKNOWN' ? <Badge value={t.label.outcome} /> : <span className="text-xs text-slate-600">unreviewed</span>) },
          ]} />
          <Pagination meta={res.meta} onPage={(p) => apply({ ...query, page: p })} />
        </DataState>
      </Card>
    </>
  )
}
