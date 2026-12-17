import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Activity, ShieldAlert, ShieldCheck, AlertTriangle, Bell, FolderSearch } from 'lucide-react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import useApi from '../hooks/useApi'
import { useLiveRefresh } from '../context/SocketContext'
import { alertApi, analyticsApi, txnApi } from '../api/endpoints'
import { Badge, Card, DataState, KpiCard, Notice, PageHeader, RiskScore, Select, Table } from '../components/ui'
import { axis, grid, tooltip, SERIES } from '../components/charts/theme'
import { formatDate, formatINR, formatNum, formatPct, maskVpa, RISK_COLORS, timeAgo } from '../utils/format'

export default function Dashboard() {
  const nav = useNavigate()
  const [days, setDays] = useState(14)
  const overview = useApi(() => analyticsApi.overview(), [])
  const trends = useApi(() => analyticsApi.trends({ days, granularity: days <= 2 ? 'hour' : 'day' }), [days])
  const dist = useApi(() => analyticsApi.riskDistribution(), [])
  const perf = useApi(() => analyticsApi.modelPerformance(), [])
  const recentTx = useApi(() => txnApi.list({ limit: 8 }), [])
  const recentAlerts = useApi(() => alertApi.list({ limit: 6, status: 'OPEN,ACKNOWLEDGED,ESCALATED' }), [])
  // Live: refresh KPIs, charts and lists when transactions/alerts/cases change (throttled).
  useLiveRefresh(['transaction:new', 'alert:new', 'alert:updated', 'case:updated'], () => {
    for (const r of [overview, trends, dist, recentTx, recentAlerts]) r.reload({ silent: true })
  })
  const o = overview.data
  const test = perf.data?.activeModel?.offlineTest?.at_val_max_f1_threshold

  return (
    <>
      <PageHeader title="Risk overview" subtitle="Live view of simulated transaction risk. Flagged = engine opinion; confirmed = analyst verdict." />
      <DataState loading={overview.loading} error={overview.error} onRetry={overview.reload}>
        {o && (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
            <KpiCard label="Transactions" value={formatNum(o.totalTransactions)} hint={`${formatINR(o.totalVolume, true)} volume`} icon={Activity} />
            <KpiCard label="Flagged (predicted)" value={formatNum(o.flaggedTransactions)} hint={`${formatPct(o.totalTransactions ? o.flaggedTransactions / o.totalTransactions : null)} · HIGH + CRITICAL`} icon={ShieldAlert} tone="amber" />
            <KpiCard label="Suspicious" value={formatNum(o.suspiciousTransactions)} hint="MEDIUM risk" icon={AlertTriangle} tone="violet" />
            <KpiCard label="Confirmed fraud" value={formatNum(o.confirmedFraud)} hint={`${formatNum(o.confirmedLegitimate)} confirmed legitimate`} icon={ShieldCheck} tone="rose" />
            <KpiCard label="Open alerts" value={formatNum(o.openAlerts)} hint={`${o.openAlertsBySeverity?.CRITICAL || 0} critical`} icon={Bell} tone="amber" />
            <KpiCard label="Open cases" value={formatNum(o.openCases)} hint={o.mlUnavailableAssessments ? `${o.mlUnavailableAssessments} scored without ML` : 'all scored by ML'} icon={FolderSearch} tone="emerald" />
          </div>
        )}
      </DataState>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Transaction activity" subtitle="Total vs flagged vs analyst-confirmed fraud (IST)"
          action={<Select className="w-32" value={days} onChange={(e) => setDays(Number(e.target.value))} options={[{ value: 1, label: '24 hours' }, { value: 7, label: '7 days' }, { value: 14, label: '14 days' }, { value: 30, label: '30 days' }]} />}>
          <DataState loading={trends.loading} error={trends.error} onRetry={trends.reload} empty={!trends.data?.length} emptyMessage="No transactions in this period. Try the simulator.">
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={trends.data || []}>
                <defs>{['total', 'flagged'].map((k) => (
                  <linearGradient key={k} id={`g-${k}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={SERIES[k]} stopOpacity={0.3} /><stop offset="100%" stopColor={SERIES[k]} stopOpacity={0} /></linearGradient>
                ))}</defs>
                <CartesianGrid {...grid} />
                <XAxis dataKey="period" {...axis} tickFormatter={(p) => (p.includes('T') ? p.slice(11, 16) : p.slice(5))} />
                <YAxis {...axis} allowDecimals={false} width={36} />
                <Tooltip {...tooltip} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="total" name="Total" stroke={SERIES.total} fill="url(#g-total)" strokeWidth={2} />
                <Area type="monotone" dataKey="flagged" name="Flagged" stroke={SERIES.flagged} fill="url(#g-flagged)" strokeWidth={2} />
                <Area type="monotone" dataKey="confirmed" name="Confirmed fraud" stroke={SERIES.confirmed} fill="none" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </DataState>
        </Card>

        <Card title="Risk distribution" subtitle="All assessed transactions">
          <DataState loading={dist.loading} error={dist.error} onRetry={dist.reload} empty={!dist.data?.byLevel?.some((x) => x.count)}>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={dist.data?.byLevel || []}>
                <CartesianGrid {...grid} />
                <XAxis dataKey="level" {...axis} />
                <YAxis {...axis} allowDecimals={false} width={36} />
                <Tooltip {...tooltip} />
                <Bar dataKey="count" name="Transactions" radius={[4, 4, 0, 0]}>
                  {(dist.data?.byLevel || []).map((d) => <Cell key={d.level} fill={RISK_COLORS[d.level]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </DataState>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Recent transactions" action={<Link to="/transactions" className="text-xs text-sky-400 hover:underline">View all</Link>} bodyClass="p-0">
          <DataState loading={recentTx.loading} error={recentTx.error} onRetry={recentTx.reload} empty={!recentTx.data?.length} emptyMessage="No transactions yet">
            <Table rows={recentTx.data || []} onRowClick={(t) => nav(`/transactions/${t._id}`)} columns={[
              { key: 'ref', label: 'Reference', render: (t) => <span className="font-mono text-xs text-slate-400">{t.txnRef}</span> },
              { key: 'parties', label: 'From → To', render: (t) => <span className="text-xs">{maskVpa(t.senderVpa)} → {maskVpa(t.receiverVpa)}</span> },
              { key: 'amount', label: 'Amount', className: 'text-right tabular-nums', render: (t) => formatINR(t.amount) },
              { key: 'risk', label: 'Risk', render: (t) => <RiskScore score={t.assessment?.riskScore} level={t.assessment?.riskLevel} /> },
              { key: 'level', label: 'Level', render: (t) => <Badge kind="risk" value={t.assessment?.riskLevel} /> },
              { key: 'time', label: 'When', render: (t) => <span className="text-xs text-slate-500">{timeAgo(t.initiatedAt)}</span> },
            ]} />
          </DataState>
        </Card>

        <Card title="Open alerts" action={<Link to="/alerts" className="text-xs text-sky-400 hover:underline">Manage</Link>} bodyClass="p-0">
          <DataState loading={recentAlerts.loading} error={recentAlerts.error} onRetry={recentAlerts.reload} empty={!recentAlerts.data?.length} emptyMessage="No open alerts">
            <ul className="divide-y divide-slate-800">
              {(recentAlerts.data || []).map((a) => (
                <li key={a._id}>
                  <Link to={`/alerts?focus=${a._id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-800/40">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-slate-200">{a.type === 'MODEL_UNAVAILABLE' ? 'Scored without ML — review' : `High-risk ${formatINR(a.transaction?.amount ?? a.transaction?.amountPaise / 100)}`}</p>
                      <p className="text-xs text-slate-500">{a.transaction?.txnRef} · {timeAgo(a.createdAt)}</p>
                    </div>
                    <Badge kind="risk" value={a.severity} />
                  </Link>
                </li>
              ))}
            </ul>
          </DataState>
        </Card>
      </div>

      <Card className="mt-6" title="Active model" subtitle={perf.data?.offlineNote} action={<Link to="/models" className="text-xs text-sky-400 hover:underline">Details</Link>}>
        <DataState loading={perf.loading} error={perf.error} onRetry={perf.reload} empty={!perf.data?.activeModel} emptyMessage="No model registered. Run `npm run seed` in backend/.">
          {perf.data?.activeModel && (
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-7">
              <Mini label="Version" value={perf.data.activeModel.version} />
              <Mini label="Algorithm" value={perf.data.activeModel.algorithm} />
              <Mini label="Test PR-AUC" value={test?.pr_auc?.toFixed(3)} />
              <Mini label="Test ROC-AUC" value={test?.roc_auc?.toFixed(3)} />
              <Mini label="Precision @thr" value={formatPct(test?.precision)} />
              <Mini label="Recall @thr" value={formatPct(test?.recall)} />
              <Mini label="ML service" value={<Badge value={perf.data.serving?.mlService?.model_loaded ? 'OK' : 'UNAVAILABLE'} />} />
            </div>
          )}
        </DataState>
        {o?.dataNotice && <div className="mt-4"><Notice tone="warn">{o.dataNotice} Last updated {formatDate(new Date())}.</Notice></div>}
      </Card>
    </>
  )
}

const Mini = ({ label, value }) => (
  <div><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-sm font-medium text-slate-100">{value ?? '—'}</p></div>
)
