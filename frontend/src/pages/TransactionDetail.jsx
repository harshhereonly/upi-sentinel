import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import useApi from '../hooks/useApi'
import { txnApi } from '../api/endpoints'
import { Badge, Card, DataState, Notice, PageHeader, RiskScore, Stat, Table } from '../components/ui'
import { axis, tooltip } from '../components/charts/theme'
import { featureLabel, formatDate, formatINR, formatNum, maskVpa } from '../utils/format'

export default function TransactionDetail() {
  const { id } = useParams()
  const res = useApi(() => txnApi.analysis(id), [id])
  const d = res.data
  const t = d?.transaction
  const a = d?.assessment

  return (
    <>
      <Link to="/transactions" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-slate-200"><ArrowLeft className="h-4 w-4" />Transactions</Link>
      <DataState loading={res.loading} error={res.error} onRetry={res.reload}>
        {t && (
          <>
            <PageHeader title={<span className="font-mono">{t.txnRef}</span>} subtitle={`${t.isSimulated ? 'Simulated' : 'Manual'} ${t.type} transaction${t.scenario ? ` · scenario: ${t.scenario}` : ''}`}
              actions={<><Badge kind="risk" value={a?.riskLevel} className="text-sm" />{t.label?.outcome !== 'UNKNOWN' && <Badge value={t.label?.outcome} className="text-sm" />}</>} />

            {a?.mlStatus === 'UNAVAILABLE' && (
              <div className="mb-6"><Notice tone="error">The ML service was unavailable ({a.mlError}). This transaction was scored by rules only and held at MEDIUM or above for human review.</Notice></div>
            )}

            <div className="grid gap-6 xl:grid-cols-3">
              <Card title="Transaction">
                <dl className="grid grid-cols-2 gap-4">
                  <Stat label="Amount">{formatINR(t.amount)}</Stat>
                  <Stat label="Initiated (IST)">{formatDate(t.initiatedAt)}</Stat>
                  <Stat label="Sender">{maskVpa(t.senderVpa)}</Stat>
                  <Stat label="Receiver">{maskVpa(t.receiverVpa)}</Stat>
                  <Stat label="Channel">{t.channel}</Stat>
                  <Stat label="Status">{t.status}</Stat>
                  {t.location?.city && <Stat label="City">{t.location.city}</Stat>}
                  {d.alert && <Stat label="Alert"><Link className="text-sky-400 hover:underline" to={`/alerts?focus=${d.alert._id}`}>{d.alert.status}</Link></Stat>}
                </dl>
              </Card>

              <Card title="Risk assessment" subtitle={a && `Model ${a.modelVersion || '—'} · risk config v${a.riskConfigVersion} · ${formatDate(a.assessedAt)} · ${a.latencyMs} ms`}>
                {a && (
                  <>
                    <div className="mb-5 flex items-center gap-4">
                      <p className="text-4xl font-semibold tabular-nums text-white">{a.riskScore.toFixed(0)}</p>
                      <div className="flex-1"><RiskScore score={a.riskScore} level={a.riskLevel} /><p className="mt-1 text-xs text-slate-500">Combined risk score (0–100)</p></div>
                    </div>
                    <dl className="grid grid-cols-3 gap-4">
                      <Stat label="Fraud probability">{a.fraudProbability == null ? 'n/a' : a.fraudProbability.toFixed(3)}</Stat>
                      <Stat label="Anomaly score">{a.anomalyScore == null ? 'n/a' : a.anomalyScore.toFixed(2)}</Stat>
                      <Stat label="Rule score">{a.ruleScore}</Stat>
                    </dl>
                    <p className="mt-4 text-xs leading-relaxed text-slate-500">The probability comes from a model trained on PaySim (synthetic mobile money). It is a model score, not a confirmed verdict.</p>
                  </>
                )}
              </Card>

              <Card title="Triggered rules" subtitle="Behavioural checks on this sender and receiver">
                {a?.triggeredRules?.length ? (
                  <ul className="space-y-3">
                    {a.triggeredRules.map((r) => (
                      <li key={r.code} className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
                        <div className="flex items-center justify-between"><span className="text-xs font-semibold text-amber-300">{r.code.replace(/_/g, ' ')}</span><span className="text-xs text-slate-500">+{r.points}</span></div>
                        <p className="mt-1 text-sm text-slate-300">{r.reason}</p>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-slate-500">No rules triggered.</p>}
              </Card>
            </div>

            <div className="mt-6 grid gap-6 xl:grid-cols-2">
              <Card title="Why the model scored it this way" subtitle="Top SHAP contributions to the model score. Red pushes towards fraud, green away from it.">
                {a?.explanation?.length ? (
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={a.explanation.map((e) => ({ ...e, label: featureLabel(e.feature) }))} layout="vertical" margin={{ left: 40 }}>
                      <XAxis type="number" {...axis} />
                      <YAxis type="category" dataKey="label" {...axis} width={150} />
                      <ReferenceLine x={0} stroke="#475569" />
                      <Tooltip {...tooltip} formatter={(v, n, p) => [`${v.toFixed(3)} (value: ${typeof p.payload.value === 'number' ? p.payload.value.toFixed?.(2) : p.payload.value})`, 'contribution']} />
                      <Bar dataKey="contribution" radius={[0, 4, 4, 0]}>
                        {a.explanation.map((e) => <Cell key={e.feature} fill={e.contribution > 0 ? '#f43f5e' : '#10b981'} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : <p className="text-sm text-slate-500">No model explanation available.</p>}
              </Card>

              <Card title="Model inputs" subtitle="Computed only from transactions before this one">
                {d.features ? (
                  <dl className="grid grid-cols-2 gap-3">
                    {Object.entries(d.features).map(([k, v]) => (
                      <Stat key={k} label={featureLabel(k)}>{typeof v === 'number' ? (Number.isInteger(v) ? v : v.toFixed(3)) : v}</Stat>
                    ))}
                  </dl>
                ) : <p className="text-sm text-slate-500">Not available.</p>}
              </Card>
            </div>

            <div className="mt-6 grid gap-6 xl:grid-cols-3">
              <Card title="Receiver profile" subtitle="Before this transaction">
                <dl className="grid grid-cols-3 gap-4">
                  <Stat label="Payments received">{formatNum(d.receiverStats.count)}</Stat>
                  <Stat label="Distinct senders">{formatNum(d.receiverStats.distinctSenders)}</Stat>
                  <Stat label="Total received">{formatINR(d.receiverStats.totalAmount, true)}</Stat>
                </dl>
              </Card>
              <Card className="xl:col-span-2" title="Sender's previous transactions" subtitle="Last 10" bodyClass="p-0">
                {d.senderHistory.length ? (
                  <Table rows={d.senderHistory} columns={[
                    { key: 'ref', label: 'Ref', render: (h) => <Link className="font-mono text-xs text-sky-400 hover:underline" to={`/transactions/${h._id}`}>{h.txnRef}</Link> },
                    { key: 'to', label: 'Receiver', render: (h) => <span className="text-xs">{maskVpa(h.receiverVpa)}</span> },
                    { key: 'amt', label: 'Amount', className: 'text-right', render: (h) => formatINR(h.amountPaise / 100) },
                    { key: 'when', label: 'When', render: (h) => <span className="text-xs">{formatDate(h.initiatedAt)}</span> },
                    { key: 'lvl', label: 'Risk', render: (h) => <Badge kind="risk" value={h.assessment?.riskLevel} /> },
                  ]} />
                ) : <p className="p-5 text-sm text-slate-500">First transaction from this sender.</p>}
              </Card>
            </div>
          </>
        )}
      </DataState>
    </>
  )
}
