import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import useApi from '../hooks/useApi'
import { analyticsApi } from '../api/endpoints'
import { Card, DataState, Notice, PageHeader, Table } from '../components/ui'
import { axis, grid, tooltip } from '../components/charts/theme'
import { featureLabel, formatNum, formatPct } from '../utils/format'

export default function FraudAnalysis() {
  const res = useApi(() => analyticsApi.fraud(), [])
  const dist = useApi(() => analyticsApi.riskDistribution(), [])
  const d = res.data
  const fvc = d?.flaggedVsConfirmed || []
  const cell = (flagged, outcome) => fvc.filter((x) => x.flagged === flagged && x.outcome === outcome).reduce((s, x) => s + x.count, 0)

  return (
    <>
      <PageHeader title="Fraud analysis" subtitle="What drives the engine's decisions, and how flagged transactions compare with analyst verdicts." />
      <DataState loading={res.loading} error={res.error} onRetry={res.reload}>
        {d && (
          <>
            <div className="grid gap-6 xl:grid-cols-2">
              <Card title="Rule hits" subtitle="How often each behavioural rule fired">
                {d.ruleHits.length ? (
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={d.ruleHits.map((r) => ({ ...r, rule: r.rule.replace(/_/g, ' ') }))} layout="vertical" margin={{ left: 30 }}>
                      <CartesianGrid {...grid} horizontal={false} vertical />
                      <XAxis type="number" {...axis} allowDecimals={false} />
                      <YAxis type="category" dataKey="rule" {...axis} width={170} />
                      <Tooltip {...tooltip} />
                      <Bar dataKey="count" fill="#f59e0b" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : <p className="text-sm text-slate-500">No rules have fired yet.</p>}
              </Card>
              <Card title="Top model reason for flagged transactions" subtitle="Feature with the largest SHAP contribution, per flagged transaction">
                {d.topModelReasonsForFlagged.length ? (
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={d.topModelReasonsForFlagged.map((r) => ({ ...r, label: featureLabel(r.feature) }))} layout="vertical" margin={{ left: 30 }}>
                      <CartesianGrid {...grid} horizontal={false} vertical />
                      <XAxis type="number" {...axis} allowDecimals={false} />
                      <YAxis type="category" dataKey="label" {...axis} width={170} />
                      <Tooltip {...tooltip} />
                      <Bar dataKey="count" fill="#38bdf8" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : <p className="text-sm text-slate-500">No flagged transactions yet.</p>}
              </Card>
            </div>

            <div className="mt-6 grid gap-6 xl:grid-cols-2">
              <Card title="Predicted vs confirmed" subtitle="Engine flag (HIGH/CRITICAL) against analyst case dispositions">
                <table className="w-full text-sm">
                  <thead><tr className="text-xs text-slate-500"><th /><th className="py-2 text-right">Confirmed fraud</th><th className="text-right">Confirmed legit</th><th className="text-right">Not reviewed</th></tr></thead>
                  <tbody className="divide-y divide-slate-800 text-slate-300">
                    {[true, false].map((f) => (
                      <tr key={String(f)}>
                        <td className="py-2 text-slate-400">{f ? 'Flagged' : 'Not flagged'}</td>
                        <td className="text-right tabular-nums">{formatNum(cell(f, 'CONFIRMED_FRAUD'))}</td>
                        <td className="text-right tabular-nums">{formatNum(cell(f, 'LEGITIMATE'))}</td>
                        <td className="text-right tabular-nums text-slate-500">{formatNum(cell(f, 'UNKNOWN'))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-3 text-xs text-slate-500">Only transactions that went through a closed case are labelled, so this is not a complete error rate.</p>
              </Card>
              <Card title="Risk by simulator scenario" subtitle="How each synthetic pattern is scored" bodyClass="p-0">
                <Table rowKey="scenario" rows={d.bySimulatorScenario} columns={[
                  { key: 'scenario', label: 'Scenario', render: (r) => r.scenario.replace(/_/g, ' ') },
                  { key: 'count', label: 'Transactions', className: 'text-right', render: (r) => formatNum(r.count) },
                  { key: 'flagged', label: 'Flagged', className: 'text-right', render: (r) => `${formatNum(r.flagged)} (${formatPct(r.count ? r.flagged / r.count : null, 0)})` },
                  { key: 'avg', label: 'Avg risk', className: 'text-right', render: (r) => r.avgRiskScore.toFixed(1) },
                ]} />
              </Card>
            </div>

            <Card className="mt-6" title="Risk score histogram" subtitle="Distribution of combined risk scores">
              <DataState loading={dist.loading} error={dist.error} onRetry={dist.reload}>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={(dist.data?.histogram || []).map((b) => ({ ...b, range: `${b.from}–${b.to}` }))}>
                    <CartesianGrid {...grid} />
                    <XAxis dataKey="range" {...axis} />
                    <YAxis {...axis} allowDecimals={false} width={36} />
                    <Tooltip {...tooltip} />
                    <Bar dataKey="count" fill="#818cf8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </DataState>
            </Card>
            <div className="mt-6"><Notice tone="warn">Scenario patterns are synthetic. A scenario name describes how a transaction was generated, not whether it is fraud.</Notice></div>
          </>
        )}
      </DataState>
    </>
  )
}
