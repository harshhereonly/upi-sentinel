import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import useApi from '../hooks/useApi'
import { analyticsApi } from '../api/endpoints'
import { errorMessage } from '../api/client'
import { Button, Card, DataState, Input, KpiCard, Notice, PageHeader, Select, Stat, Table, cx } from '../components/ui'
import { formatINR, formatNum, maskVpa, timeAgo } from '../utils/format'

const riskColor = (r) => (r == null ? '#475569' : r >= 85 ? '#e11d48' : r >= 60 ? '#f97316' : r >= 30 ? '#f59e0b' : '#10b981')

/** Ego network: senders on the left, the focus account in the middle, receivers on the right. */
function EgoGraph({ data, onSelect }) {
  const W = 900, H = Math.max(320, 34 * Math.max(...['sender', 'receiver'].map((r) => data.nodes.filter((n) => n.role === r).length)) + 60)
  const layout = useMemo(() => {
    const pos = { [data.vpa]: { x: W / 2, y: H / 2 } }
    for (const [role, x] of [['sender', 230], ['receiver', W - 230]]) {
      const list = data.nodes.filter((n) => n.role === role)
      list.forEach((n, i) => { pos[n.id] = { x, y: list.length === 1 ? H / 2 : 30 + (i * (H - 60)) / (list.length - 1) } })
    }
    return pos
  }, [data, H])
  const maxAmt = Math.max(1, ...data.edges.map((e) => e.amount))
  const nodeById = Object.fromEntries(data.nodes.map((n) => [n.id, n]))

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Payment network around the selected account">
      <defs><marker id="arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#64748b" /></marker></defs>
      <text x={230} y={14} textAnchor="middle" className="fill-slate-500 text-[11px]">SENDERS →</text>
      <text x={W - 230} y={14} textAnchor="middle" className="fill-slate-500 text-[11px]">→ RECEIVERS</text>
      {data.edges.map((e, i) => {
        const a = layout[e.from], b = layout[e.to]
        if (!a || !b) return null
        const dx = b.x - a.x, endX = b.x - Math.sign(dx) * 14
        return (
          <g key={i}>
            <path d={`M${a.x + Math.sign(dx) * 14},${a.y} C${(a.x + b.x) / 2},${a.y} ${(a.x + b.x) / 2},${b.y} ${endX},${b.y}`} fill="none"
              stroke={riskColor(e.maxRisk)} strokeOpacity={0.7} strokeWidth={1 + 5 * (e.amount / maxAmt)} markerEnd="url(#arrow)">
              <title>{`${maskVpa(e.from)} → ${maskVpa(e.to)}: ${e.txns} txn(s), ${formatINR(e.amount)}, max risk ${e.maxRisk?.toFixed(0) ?? '—'}${e.confirmed ? `, ${e.confirmed} confirmed fraud` : ''}`}</title>
            </path>
          </g>
        )
      })}
      {Object.entries(layout).map(([id, p]) => {
        const n = nodeById[id]
        const focus = id === data.vpa
        const hub = n?.degree && (n.degree.in >= 5 || n.degree.out >= 5)
        return (
          <g key={id} onClick={() => !focus && onSelect(id)} className={focus ? '' : 'cursor-pointer'}>
            {!focus && n?.degree && <title>{`${maskVpa(id)} — received ${n.degree.in}, sent ${n.degree.out} in this window`}</title>}
            <circle cx={p.x} cy={p.y} r={focus ? 16 : 11} fill={focus ? '#0ea5e9' : '#1e293b'} stroke={hub ? '#f97316' : '#475569'} strokeWidth={hub ? 2.5 : 1.5} />
            <text x={focus ? p.x : p.x + (n.role === 'sender' ? -16 : 16)} y={focus ? p.y + 32 : p.y + 4} textAnchor={focus ? 'middle' : n.role === 'sender' ? 'end' : 'start'}
              className={cx('text-[11px]', focus ? 'fill-sky-300 font-semibold' : 'fill-slate-400')}>
              {maskVpa(id)}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

export default function Network() {
  const [params, setParams] = useSearchParams()
  const focus = params.get('vpa') || ''
  const [hours, setHours] = useState(24)
  const [search, setSearch] = useState('')
  const hubs = useApi(() => analyticsApi.network({ hours }), [hours])
  const ego = useApi(() => (focus ? analyticsApi.ego(focus, { hours: Math.max(hours, 168) }) : Promise.resolve({ data: null })), [focus, hours])
  const select = (vpa) => { setSearch(''); setParams({ vpa }) }
  const h = hubs.data

  const hubTable = (rows, kind) => (
    <Table rowKey="vpa" rows={rows} onRowClick={(r) => select(r.vpa)} columns={[
      { key: 'vpa', label: 'Account', render: (r) => <span className={cx('text-xs', r.vpa === focus && 'text-sky-300')}>{maskVpa(r.vpa)}</span> },
      { key: 'd', label: kind === 'in' ? 'Distinct senders' : 'Distinct receivers', className: 'text-right', render: (r) => <b className="text-slate-100">{r.distinct}</b> },
      { key: 'span', label: 'Within', className: 'text-right text-xs', render: (r) => (r.spanMinutes < 120 ? `${r.spanMinutes} min` : `${Math.round(r.spanMinutes / 60)} h`) },
      { key: 'amt', label: 'Amount', className: 'text-right tabular-nums', render: (r) => formatINR(r.amount, true) },
      { key: 'f', label: 'Flagged', className: 'text-right', render: (r) => <span className={r.flagged ? 'text-orange-400' : 'text-slate-500'}>{r.flagged}</span> },
      { key: 'last', label: 'Last seen', render: (r) => <span className="text-xs text-slate-500">{timeAgo(r.last)}</span> },
    ]} />
  )

  return (
    <>
      <PageHeader title="Network analysis" subtitle="Accounts as nodes, payments as edges. Finds collection (fan-in) and distribution (fan-out) patterns that single-transaction scoring can miss."
        actions={<Select className="w-36" value={hours} onChange={(e) => setHours(Number(e.target.value))} options={[{ value: 1, label: 'Last hour' }, { value: 24, label: 'Last 24 h' }, { value: 168, label: 'Last 7 days' }, { value: 720, label: 'Last 30 days' }]} />} />
      <DataState loading={hubs.loading} error={hubs.error} onRetry={hubs.reload}>
        {h && (
          <>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <KpiCard label="Accounts" value={formatNum(h.totals.accounts)} />
              <KpiCard label="Payments (edges)" value={formatNum(h.totals.edges)} />
              <KpiCard label="Fan-in hubs (≥3)" value={formatNum(h.fanIn.length)} tone="amber" />
              <KpiCard label="Fan-out hubs (≥3)" value={formatNum(h.fanOut.length)} tone="violet" />
            </div>
            <div className="mt-6 grid gap-6 xl:grid-cols-2">
              <Card title="Fan-in: possible collection / mule accounts" subtitle="Receivers paid by many different senders" bodyClass="p-0">
                {h.fanIn.length ? hubTable(h.fanIn, 'in') : <p className="p-5 text-sm text-slate-500">No receiver with 3+ distinct senders in this window.</p>}
              </Card>
              <Card title="Fan-out: possible distribution / takeover" subtitle="Senders paying many different receivers" bodyClass="p-0">
                {h.fanOut.length ? hubTable(h.fanOut, 'out') : <p className="p-5 text-sm text-slate-500">No sender with 3+ distinct receivers in this window.</p>}
              </Card>
            </div>
          </>
        )}
      </DataState>

      <Card className="mt-6" title="Account network" subtitle="Click an account above, or search a full VPA. Edge colour = highest risk on that link, width = amount; orange ring = the neighbour is itself a hub (5+ in or out)."
        action={<form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (search.trim()) setParams({ vpa: search.trim().toLowerCase() }) }}>
          <Input className="w-64" placeholder="name@bank" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Button type="submit" variant="secondary"><Search className="h-4 w-4" /></Button>
        </form>}>
        {!focus ? <p className="text-sm text-slate-500">No account selected.</p> : (
          <DataState loading={ego.loading} error={ego.error && errorMessage({ message: ego.error })} onRetry={ego.reload} empty={ego.data && !ego.data.edges.length} emptyMessage="No payments for this account in the window">
            {ego.data && (
              <>
                <dl className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-5">
                  <Stat label="Account">{maskVpa(ego.data.vpa)}</Stat>
                  <Stat label="Received from">{ego.data.summary.inbound.counterparties} accounts · {ego.data.summary.inbound.txns} txns</Stat>
                  <Stat label="Received">{formatINR(ego.data.summary.inbound.amount)}</Stat>
                  <Stat label="Paid to">{ego.data.summary.outbound.counterparties} accounts · {ego.data.summary.outbound.txns} txns</Stat>
                  <Stat label="Paid">{formatINR(ego.data.summary.outbound.amount)}</Stat>
                </dl>
                <EgoGraph data={ego.data} onSelect={select} />
                <p className="mt-2 text-xs text-slate-500">
                  <Link className="text-sky-400 hover:underline" to={`/transactions?q=${encodeURIComponent(ego.data.vpa)}`}>Open this account's transactions →</Link>
                </p>
              </>
            )}
          </DataState>
        )}
        <div className="mt-4"><Notice tone="info">Graph patterns are investigation leads, not proof. Legitimate merchants and salary payers also have high fan-in or fan-out.</Notice></div>
      </Card>
    </>
  )
}
